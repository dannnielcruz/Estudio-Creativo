//! Voz generada **en el equipo** con Chatterbox es-mx-latam (ADR 0064). Solo escritorio.
//!
//! * No viene dentro del instalador: se descarga una vez (uv, Python, bibliotecas y modelo), desde
//!   direcciones fijas, con huellas SHA-256 para `uv` y las bibliotecas y revisión fija para el modelo.
//! * Antes de descargar y antes de generar se comprueba la memoria del equipo.
//! * Generar no usa internet: `voice/motor.py` queda abierto y contesta frase por frase.

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::ipc::{Channel, InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, State};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, ChildStdout, Command};

const WORKER: &str = include_str!("../voice/motor.py");
const CHATTERBOX: &str = include_str!("../voice/chatterbox.lock");
#[cfg(target_os = "windows")]
const LOCK: &str = include_str!("../voice/requisitos-windows.lock");
#[cfg(target_os = "macos")]
const LOCK: &str = include_str!("../voice/requisitos-mac.lock");
#[cfg(target_os = "linux")]
const LOCK: &str = include_str!("../voice/requisitos-linux.lock");

/// `uv` 0.14.0 tal como lo publica PyPI (la rueda es un zip con el programa dentro).
const UV: Option<(&str, &str)> = if cfg!(all(target_os = "windows", target_arch = "x86_64")) {
    Some(("https://files.pythonhosted.org/packages/bf/58/06a44d31faa6c149eb8ff52b5f8788a1a7ab49a99600d648c49c96d0f53d/uv-0.14.0-py3-none-win_amd64.whl", "bf2aa77b0798ddc74520593c4a89f37deca603761eec08a792587a934f42ecb3"))
} else if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
    Some(("https://files.pythonhosted.org/packages/4f/b6/53273f03693939d28b735d44d37dadd578187efefab8f91e1b3fdfb5dbfe/uv-0.14.0-py3-none-macosx_11_0_arm64.whl", "facb765f1064d5831935155ff350e181a691aeb57671edac3df03e4fc19c43ee"))
} else if cfg!(all(target_os = "linux", target_arch = "x86_64")) {
    Some(("https://files.pythonhosted.org/packages/82/2e/71128f4d8235d7d82560f0c9ab305f26880a2122e4402f464dff7aae14f1/uv-0.14.0-py3-none-manylinux2014_x86_64.manylinux_2_17_x86_64.whl", "db600d1278ae358b79cad74f956e1e147a9d234303dbf67c2749bb9f0446bb66"))
} else {
    None // Mac con Intel: PyTorch ya no publica versiones.
};

/// Medido en Linux limitando la memoria del motor: con 2.5 GB va a la velocidad normal; con 2 o 1.6 GB
/// termina, pero varias veces más lento; con 1.2 GB el sistema lo cierra (ver docs/voz.md).
pub const NEED_TOTAL: u64 = 7_500_000_000;
pub const NEED_AVAILABLE: u64 = 1_500_000_000;
pub const COMFORT_AVAILABLE: u64 = 2_500_000_000;
/// Mientras genera: si queda menos que esto varios segundos, se cierra el motor antes de trabar el equipo.
const FLOOR: u64 = 200_000_000;
/// Descarga de unos 3.5 GB; durante la preparación conviven el modelo original y el convertido.
const NEED_DISK: u64 = 9_000_000_000;

#[derive(Default)]
pub struct Voice {
    cancel: AtomicBool,
    engine: tokio::sync::Mutex<Option<Engine>>,
}

pub struct Engine {
    _child: Child, // se cierra al soltarlo (kill_on_drop)
    input: ChildStdin,
    output: tokio::io::Lines<BufReader<ChildStdout>>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    supported: bool,
    installed: bool,
    enough_memory: bool,
    /// Alcanza, pero va a ir despacio.
    low_memory: bool,
    /// «bf16» o «mixto»: lo elige `motor.py` midiendo el procesador al instalar.
    mode: Option<String>,
    total_memory: u64,
    available_memory: u64,
}

#[derive(Serialize, Clone, Debug)]
pub struct Progress {
    step: &'static str,
    bytes: u64,
}

