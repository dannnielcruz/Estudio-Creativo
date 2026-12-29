//! Preferencias de accesibilidad del sistema que la WebView no publica.

/// macOS: Ajustes → Accesibilidad → Pantalla → «Reducir transparencia» (WebKit no tiene la media query).
/// En Windows la interfaz ya lo sabe por `prefers-reduced-transparency`; en el resto no hay dato.
#[tauri::command]
pub fn system_reduce_transparency() -> bool {
    #[cfg(target_os = "macos")]
    {
        objc2_app_kit::NSWorkspace::sharedWorkspace().accessibilityDisplayShouldReduceTransparency()
    }
    #[cfg(not(target_os = "macos"))]
    {
        false
    }
}
