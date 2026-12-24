//! Antes de instalar una actualización de escritorio (ADR 0066): cada ventana guarda su trabajo y contesta.
//! Solo se instala si todas contestan «ok»; si alguna tiene un trabajo en curso se ofrece esperar, y si
//! alguna no pudo guardar (o no contesta) no se instala. La interfaz atiende en `src/desktopUpdate.ts`.
//!
//! También conserva el permiso sobre el archivo `.estudio` abierto: el permiso del selector del sistema
//! dura una sola ejecución y, sin él, «Guardar» tras reiniciar volvería a preguntar dónde.
#![cfg_attr(not(feature = "updater"), allow(dead_code))]

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use tauri_plugin_fs::FsExt;

#[derive(Deserialize, Clone, Debug)]
#[serde(tag = "status", rename_all = "lowercase")]
pub enum Reply {
    Ok {
        #[serde(default)]
        paths: Vec<String>,
    },
    Busy {
        detail: String,
    },
    Error {
        detail: String,
    },
}

#[derive(Debug, PartialEq)]
pub enum Outcome {
    /// Todo guardado; rutas de los archivos abiertos.
    Ready(Vec<String>),
    Busy(String),
    Failed(String),
}

#[derive(Default)]
pub struct Prep(Mutex<Round>);

#[derive(Default)]
struct Round {
    id: u32,
    replies: HashMap<String, Reply>,
}

#[derive(Serialize, Clone)]
struct Ask {
    id: u32,
    probe: bool,
}

#[tauri::command]
pub fn update_prepare_reply(window: WebviewWindow, prep: State<'_, Prep>, id: u32, reply: Reply) {
    let mut round = prep.0.lock().unwrap_or_else(|e| e.into_inner());
    if round.id == id {
        round.replies.insert(window.label().to_string(), reply);
    }
}

/// `None` mientras falte alguna ventana. Un fallo al guardar pesa más que un trabajo en curso.
fn judge(expected: &[String], replies: &HashMap<String, Reply>) -> Option<Outcome> {
    let got: Vec<&Reply> = expected.iter().filter_map(|w| replies.get(w)).collect();
    if let Some(Reply::Error { detail }) = got.iter().find(|r| matches!(r, Reply::Error { .. })) {
        return Some(Outcome::Failed(detail.clone()));
    }
    if got.len() < expected.len() {
        return None;
    }
    let busy: Vec<&str> = got.iter().filter_map(|r| if let Reply::Busy { detail } = r { Some(detail.as_str()) } else { None }).collect();
    if !busy.is_empty() {
        return Some(Outcome::Busy(busy.join(", ")));
    }
    Some(Outcome::Ready(got.iter().flat_map(|r| if let Reply::Ok { paths } = r { paths.clone() } else { Vec::new() }).collect()))
}

/// Pregunta a todas las ventanas. Con `probe` solo miran si hay algo en curso (no guardan).
pub async fn round(app: &AppHandle, probe: bool) -> Outcome {
    let expected: Vec<String> = app.webview_windows().keys().cloned().collect();
    let prep = app.state::<Prep>();
    let id = {
        let mut r = prep.0.lock().unwrap_or_else(|e| e.into_inner());
        r.id += 1;
        r.replies.clear();
        r.id
    };
    if let Err(e) = app.emit("update-prepare", Ask { id, probe }) {
        return Outcome::Failed(e.to_string());
    }
    // Guardar un proyecto grande puede tardar; tres minutos sin respuesta ya es una ventana colgada.
    for _ in 0..900 {
        pause(Duration::from_millis(200)).await;
        let done = judge(&expected, &prep.0.lock().unwrap_or_else(|e| e.into_inner()).replies);
        if let Some(outcome) = done {
            return outcome;
        }
    }
    Outcome::Failed("Una ventana de la app no respondió.".into())
}

pub async fn pause(d: Duration) {
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(d)).await;
}

/// La interfaz quita la pantalla de espera y olvida que iba a reiniciar.
pub fn cancel(app: &AppHandle) {
    let _ = app.emit("update-cancel", ());
    if let Some(file) = paths_file(app) {
        let _ = std::fs::remove_file(file);
    }
}

fn paths_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join("update-reopen.json"))
}

/// Anota las rutas que la app ya tenía permitidas. Si falla, «Guardar» preguntará dónde: no se pierde nada.
pub fn keep_paths(app: &AppHandle, paths: &[String]) {
    let Some(file) = paths_file(app) else { return };
    let allowed: Vec<PathBuf> = paths.iter().filter_map(|p| crate::cloud::authorize_file(app, p).ok()).collect();
    if let (Some(dir), Ok(json)) = (file.parent(), serde_json::to_vec(&allowed)) {
        let _ = std::fs::create_dir_all(dir).and_then(|_| std::fs::write(&file, json));
    }
}

/// Al arrancar: recupera (una sola vez) el permiso anotado antes de actualizar.
pub fn restore_paths(app: &AppHandle) {
    let Some(file) = paths_file(app) else { return };
    let Ok(json) = std::fs::read(&file) else { return };
    let _ = std::fs::remove_file(&file);
    for path in serde_json::from_slice::<Vec<PathBuf>>(&json).unwrap_or_default() {
        let _ = app.fs_scope().allow_file(&path);
    }
}

#[cfg(test)]
mod tests {
    use super::{judge, Outcome, Reply};
    use std::collections::HashMap;

    fn of(list: &[(&str, Reply)]) -> (Vec<String>, HashMap<String, Reply>) {
        (vec!["main".into(), "win-2".into()], list.iter().map(|(w, r)| (w.to_string(), r.clone())).collect())
    }
    fn ok() -> Reply {
        Reply::Ok { paths: vec!["/a.estudio".into()] }
    }

    #[test]
    fn espera_a_todas_las_ventanas() {
        let (w, r) = of(&[("main", ok())]);
        assert_eq!(judge(&w, &r), None);
        let (w, r) = of(&[("main", ok()), ("win-2", Reply::Ok { paths: vec![] })]);
        assert_eq!(judge(&w, &r), Some(Outcome::Ready(vec!["/a.estudio".into()])));
    }

    #[test]
    fn no_instala_si_algo_no_se_guardo_o_sigue_en_curso() {
        let (w, r) = of(&[("win-2", Reply::Error { detail: "sin espacio".into() })]);
        assert_eq!(judge(&w, &r), Some(Outcome::Failed("sin espacio".into())));
        let (w, r) = of(&[("main", ok()), ("win-2", Reply::Busy { detail: "una exportación".into() })]);
        assert_eq!(judge(&w, &r), Some(Outcome::Busy("una exportación".into())));
    }

    #[test]
    fn entiende_lo_que_manda_la_interfaz() {
        let r: Reply = serde_json::from_str(r#"{"status":"ok","paths":["x"]}"#).unwrap();
        assert!(matches!(r, Reply::Ok { paths } if paths == ["x"]));
        assert!(matches!(serde_json::from_str::<Reply>(r#"{"status":"busy","detail":"x"}"#), Ok(Reply::Busy { .. })));
    }
}
