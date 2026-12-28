//! Actualización automática en Android. El escritorio usa el plugin `updater` de Tauri; Android no lo
//! tiene, así que aquí: (1) se lee `android-latest.json` del repositorio público de releases (el mismo
//! donde está `latest.json`; sin tokens en la app), (2) se descarga el APK y se verifica su SHA-256,
//! (3) se entrega al instalador de paquetes del sistema (`ApkInstaller.kt`, copiado por scripts/android/setup.sh).
//! El APK solo se instala si está firmado con la misma llave que el instalado: la firma la comprueba Android.
//! En escritorio los tres comandos existen pero no hacen nada (el frontend solo los llama en Android).

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

/// `dueño/nombre` del repositorio público de releases, fijado al compilar (`ESTUDIO_RELEASES_REPO`).
const RELEASES_REPO: Option<&str> = option_env!("ESTUDIO_RELEASES_REPO");

#[derive(Deserialize)]
struct Manifest {
    version: String,
    url: String,
    sha256: String,
    #[serde(default)]
    notes: String,
}

#[derive(Serialize, Clone)]
pub struct UpdateInfo {
    version: String,
    notes: String,
}

/// Separa `1.2.3-beta.1` en ((1,2,3), es_preliminar).
fn parse(v: &str) -> Option<((u64, u64, u64), bool)> {
    let v = v.trim().trim_start_matches('v');
    let (core, pre) = match v.split_once('-') {
        Some((c, _)) => (c, true),
        None => (v, false),
    };
    let mut it = core.split('.').map(|p| p.parse::<u64>().ok());
    Some(((it.next()??, it.next()??, it.next()??), pre))
}

/// ¿`remote` es estrictamente más nueva que `local`? (una versión final gana a su preliminar).
fn is_newer(remote: &str, local: &str) -> bool {
    match (parse(remote), parse(local)) {
        (Some((r, rpre)), Some((l, lpre))) => r > l || (r == l && lpre && !rpre),
        _ => false,
    }
}

fn manifest_url() -> Result<String, String> {
    let repo = RELEASES_REPO.filter(|r| !r.is_empty()).ok_or("Esta compilación no tiene repositorio de versiones configurado.")?;
    Ok(format!("https://github.com/{repo}/releases/latest/download/android-latest.json"))
}

fn only_https(url: &str) -> Result<(), String> {
    if url.starts_with("https://") { Ok(()) } else { Err("La dirección de descarga no es segura.".into()) }
}

async fn fetch_manifest() -> Result<Manifest, String> {
    let r = reqwest::get(manifest_url()?).await.map_err(|e| format!("Sin conexión con el servidor de versiones: {e}"))?;
    if !r.status().is_success() {
        return Err(format!("El servidor de versiones respondió {}.", r.status()));
    }
    let m: Manifest = r.json().await.map_err(|e| format!("Respuesta de versiones no válida: {e}"))?;
    only_https(&m.url)?;
    Ok(m)
}

fn apk_path(app: &AppHandle, version: &str) -> Result<std::path::PathBuf, String> {
    // Solo caracteres de versión: la ruta nunca sale de la carpeta de caché.
    if !version.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-') {
        return Err("Versión no válida.".into());
    }
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("update");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(format!("estudio-{version}.apk")))
}

/// Busca una versión más nueva. `None` si ya está al día (o en escritorio).
#[tauri::command]
pub async fn app_update_check(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    if !cfg!(target_os = "android") {
        return Ok(None);
    }
    let m = fetch_manifest().await?;
    let local = app.package_info().version.to_string();
    Ok(is_newer(&m.version, &local).then_some(UpdateInfo { version: m.version, notes: m.notes }))
}

