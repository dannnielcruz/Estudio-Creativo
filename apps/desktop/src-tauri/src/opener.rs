//! Apertura de proyectos `.estudio` desde el sistema (doble clic, "Abrir con…",
//! argumentos de línea de comandos y segunda instancia).
//!
//! Solo se aceptan archivos con extensión `.estudio` que existan. Cada ruta aceptada se
//! añade al alcance de lectura del plugin `fs` (únicas rutas legibles además de las que
//! el usuario elige en los diálogos). No se interpreta el contenido: el formato del
//! proyecto lo resuelve el frontend.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_fs::FsExt;

pub const EXTENSION: &str = "estudio";

/// Rutas recibidas antes de que la interfaz esté lista para atenderlas.
#[derive(Default)]
pub struct Pending(pub Mutex<Vec<String>>);

/// `true` si la ruta tiene extensión `.estudio` (sin distinguir mayúsculas).
pub fn is_project_path(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case(EXTENSION))
        .unwrap_or(false)
}

/// Filtra una lista de argumentos y devuelve las rutas `.estudio` válidas y existentes.
/// Los argumentos que empiezan por `-` se ignoran; las rutas relativas se resuelven con `cwd`.
pub fn project_paths<S: AsRef<str>>(args: &[S], cwd: Option<&Path>) -> Vec<PathBuf> {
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
        if !is_project_path(&p) {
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
    let _ = app.emit("open-files", strings);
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

/// La interfaz pide las rutas recibidas mientras arrancaba (y las vacía).
#[tauri::command]
pub fn take_pending_opens(pending: tauri::State<Pending>) -> Vec<String> {
    std::mem::take(&mut *pending.0.lock().unwrap())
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
        assert!(is_project_path(Path::new("/a/b/Mi proyecto.estudio")));
        assert!(is_project_path(Path::new("C:\\x\\PROYECTO.ESTUDIO")));
        assert!(!is_project_path(Path::new("/a/b/foto.png")));
        assert!(!is_project_path(Path::new("/a/b/estudio")));
        assert!(!is_project_path(Path::new("/a/b/x.estudio.exe")));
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
        let got = project_paths(&args, Some(&d));
        assert_eq!(got, vec![ok.canonicalize().unwrap()]);
    }

    #[test]
    fn ignora_directorios_con_extension_estudio() {
        let d = tmp("dir");
        fs::create_dir_all(d.join("carpeta.estudio")).unwrap();
        let got = project_paths(&["carpeta.estudio"], Some(&d));
        assert!(got.is_empty());
    }
}
