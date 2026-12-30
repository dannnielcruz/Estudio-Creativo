//! Los bytes que manda la interfaz a un comando.
//!
//! En Mac y Windows llegan como cuerpo binario. **En Android no**: Tauri no puede leer el cuerpo de una
//! petición en su WebView, así que todo viaja por `postMessage` convertido a JSON y un `Uint8Array`
//! llega como una lista de números. Ningún comando debe exigir `InvokeBody::Raw`: usa [`take`].
//!
//! Esa lista ocupa decenas de veces lo que el archivo y con un video o un proyecto grande cierra la app.
//! Por eso la tablet entrega lo grande por trozos en base64 (`stage_begin`, `stage_chunk`) a un archivo
//! temporal, y el comando que lo usa lo recoge con las cabeceras `x-staged` y `x-staged-size`.

use std::borrow::Cow;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::Engine;
use tauri::http::HeaderMap;
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager};

const BAD: &str = "Los datos llegaron incompletos o dañados. Inténtalo de nuevo.";

fn inline(body: &InvokeBody) -> Result<Cow<'_, [u8]>, String> {
    match body {
        InvokeBody::Raw(b) => Ok(b.as_slice().into()),
        InvokeBody::Json(serde_json::Value::Array(a)) => a
            .iter()
            .map(|v| v.as_u64().and_then(|n| u8::try_from(n).ok()).ok_or_else(|| BAD.to_string()))
            .collect::<Result<Vec<u8>, _>>()
            .map(Into::into),
        _ => Err(BAD.to_string()),
    }
}

fn staged_path(dir: &Path, id: &str) -> Result<PathBuf, String> {
    if id.is_empty() || id.len() > 64 || !id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-') {
        return Err(BAD.to_string());
    }
    Ok(dir.join(id))
}

fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_cache_dir().map_err(|e| e.to_string())?.join("envios"))
}

/// Crea el archivo temporal de un envío y borra los que quedaron de envíos cortados.
fn begin(dir: &Path) -> std::io::Result<String> {
    static NEXT: AtomicU64 = AtomicU64::new(0);
    fs::create_dir_all(dir)?;
    for e in fs::read_dir(dir)?.flatten() {
        let old = e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok());
        if old.is_some_and(|d| d > Duration::from_secs(3600)) {
            let _ = fs::remove_file(e.path());
        }
    }
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let id = format!("{now:x}-{:x}", NEXT.fetch_add(1, Ordering::Relaxed));
    fs::File::create(dir.join(&id))?;
    Ok(id)
}

/// Añade un trozo. `offset` es lo ya enviado: un trozo perdido o repetido se detecta aquí.
fn append(dir: &Path, id: &str, offset: u64, data: &str) -> Result<(), String> {
    let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(|_| BAD.to_string())?;
    let fail = |e: std::io::Error| format!("No hay espacio o no se pudo preparar el archivo: {e}");
    let mut f = fs::OpenOptions::new().append(true).open(staged_path(dir, id)?).map_err(fail)?;
    if f.metadata().map_err(fail)?.len() != offset {
        return Err(BAD.to_string());
    }
    f.write_all(&bytes).map_err(fail)
}

/// Lee y borra un envío. Solo vale si tiene exactamente el tamaño anunciado.
fn collect(dir: &Path, id: &str, size: Option<&str>) -> Result<Vec<u8>, String> {
    let path = staged_path(dir, id)?;
    let bytes = fs::read(&path).map_err(|_| BAD.to_string())?;
    let _ = fs::remove_file(&path);
    if size.and_then(|s| s.parse::<usize>().ok()) != Some(bytes.len()) {
        return Err(BAD.to_string());
    }
    Ok(bytes)
}

fn resolve<'a>(headers: &HeaderMap, body: &'a InvokeBody, dir: impl FnOnce() -> Result<PathBuf, String>) -> Result<Cow<'a, [u8]>, String> {
    let header = |k: &str| headers.get(k).and_then(|v| v.to_str().ok());
    match header("x-staged") {
        Some(id) => collect(&dir()?, id, header("x-staged-size")).map(Into::into),
        None => inline(body),
    }
}

/// Los bytes de una petición, vengan como vengan.
pub fn take<'a>(app: &AppHandle, request: &'a Request<'_>) -> Result<Cow<'a, [u8]>, String> {
    resolve(request.headers(), request.body(), || folder(app))
}

#[tauri::command]
pub fn stage_begin(app: AppHandle) -> Result<String, String> {
    begin(&folder(&app)?).map_err(|e| format!("No hay espacio o no se pudo preparar el archivo: {e}"))
}

#[tauri::command]
pub async fn stage_chunk(app: AppHandle, id: String, offset: u64, data: String) -> Result<(), String> {
    append(&folder(&app)?, &id, offset, &data)
}

/// Limpia un envío que ya no se va a usar (si el comando lo recogió, no hace nada).
#[tauri::command]
pub fn stage_drop(app: AppHandle, id: String) -> Result<(), String> {
    let _ = fs::remove_file(staged_path(&folder(&app)?, &id)?);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// El mensaje tal como lo publica el WebView de Android (`process-ipc-message-fn.js` de Tauri convierte
    /// el `Uint8Array` en lista) y tal como lo lee Tauri (`payload: serde_json::Value` → cuerpo).
    fn android_body(message: &str) -> InvokeBody {
        let v: serde_json::Value = serde_json::from_str(message).unwrap();
        v["payload"].clone().into()
    }

    #[test]
    fn android_entrega_los_bytes_como_lista_json() {
        let body = android_body(r#"{"cmd":"content_write","payload":[80,75,3,4,0,255]}"#);
        assert!(matches!(body, InvokeBody::Json(_)), "así llega en la tablet: nunca binario");
        assert_eq!(&*inline(&body).unwrap(), [80, 75, 3, 4, 0, 255]);
        assert_eq!(&*inline(&InvokeBody::Raw(vec![1, 255])).unwrap(), [1, 255]);
        for bad in [r#"{"payload":{"a":1}}"#, r#"{"payload":[256]}"#, r#"{"payload":[-1]}"#, r#"{"payload":null}"#] {
            assert!(inline(&android_body(bad)).is_err(), "{bad}");
        }
    }

    #[test]
    fn un_envio_por_trozos_llega_entero_una_sola_vez() {
        let dir = std::env::temp_dir().join(format!("estudio-envios-{}", std::process::id()));
        let b64 = |b: &[u8]| base64::engine::general_purpose::STANDARD.encode(b);
        let id = begin(&dir).unwrap();
        append(&dir, &id, 0, &b64(b"hola ")).unwrap();
        append(&dir, &id, 5, &b64(b"mundo")).unwrap();
        assert!(append(&dir, &id, 5, &b64(b"mundo")).is_err(), "trozo repetido");

        let mut headers = HeaderMap::new();
        headers.insert("x-staged", id.parse().unwrap());
        headers.insert("x-staged-size", "10".parse().unwrap());
        let empty = InvokeBody::Json(serde_json::json!([]));
        assert_eq!(&*resolve(&headers, &empty, || Ok(dir.clone())).unwrap(), b"hola mundo");
        assert!(resolve(&headers, &empty, || Ok(dir.clone())).is_err(), "ya se recogió");

        let id = begin(&dir).unwrap();
        append(&dir, &id, 0, &b64(b"cort")).unwrap();
        assert!(collect(&dir, &id, Some("10")).is_err(), "incompleto");
        assert!(collect(&dir, "../fuera", Some("1")).is_err());
        let _ = fs::remove_dir_all(&dir);
    }
}
