//! macOS puede cerrar el proceso que dibuja la interfaz (memoria, fallo de WebKit) y dejar la ventana
//! en blanco. Aquí se recarga sola y se anota, para que la interfaz reabra el proyecto autoguardado.
use std::collections::HashSet;
use std::sync::Mutex;

/// Ventanas recargadas tras un cierre del proceso que todavía no lo han consultado.
#[derive(Default)]
pub struct Crashed(Mutex<HashSet<String>>);

#[cfg(target_os = "macos")]
pub fn reload<R: tauri::Runtime>(webview: &tauri::Webview<R>) {
    use tauri::Manager;
    if let Ok(mut set) = webview.state::<Crashed>().0.lock() {
        set.insert(webview.label().to_string());
    }
    let _ = webview.reload();
}

#[tauri::command]
pub fn take_web_crash(window: tauri::Window, crashed: tauri::State<'_, Crashed>) -> bool {
    crashed.0.lock().map(|mut set| set.remove(window.label())).unwrap_or(false)
}