/// Memoria total y disponible. «Disponible» cuenta lo que el sistema puede recuperar, no solo lo vacío.
fn memory() -> (u64, u64) {
    let mut s = sysinfo::System::new();
    s.refresh_memory();
    let available = s.available_memory();
    // Windows (`ullAvailPhys`, incluye la caché en espera) y Linux (`MemAvailable`) ya lo cuentan así.
    #[cfg(target_os = "macos")]
    let available = mac_available(s.total_memory()).unwrap_or(available);
    (s.total_memory(), available)
}

/// Como el Monitor de Actividad: total menos memoria de apps, fija y comprimida. La caché de archivos
/// cuenta como disponible. (`sysinfo` resta de más las páginas comprimidas.)
#[cfg(target_os = "macos")]
#[allow(deprecated)]
fn mac_available(total: u64) -> Option<u64> {
    // SAFETY: `host_statistics64` escribe como mucho `count` enteros en la estructura que se le pasa.
    unsafe {
        let mut stat: libc::vm_statistics64 = std::mem::zeroed();
        let mut count = libc::HOST_VM_INFO64_COUNT;
        let ok = libc::host_statistics64(libc::mach_host_self(), libc::HOST_VM_INFO64, std::ptr::addr_of_mut!(stat).cast(), &mut count);
        let page = u64::try_from(libc::sysconf(libc::_SC_PAGESIZE)).ok()?;
        (ok == libc::KERN_SUCCESS).then(|| {
            let apps = u64::from(stat.internal_page_count).saturating_sub(u64::from(stat.purgeable_count));
            let used = apps + u64::from(stat.wire_count) + u64::from(stat.compressor_page_count);
            total.saturating_sub(used.saturating_mul(page))
        })
    }
}

fn gb(b: u64) -> String {
    format!("{:.1} GB", b as f64 / 1e9)
}

fn check_memory(total: u64, available: u64) -> Result<(), String> {
    if total < NEED_TOTAL {
        return Err(format!("La voz necesita un equipo con 8 GB de memoria o más; este tiene {}.", gb(total)));
    }
    if available < NEED_AVAILABLE {
        return Err(format!("La voz necesita {} de memoria libre y ahora hay {}. Cierra otras apps e inténtalo de nuevo.", gb(NEED_AVAILABLE), gb(available)));
    }
    Ok(())
}

fn marker() -> String {
    Sha256::digest(format!("{LOCK}{CHATTERBOX}")).iter().map(|b| format!("{b:02x}")).collect()
}

fn python(dir: &Path) -> PathBuf {
    dir.join(if cfg!(windows) { "venv/Scripts/python.exe" } else { "venv/bin/python" })
}

fn installed(dir: &Path) -> bool {
    std::fs::read_to_string(dir.join("lista")).is_ok_and(|m| m == marker()) && python(dir).exists()
}

pub fn status_of(dir: &Path) -> Status {
    let (total, available) = memory();
    Status {
        supported: UV.is_some(),
        installed: installed(dir),
        enough_memory: check_memory(total, available).is_ok(),
        low_memory: available < COMFORT_AVAILABLE,
        mode: std::fs::read_to_string(dir.join("modelo/modo")).ok(),
        total_memory: total,
        available_memory: available,
    }
}

fn size_of(path: &Path) -> u64 {
    let Ok(entries) = std::fs::read_dir(path) else { return 0 };
    entries.flatten().map(|e| match e.metadata() {
        Ok(m) if m.is_dir() => size_of(&e.path()),
        Ok(m) if m.is_file() => m.len(),
        _ => 0,
    }).sum()
}

fn command(program: &Path, dir: &Path) -> Command {
    let mut c = Command::new(program);
    c.env("UV_CACHE_DIR", dir.join("cache"))
        .env("UV_PYTHON_INSTALL_DIR", dir.join("python"))
        .env("UV_PYTHON_PREFERENCE", "only-managed")
        .env("UV_NO_CONFIG", "1")
        .env("HF_HOME", dir.join("hf"))
        .env("PYTHONNOUSERSITE", "1")
        .env("PYTHONUTF8", "1")
        .env_remove("PYTHONPATH")
        .env_remove("PYTHONHOME")
        .current_dir(dir)
        .kill_on_drop(true);
    #[cfg(windows)]
    c.creation_flags(0x0800_0000); // sin ventana de consola
    c
}

fn log_file(dir: &Path) -> Result<std::fs::File, String> {
    std::fs::File::create(dir.join("motor.log")).map_err(|e| format!("No se pudo escribir en la carpeta de la voz: {e}"))
}

