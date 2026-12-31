//! Grabar la pantalla (ADR 0128). En Mac y Windows lo hace la vista web (`getDisplayMedia`); en Mac, WebKit
//! lo niega a las apps que no responden a su petición de permiso, y aquí se le responde abriendo el selector
//! del sistema. En Android la vista web no puede capturar y lo hace `ScreenRecorder.kt`, al que se llama por JNI.

use tauri::ipc::Response;
use tauri::{AppHandle, Manager};

/// Trozo máximo que se entrega de una vez a la interfaz.
const CHUNK: usize = 4 * 1024 * 1024;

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

#[tauri::command]
pub async fn screenrec_start(mic: bool, sound: bool, max_seconds: u32) -> Result<(), String> {
    let arg = format!("{},{},{}", u8::from(mic), u8::from(sound), max_seconds.clamp(10, 3600));
    match android("start", Some(&arg))?.as_str() {
        "started" => Ok(()),
        _ => Err("Ya hay una grabación en marcha.".into()),
    }
}

#[tauri::command]
pub async fn screenrec_status() -> Result<String, String> {
    android("status", None)
}

#[tauri::command]
pub async fn screenrec_stop() -> Result<(), String> {
    android("stop", None).map(drop)
}

#[tauri::command]
pub async fn screenrec_discard() -> Result<(), String> {
    android("discard", None).map(drop)
}

/// Un trozo del video grabado. La ruta es fija: la interfaz no puede pedir otro archivo.
#[tauri::command]
pub async fn screenrec_read(app: AppHandle, offset: u64) -> Result<Response, String> {
    let path = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("screenrec.mp4");
    read_at(&path, offset).map(Response::new)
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

/// Añade al delegado de la vista web el método que WebKit exige para `getDisplayMedia` en Mac.
/// Es una interfaz no pública de WebKit: si Apple la cambia, la app sigue igual y la grabación dará error.
#[cfg(target_os = "macos")]
pub fn allow_display_capture(window: &tauri::WebviewWindow) {
    let _ = window.with_webview(|webview| unsafe { mac::install(webview.inner().cast()) });
}

#[cfg(target_os = "macos")]
mod mac {
    use objc2::ffi::class_addMethod;
    use objc2::runtime::{AnyClass, AnyObject, Bool, Imp, Sel};
    use objc2::{msg_send, sel};

    /// `WKDisplayCapturePermissionDecisionScreenPrompt`: que el sistema pregunte qué se graba.
    const SCREEN_PROMPT: isize = 1;

    unsafe extern "C-unwind" fn request(
        _this: *mut AnyObject,
        _cmd: Sel,
        _webview: *mut AnyObject,
        _origin: *mut AnyObject,
        _frame: *mut AnyObject,
        _system_audio: Bool,
        decide: *const block2::Block<dyn Fn(isize)>,
    ) {
        if let Some(decide) = unsafe { decide.as_ref() } {
            decide.call((SCREEN_PROMPT,));
        }
    }

    type Handler = unsafe extern "C-unwind" fn(*mut AnyObject, Sel, *mut AnyObject, *mut AnyObject, *mut AnyObject, Bool, *const block2::Block<dyn Fn(isize)>);

    /// # Safety
    /// `webview` es el `WKWebView` vivo de la ventana y se llama en el hilo principal.
    pub unsafe fn install(webview: *mut AnyObject) {
        if webview.is_null() {
            return;
        }
        let delegate: *mut AnyObject = unsafe { msg_send![webview, UIDelegate] };
        let Some(delegate) = (unsafe { delegate.as_ref() }) else { return };
        let class: *const AnyClass = delegate.class();
        let imp: Imp = unsafe { std::mem::transmute::<Handler, Imp>(request) };
        // Si el método ya existe (otra ventana, o una versión nueva de la librería), no hace nada.
        unsafe {
            class_addMethod(
                class.cast_mut(),
                sel!(_webView:requestDisplayCapturePermissionForOrigin:initiatedByFrame:withSystemAudio:decisionHandler:),
                imp,
                c"v@:@@@B@?".as_ptr(),
            );
        }
    }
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
