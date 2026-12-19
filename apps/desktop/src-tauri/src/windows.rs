//! Ventanas adicionales del mismo proyecto (ADR 0056). Solo escritorio: Tauri móvil tiene una sola ventana.

use tauri::AppHandle;

/// Un id de proyecto o de modo solo puede llevar letras, números, `-` y `_` (va dentro de una URL).
pub fn is_safe_token(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

#[cfg(desktop)]
static NEXT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(2);

/// Abre otra ventana que se une al proyecto `doc_id` en el modo `ws`.
#[tauri::command]
#[allow(unused_variables)]
pub async fn open_window(app: AppHandle, doc_id: String, ws: String) -> Result<String, String> {
    if !is_safe_token(&doc_id) || !is_safe_token(&ws) {
        return Err("Identificador no válido".into());
    }
    #[cfg(desktop)]
    {
        use std::sync::atomic::Ordering;
        use tauri::{WebviewUrl, WebviewWindowBuilder};
        let n = NEXT.fetch_add(1, Ordering::SeqCst);
        let label = format!("win-{n}");
        let url = format!("index.html?join={doc_id}&ws={ws}");
        WebviewWindowBuilder::new(&app, &label, WebviewUrl::App(url.into()))
            .title("Estudio Creativo")
            .inner_size(1280.0, 800.0)
            .min_inner_size(1000.0, 640.0)
            .disable_drag_drop_handler()
            .build()
            .map_err(|e| e.to_string())?;
        Ok(label)
    }
    #[cfg(mobile)]
    {
        Err("Esta plataforma solo permite una ventana.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::is_safe_token;
    #[test]
    fn tokens() {
        assert!(is_safe_token("abc-123_X"));
        assert!(!is_safe_token(""));
        assert!(!is_safe_token("a b"));
        assert!(!is_safe_token("a&ws=ui"));
        assert!(!is_safe_token("../x"));
    }
}
