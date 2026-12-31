//! Grabar la pantalla (ADR 0128). En Windows lo hace la vista web (`getDisplayMedia`). En Mac y Android la vista web
//! no puede, así que hay grabador propio: `screenrec/mac.rs` (ScreenCaptureKit) y `ScreenRecorder.kt` (por JNI).

#[cfg(target_os = "macos")]
mod mac;
#[cfg(any(target_os = "macos", test))]
mod mix;

use tauri::ipc::Response;
use tauri::{AppHandle, Manager};

/// Trozo máximo que se entrega de una vez a la interfaz.
const CHUNK: usize = 4 * 1024 * 1024;

#[cfg(not(target_os = "macos"))]
fn android(method: &str, arg: Option<&str>) -> Result<String, String> {
    #[cfg(target_os = "android")]
    {
        crate::google_native::call_static("ScreenRecorder", method, arg)
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (method, arg);
        Err("La grabación propia de Android solo existe en la tablet.".into())
    }
}

/// La ruta del video grabado es fija: la interfaz no puede pedir otro archivo.
fn recording_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app.path().app_cache_dir().map_err(|e| e.to_string())?.join("screenrec.mp4"))
}

/// Las llamadas de Mac esperan respuestas del sistema: van aparte para no frenar lo demás.
#[cfg(target_os = "macos")]
async fn blocking<R: Send + 'static>(f: impl FnOnce() -> R + Send + 'static) -> Result<R, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())
}

/// Pantallas y ventanas que se pueden elegir (solo Mac; los demás tienen el selector del sistema).
#[tauri::command]
pub async fn screenrec_sources() -> Result<Vec<(String, String)>, String> {
    #[cfg(target_os = "macos")]
    return blocking(mac::sources).await?;
    #[cfg(not(target_os = "macos"))]
    Ok(Vec::new())
}

#[tauri::command]
pub async fn screenrec_start(app: AppHandle, source: Option<String>, mic: bool, sound: bool, max_seconds: u32) -> Result<(), String> {
    let max_seconds = max_seconds.clamp(10, 3600);
    #[cfg(target_os = "macos")]
    {
        let path = recording_path(&app)?;
        blocking(move || mac::start(path, source.as_deref().unwrap_or(""), mic, sound, max_seconds)).await?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, source);
        let arg = format!("{},{},{max_seconds}", u8::from(mic), u8::from(sound));
        match android("start", Some(&arg))?.as_str() {
            "started" => Ok(()),
            _ => Err("Ya hay una grabación en marcha.".into()),
        }
    }
}

#[tauri::command]
pub async fn screenrec_status(app: AppHandle) -> Result<String, String> {
    #[cfg(target_os = "macos")]
    return Ok(mac::status(&recording_path(&app)?));
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        android("status", None)
    }
}

#[tauri::command]
pub async fn screenrec_stop() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    return blocking(mac::stop).await;
    #[cfg(not(target_os = "macos"))]
    android("stop", None).map(drop)
}

#[tauri::command]
pub async fn screenrec_discard(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let path = recording_path(&app)?;
        blocking(move || mac::discard(&path)).await
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        android("discard", None).map(drop)
    }
}

/// Un trozo del video grabado.
#[tauri::command]
pub async fn screenrec_read(app: AppHandle, offset: u64) -> Result<Response, String> {
    read_at(&recording_path(&app)?, offset).map(Response::new)
}

fn read_at(path: &std::path::Path, offset: u64) -> Result<Vec<u8>, String> {
    use std::io::{Read, Seek, SeekFrom};
    let fail = |e: std::io::Error| format!("No se pudo leer la grabación: {e}");
    let mut f = std::fs::File::open(path).map_err(fail)?;
    f.seek(SeekFrom::Start(offset)).map_err(fail)?;
    let mut out = Vec::with_capacity(CHUNK);
    f.take(CHUNK as u64).read_to_end(&mut out).map_err(fail)?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn el_video_se_lee_por_trozos_hasta_el_final() {
        let path = std::env::temp_dir().join(format!("estudio-screenrec-{}", std::process::id()));
        std::fs::write(&path, vec![7u8; CHUNK + 10]).unwrap();
        assert_eq!(read_at(&path, 0).unwrap().len(), CHUNK);
        assert_eq!(read_at(&path, CHUNK as u64).unwrap().len(), 10);
        assert!(read_at(&path, CHUNK as u64 + 10).unwrap().is_empty());
        let _ = std::fs::remove_file(&path);
    }
}