fn log_tail(dir: &Path) -> String {
    let text = std::fs::read_to_string(dir.join("motor.log")).unwrap_or_default();
    let lines: Vec<&str> = text.lines().filter(|l| !l.trim().is_empty()).collect();
    lines[lines.len().saturating_sub(4)..].join(" ")
}

async fn cancelled(cancel: &AtomicBool) {
    while !cancel.load(Ordering::SeqCst) {
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
}

/// Termina cuando la memoria disponible lleva varios segundos casi en cero.
async fn starved() {
    let mut low = 0;
    while low < 10 {
        tokio::time::sleep(Duration::from_millis(500)).await;
        low = if memory().1 < FLOOR { low + 1 } else { 0 };
    }
}

/// Corre un paso de la instalación, avisando cuánto ocupa la carpeta.
async fn run(mut c: Command, dir: &Path, step: &'static str, cancel: &AtomicBool, progress: &(dyn Fn(Progress) + Send + Sync)) -> Result<(), String> {
    let log = log_file(dir)?;
    let err = log.try_clone().map_err(|e| e.to_string())?;
    let mut child = c.stdin(Stdio::null()).stdout(log).stderr(err).spawn().map_err(|e| format!("No se pudo iniciar el instalador de la voz: {e}"))?;
    loop {
        progress(Progress { step, bytes: size_of(dir) });
        tokio::select! {
            done = child.wait() => {
                let ok = done.map_err(|e| e.to_string())?.success();
                return if ok { Ok(()) } else { Err(format!("La instalación de la voz falló ({step}): {}", log_tail(dir))) };
            }
            _ = cancelled(cancel) => { let _ = child.kill().await; return Err("cancelado".into()); }
            _ = tokio::time::sleep(Duration::from_secs(2)) => {}
        }
    }
}

async fn fetch_uv(dir: &Path, cancel: &AtomicBool) -> Result<PathBuf, String> {
    let (url, sha) = UV.ok_or("La voz generada no está disponible en este equipo.")?;
    let name = if cfg!(windows) { "uv.exe" } else { "uv" };
    let target = dir.join(name);
    let net = |e: reqwest::Error| format!("No se pudo descargar. Revisa tu conexión. ({e})");
    let client = reqwest::Client::builder().connect_timeout(Duration::from_secs(20)).build().map_err(net)?;
    let data = tokio::select! {
        d = async { client.get(url).send().await?.error_for_status()?.bytes().await } => d.map_err(net)?,
        _ = cancelled(cancel) => return Err("cancelado".into()),
    };
    let sum: String = Sha256::digest(&data).iter().map(|b| format!("{b:02x}")).collect();
    if sum != sha {
        return Err("La descarga llegó incompleta o dañada. Inténtalo de nuevo.".into());
    }
    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(data)).map_err(|e| e.to_string())?;
    let inner = (0..zip.len())
        .filter_map(|i| zip.name_for_index(i)?.ok().map(|n| n.into_owned()))
        .find(|n| n.ends_with(&format!("/scripts/{name}")))
        .ok_or("El paquete descargado no trae el programa esperado.")?;
    let mut file = std::fs::File::create(&target).map_err(|e| e.to_string())?;
    std::io::copy(&mut zip.by_name(&inner).map_err(|e| e.to_string())?, &mut file).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&target, std::fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?;
    }
    Ok(target)
}