/// Descarga el APK de `version` (emite `app-update-progress` 0..1) y comprueba su SHA-256.
#[tauri::command]
pub async fn app_update_download(app: AppHandle, version: String) -> Result<(), String> {
    use sha2::{Digest, Sha256};
    use std::io::Write;
    let m = fetch_manifest().await?;
    if m.version != version {
        return Err("Salió otra versión mientras tanto; vuelve a buscar.".into());
    }
    let path = apk_path(&app, &version)?;
    let tmp = path.with_extension("part");
    let mut resp = reqwest::get(&m.url).await.map_err(|e| format!("No se pudo descargar: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("La descarga respondió {}.", resp.status()));
    }
    let total = resp.content_length().unwrap_or(0);
    let mut file = std::fs::File::create(&tmp).map_err(|e| e.to_string())?;
    let (mut hasher, mut got, mut last) = (Sha256::new(), 0u64, 0u64);
    while let Some(chunk) = resp.chunk().await.map_err(|e| format!("Descarga interrumpida: {e}"))? {
        hasher.update(&chunk);
        file.write_all(&chunk).map_err(|e| e.to_string())?;
        got += chunk.len() as u64;
        if total > 0 && got - last > 1_000_000 {
            last = got;
            let _ = app.emit("app-update-progress", got as f64 / total as f64);
        }
    }
    file.flush().map_err(|e| e.to_string())?;
    drop(file);
    let hex: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if !hex.eq_ignore_ascii_case(m.sha256.trim()) {
        let _ = std::fs::remove_file(&tmp);
        return Err("El archivo descargado no coincide con la huella publicada; no se instalará.".into());
    }
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    let _ = app.emit("app-update-progress", 1.0);
    Ok(())
}

/// Entrega el APK ya descargado al instalador del sistema. Devuelve `"started"` o `"needs_permission"`
/// (se abrió la pantalla para permitir instalar desde esta app; al volver hay que repetir).
#[tauri::command]
pub async fn app_update_install(app: AppHandle, version: String) -> Result<String, String> {
    let path = apk_path(&app, &version)?;
    if !path.exists() {
        return Err("La actualización no está descargada.".into());
    }
    installer("install", Some(path.to_string_lossy().as_ref()))
}

/// Qué dijo Android de la instalación en curso (ver `ApkInstaller.status`).
#[tauri::command]
pub async fn app_update_status() -> Result<String, String> {
    installer("status", None)
}

/// Vuelve a abrir la confirmación del sistema. `"none"` si Android no la ha pedido.
#[tauri::command]
pub async fn app_update_confirm() -> Result<String, String> {
    installer("confirm", None)
}

/// Salida de emergencia: descarga el APK publicado con el navegador para instalarlo a mano.
#[tauri::command]
pub async fn app_update_browser() -> Result<String, String> {
    let m = fetch_manifest().await?;
    installer("browse", Some(&m.url))
}

/// Llama `ApkInstaller.<method>(context[, arg]): String` por JNI.
#[cfg(target_os = "android")]
fn installer(method: &str, arg: Option<&str>) -> Result<String, String> {
    use jni::objects::{JClass, JObject, JString, JValue};
    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.map_err(|e| e.to_string())?;
    let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;
    let context = unsafe { JObject::from_raw(ctx.context().cast()) };
    let mut run = || -> jni::errors::Result<String> {
        let loader = env.call_method(&context, "getClassLoader", "()Ljava/lang/ClassLoader;", &[])?.l()?;
        let name = env.new_string("app.estudiocreativo.desktop.ApkInstaller")?;
        let cls = env
            .call_method(&loader, "loadClass", "(Ljava/lang/String;)Ljava/lang/Class;", &[JValue::Object(&name)])?
            .l()?;
        let cls = JClass::from(cls);
        let r = match arg {
            Some(a) => {
                let a = env.new_string(a)?;
                env.call_static_method(
                    cls,
                    method,
                    "(Landroid/content/Context;Ljava/lang/String;)Ljava/lang/String;",
                    &[JValue::Object(&context), JValue::Object(&a)],
                )?
            }
            None => env.call_static_method(cls, method, "(Landroid/content/Context;)Ljava/lang/String;", &[JValue::Object(&context)])?,
        }
        .l()?;
        Ok(env.get_string(&JString::from(r))?.into())
    };
    run().map_err(|e| {
        let _ = env.exception_clear();
        format!("No se pudo usar el instalador: {e}")
    })
}

#[cfg(not(target_os = "android"))]
fn installer(_method: &str, _arg: Option<&str>) -> Result<String, String> {
    Err("Solo disponible en Android.".into())
}

#[cfg(test)]
mod tests {
    use super::is_newer;
    #[test]
    fn compara_versiones() {
        assert!(is_newer("0.1.3", "0.1.2"));
        assert!(is_newer("v0.2.0", "0.1.9"));
        assert!(is_newer("0.1.2", "0.1.2-beta"));
        assert!(!is_newer("0.1.2", "0.1.2"));
        assert!(!is_newer("0.1.2-beta", "0.1.2"));
        assert!(!is_newer("0.1.1", "0.1.2"));
        assert!(!is_newer("basura", "0.1.2"));
    }
}
