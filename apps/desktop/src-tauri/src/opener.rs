//! Apertura de archivos desde el sistema (doble clic, "Abrir con…", "Compartir" en Android,
//! argumentos de línea de comandos y segunda instancia).
//!
//! Solo se aceptan archivos que existan y cuya extensión esté en `file-types.json` (la misma lista
//! que registra el instalador). Cada ruta aceptada se añade al alcance de lectura del plugin `fs`
//! (únicas rutas legibles además de las que el usuario elige en los diálogos). No se interpreta el
//! contenido: lo resuelve el frontend.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_fs::FsExt;

const FILE_TYPES: &str = include_str!("../../file-types.json");

fn extensions() -> &'static [String] {
    static LIST: std::sync::OnceLock<Vec<String>> = std::sync::OnceLock::new();
    LIST.get_or_init(|| {
        let v: serde_json::Value = serde_json::from_str(FILE_TYPES).expect("file-types.json no es JSON");
        v["groups"]
            .as_array()
            .into_iter()
            .flatten()
            .flat_map(|g| g["ext"].as_array().into_iter().flatten())
            .filter_map(|e| e.as_str().map(str::to_owned))
            .collect()
    })
}

/// Rutas recibidas antes de que la interfaz esté lista para atenderlas.
#[derive(Default)]
pub struct Pending(pub Mutex<Vec<String>>);

/// `true` si la ruta es un proyecto `.estudio` (lo único que las carpetas de nube leen y escriben).
pub fn is_project_path(p: &Path) -> bool {
    p.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("estudio"))
}

/// `true` si la app sabe abrir la extensión de la ruta (sin distinguir mayúsculas).
pub fn is_supported_path(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| extensions().iter().any(|k| e.eq_ignore_ascii_case(k)))
        .unwrap_or(false)
}

/// Filtra una lista de argumentos y devuelve las rutas admitidas y existentes.
/// Los argumentos que empiezan por `-` se ignoran; las rutas relativas se resuelven con `cwd`.
pub fn openable_paths<S: AsRef<str>>(args: &[S], cwd: Option<&Path>) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = Vec::new();
    for a in args {
        let a = a.as_ref();
        if a.is_empty() || a.starts_with('-') {
            continue;
        }
        let mut p = PathBuf::from(a);
        if p.is_relative() {
            if let Some(c) = cwd {
                p = c.join(p);
            }
        }
        if !is_supported_path(&p) {
            continue;
        }
        if let Ok(real) = p.canonicalize() {
            if real.is_file() && !out.contains(&real) {
                out.push(real);
            }
        }
    }
    out
}

/// Registra las rutas: amplía el alcance de lectura, las deja pendientes y avisa a la interfaz.
pub fn deliver(app: &AppHandle, paths: Vec<PathBuf>) {
    if paths.is_empty() {
        return;
    }
    let mut strings = Vec::new();
    for p in paths {
        if app.fs_scope().allow_file(&p).is_err() {
            continue;
        }
        strings.push(p.to_string_lossy().into_owned());
    }
    if strings.is_empty() {
        return;
    }
    if let Some(pending) = app.try_state::<Pending>() {
        pending.0.lock().unwrap().extend(strings.iter().cloned());
    }
    // Solo es un aviso: la ventana destinataria recoge las rutas con `take_pending_opens`.
    let _ = app.emit("open-files", ());
    focus_main(app);
}

pub fn focus_main(app: &AppHandle) {
    // Android no tiene ventanas que minimizar o enfocar.
    #[cfg(desktop)]
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
    #[cfg(mobile)]
    let _ = app;
}

/// La interfaz pide las rutas pendientes (y las vacía). Con varias ventanas solo las recibe la
/// principal; si ya se cerró, la primera que pregunte.
#[tauri::command]
pub fn take_pending_opens(window: tauri::WebviewWindow, pending: tauri::State<Pending>) -> Vec<String> {
    if window.label() != "main" && window.app_handle().get_webview_window("main").is_some() {
        return Vec::new();
    }
    std::mem::take(&mut *pending.0.lock().unwrap())
}

/// Android entrega `content://`: se copia cada uno a la caché y se abre la copia.
#[cfg(target_os = "android")]
pub fn deliver_uris(app: &AppHandle, uris: Vec<String>) {
    let app = app.clone();
    std::thread::spawn(move || {
        let paths = uris
            .iter()
            .filter_map(|uri| incoming("copy", Some(uri)).ok())
            .filter(|p| !p.is_empty())
            .map(PathBuf::from)
            .filter(|p| is_supported_path(p))
            .collect();
        deliver(&app, paths);
    });
}

/// Llama `IncomingFiles.<method>(context[, arg]): String` por JNI.
#[cfg(target_os = "android")]
pub fn incoming(method: &str, arg: Option<&str>) -> Result<String, String> {
    use jni::objects::{JClass, JObject, JString, JValue};
    let ctx = ndk_context::android_context();
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.map_err(|e| e.to_string())?;
    let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;
    let context = unsafe { JObject::from_raw(ctx.context().cast()) };
    let mut run = || -> jni::errors::Result<String> {
        let loader = env.call_method(&context, "getClassLoader", "()Ljava/lang/ClassLoader;", &[])?.l()?;
        let name = env.new_string("app.estudiocreativo.desktop.IncomingFiles")?;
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
        e.to_string()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("estudio-test-{}-{}", std::process::id(), name));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn detecta_extension_sin_distinguir_mayusculas() {
        for ok in ["/a/b/Mi proyecto.estudio", "C:\\x\\PROYECTO.ESTUDIO", "/a/foto.PSD", "/a/foto.jpg", "/a/toma.CR3", "/a/clip.mov"] {
            assert!(is_supported_path(Path::new(ok)), "{ok}");
        }
        assert!(!is_supported_path(Path::new("/a/b/estudio")));
        assert!(!is_supported_path(Path::new("/a/b/x.estudio.exe")));
        assert!(!is_supported_path(Path::new("/a/b/notas.txt")));
        assert!(is_project_path(Path::new("/a/X.ESTUDIO")));
        assert!(!is_project_path(Path::new("/a/foto.png")));
    }

    #[test]
    fn filtra_argumentos_y_exige_que_existan() {
        let d = tmp("filtra");
        let ok = d.join("a.estudio");
        fs::write(&ok, b"{}").unwrap();
        fs::write(d.join("b.txt"), b"x").unwrap();
        let args = vec![
            "estudio-creativo".to_string(),
            "--flag".to_string(),
            "a.estudio".to_string(),
            "b.txt".to_string(),
            "no-existe.estudio".to_string(),
            "a.estudio".to_string(),
        ];
        let got = openable_paths(&args, Some(&d));
        assert_eq!(got, vec![ok.canonicalize().unwrap()]);
    }

    #[test]
    fn ignora_directorios_con_extension_estudio() {
        let d = tmp("dir");
        fs::create_dir_all(d.join("carpeta.estudio")).unwrap();
        let got = openable_paths(&["carpeta.estudio"], Some(&d));
        assert!(got.is_empty());
    }
}