pub async fn install(dir: &Path, cancel: &AtomicBool, progress: &(dyn Fn(Progress) + Send + Sync)) -> Result<(), String> {
    let (total, available) = memory();
    check_memory(total, available)?;
    std::fs::create_dir_all(dir).map_err(|e| format!("No se pudo crear la carpeta de la voz: {e}"))?;
    let disks = sysinfo::Disks::new_with_refreshed_list();
    let free = disks.iter().filter(|d| dir.starts_with(d.mount_point())).max_by_key(|d| d.mount_point().as_os_str().len()).map(|d| d.available_space());
    if free.is_some_and(|f| f + size_of(dir) < NEED_DISK) {
        return Err(format!("La voz necesita {} libres en el disco.", gb(NEED_DISK)));
    }
    let _ = std::fs::remove_file(dir.join("lista"));
    std::fs::write(dir.join("motor.py"), WORKER).and_then(|_| std::fs::write(dir.join("requisitos.lock"), LOCK)).and_then(|_| std::fs::write(dir.join("chatterbox.lock"), CHATTERBOX)).map_err(|e| e.to_string())?;

    progress(Progress { step: "herramienta", bytes: size_of(dir) });
    let uv = fetch_uv(dir, cancel).await?;
    let mut c = command(&uv, dir);
    c.args(["venv", "--clear", "--python", "3.11"]).arg(dir.join("venv"));
    run(c, dir, "python", cancel, progress).await?;
    for lock in ["requisitos.lock", "chatterbox.lock"] {
        let mut c = command(&uv, dir);
        c.args(["pip", "install", "--no-deps", "--require-hashes", "--python"]).arg(python(dir)).arg("-r").arg(dir.join(lock));
        run(c, dir, "bibliotecas", cancel, progress).await?;
    }
    let mut c = command(&python(dir), dir);
    c.arg(dir.join("motor.py")).arg("preparar").arg(dir.join("modelo"));
    run(c, dir, "modelo", cancel, progress).await?;
    let _ = std::fs::remove_dir_all(dir.join("cache"));
    let _ = std::fs::remove_dir_all(dir.join("modelo/.cache"));
    std::fs::write(dir.join("lista"), marker()).map_err(|e| e.to_string())
}

impl Engine {
    async fn answer(&mut self, dir: &Path) -> Result<(), String> {
        let stopped = || format!("El motor de voz se cerró, casi siempre por falta de memoria. Cierra otras apps e inténtalo de nuevo; tu proyecto sigue igual. {}", log_tail(dir));
        let line = self.output.next_line().await.map_err(|e| e.to_string())?.ok_or_else(stopped)?;
        let v: serde_json::Value = serde_json::from_str(&line).map_err(|_| stopped())?;
        match v.get("error").and_then(|e| e.as_str()) {
            Some(e) => Err(format!("No se pudo generar la voz: {e}")),
            None => Ok(()),
        }
    }

    async fn start(dir: &Path) -> Result<Engine, String> {
        let (total, available) = memory();
        check_memory(total, available)?;
        std::fs::write(dir.join("motor.py"), WORKER).map_err(|e| e.to_string())?;
        let mut c = command(&python(dir), dir);
        c.arg(dir.join("motor.py")).arg("servir").arg(dir.join("modelo")).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(log_file(dir)?);
        let mut child = c.spawn().map_err(|e| format!("No se pudo iniciar el motor de voz: {e}"))?;
        let input = child.stdin.take().ok_or("sin entrada")?;
        let output = BufReader::new(child.stdout.take().ok_or("sin salida")?).lines();
        let mut engine = Engine { _child: child, input, output };
        engine.answer(dir).await?;
        Ok(engine)
    }
}

fn reference_path(dir: &Path, id: &str) -> Result<PathBuf, String> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err("Voz no válida.".into());
    }
    Ok(dir.join("referencias").join(format!("{id}.wav")))
}

/// Genera una frase con la voz de referencia ya guardada y devuelve el WAV.
pub async fn generate(dir: &Path, slot: &mut Option<Engine>, cancel: &AtomicBool, text: &str, reference: &str) -> Result<Vec<u8>, String> {
    if !installed(dir) {
        return Err("La voz todavía no está instalada.".into());
    }
    let reference = reference_path(dir, reference)?;
    let out = dir.join("frase.wav");
    let ask = serde_json::json!({ "text": text, "ref": reference, "out": out }).to_string() + "\n";
    let work = async {
        if slot.is_none() {
            *slot = Some(Engine::start(dir).await?);
        }
        let engine = slot.as_mut().ok_or("sin motor")?;
        engine.input.write_all(ask.as_bytes()).await.map_err(|e| e.to_string())?;
        engine.answer(dir).await?;
        std::fs::read(&out).map_err(|e| e.to_string())
    };
    let result = tokio::select! {
        r = work => r,
        _ = cancelled(cancel) => Err("cancelado".into()),
        _ = starved() => Err("Se detuvo la voz porque el equipo se estaba quedando sin memoria. Cierra otras apps e inténtalo de nuevo; tu proyecto sigue igual.".into()),
    };
    if result.is_err() {
        *slot = None; // un motor a medias no se reutiliza
    }
    let _ = std::fs::remove_file(&out);
    result
}

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_local_data_dir().map_err(|e| format!("No hay carpeta de datos: {e}"))?.join("voz-generada"))
}

#[tauri::command]
pub fn voice_status(app: AppHandle) -> Result<Status, String> {
    Ok(status_of(&dir(&app)?))
}

#[tauri::command]
pub async fn voice_install(app: AppHandle, voice: State<'_, Voice>, progress: Channel<Progress>) -> Result<(), String> {
    voice.cancel.store(false, Ordering::SeqCst);
    let mut slot = voice.engine.lock().await;
    *slot = None;
    let send = move |p: Progress| {
        let _ = progress.send(p);
    };
    install(&dir(&app)?, &voice.cancel, &send).await
}

/// Guarda la grabación de referencia (WAV que prepara la interfaz) de una voz con permiso.
#[tauri::command]
pub fn voice_reference(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else { return Err("Falta la grabación.".into()) };
    let id = request.headers().get("x-id").and_then(|v| v.to_str().ok()).unwrap_or_default();
    let path = reference_path(&dir(&app)?, id)?;
    std::fs::create_dir_all(path.parent().ok_or("ruta")?).and_then(|_| std::fs::write(&path, bytes)).map_err(|e| format!("No se pudo guardar la grabación: {e}"))
}

#[tauri::command]
pub async fn voice_generate(app: AppHandle, voice: State<'_, Voice>, text: String, reference: String) -> Result<Response, String> {
    voice.cancel.store(false, Ordering::SeqCst);
    let mut slot = voice.engine.lock().await;
    generate(&dir(&app)?, &mut slot, &voice.cancel, &text, &reference).await.map(Response::new)
}

#[tauri::command]
pub fn voice_cancel(voice: State<'_, Voice>) {
    voice.cancel.store(true, Ordering::SeqCst);
}

/// Cierra el motor para devolver la memoria.
#[tauri::command]
pub async fn voice_release(app: AppHandle, voice: State<'_, Voice>) -> Result<(), String> {
    *voice.engine.lock().await = None;
    let _ = std::fs::remove_dir_all(dir(&app)?.join("referencias"));
    Ok(())
}

#[tauri::command]
pub async fn voice_remove(app: AppHandle, voice: State<'_, Voice>) -> Result<(), String> {
    *voice.engine.lock().await = None;
    let d = dir(&app)?;
    if d.exists() {
        std::fs::remove_dir_all(d).map_err(|e| format!("No se pudo borrar la voz: {e}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pide_memoria_suficiente() {
        assert!(check_memory(4_000_000_000, 3_000_000_000).unwrap_err().contains("8 GB"));
        assert!(check_memory(16_000_000_000, 1_000_000_000).unwrap_err().contains("libre"));
        // Un equipo de 8 GB con la app abierta: alcanza.
        assert!(check_memory(8_000_000_000, 1_800_000_000).is_ok());
    }

    #[test]
    fn el_nombre_de_la_voz_no_sale_de_su_carpeta() {
        let d = Path::new("/x");
        assert!(reference_path(d, "../a").is_err());
        assert!(reference_path(d, "voz-1_a").is_ok());
    }

    /// Instalación y generación de verdad (descarga varios GB). `ESTUDIO_VOZ_DIR` y `ESTUDIO_VOZ_REF`.
    #[tokio::test]
    #[ignore]
    async fn motor_real() {
        let d = PathBuf::from(std::env::var("ESTUDIO_VOZ_DIR").unwrap());
        let cancel = AtomicBool::new(false);
        if !installed(&d) {
            let last = std::sync::Mutex::new("");
            install(&d, &cancel, &|p| {
                let mut l = last.lock().unwrap();
                if *l != p.step {
                    *l = p.step;
                    println!("paso {} ({})", p.step, gb(p.bytes));
                }
            })
            .await
            .unwrap();
        }
        println!("ocupa {}", gb(size_of(&d)));
        let r = reference_path(&d, "prueba").unwrap();
        std::fs::create_dir_all(r.parent().unwrap()).unwrap();
        std::fs::copy(std::env::var("ESTUDIO_VOZ_REF").unwrap(), r).unwrap();
        let mut slot = None;
        for text in ["¿Ya probaste las quesadillas de Coyoacán?", "Cuestan treinta y cinco pesos."] {
            let t = std::time::Instant::now();
            let wav = generate(&d, &mut slot, &cancel, text, "prueba").await.unwrap();
            println!("{} bytes en {:.0} s", wav.len(), t.elapsed().as_secs_f64());
            std::fs::write(d.join("salida.wav"), wav).unwrap();
        }
    }
}
