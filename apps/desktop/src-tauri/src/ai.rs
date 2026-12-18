//! Imágenes con IA: llavero del sistema y proxy HTTP autenticado.
//!
//! * **La llave nunca llega a la interfaz.** Se guarda en el llavero del sistema (Keychain en macOS,
//!   Administrador de credenciales en Windows). La interfaz solo puede guardarla, borrarla o preguntar
//!   si existe (`ai_key_set`, `ai_key_clear`, `ai_key_has`); no hay comando que la devuelva.
//! * **Solo salen peticiones a proveedores conocidos.** `ai_http` arma la URL con un host fijo por
//!   proveedor y una lista de prefijos de ruta permitidos; no sigue redirecciones. La CSP de la
//!   ventana sigue sin permitir ninguna red externa.
//! * El código de cada proveedor (cómo se pide una imagen) vive en TypeScript (`src/ai/`); aquí solo
//!   se añade la autenticación y se envía.

use std::collections::HashMap;
use std::time::Duration;

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use serde::{Deserialize, Serialize};

const SERVICE: &str = "app.estudiocreativo.desktop.ai";
const MAX_RESPONSE: usize = 64 * 1024 * 1024;

/// Host y prefijos de ruta permitidos por proveedor.
fn provider_rule(provider: &str) -> Option<(&'static str, &'static [&'static str])> {
    match provider {
        "openai" => Some(("https://api.openai.com", &["/v1/images/"])),
        "stability" => Some(("https://api.stability.ai", &["/v2beta/stable-image/", "/v1/user/"])),
        _ => None,
    }
}

/// Valida la ruta pedida por la interfaz y devuelve la URL final.
pub fn build_url(provider: &str, path: &str) -> Result<String, String> {
    let (base, prefixes) = provider_rule(provider).ok_or("Proveedor de IA desconocido.")?;
    if path.contains("..") || path.contains("//") || path.contains('\\') || path.contains('@') || path.contains('#') {
        return Err("Ruta no permitida.".into());
    }
    if !prefixes.iter().any(|p| path.starts_with(p)) {
        return Err("Ruta no permitida para este proveedor.".into());
    }
    Ok(format!("{base}{path}"))
}

fn entry(provider: &str) -> Result<keyring::Entry, String> {
    provider_rule(provider).ok_or("Proveedor de IA desconocido.")?;
    keyring::Entry::new(SERVICE, provider).map_err(|e| format!("No se pudo abrir el llavero: {e}"))
}

#[tauri::command]
pub fn ai_key_set(provider: String, key: String) -> Result<(), String> {
    let key = key.trim();
    if key.len() < 8 || key.len() > 512 || key.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err("La llave no parece válida.".into());
    }
    entry(&provider)?.set_password(key).map_err(|e| format!("No se pudo guardar en el llavero: {e}"))
}

#[tauri::command]
pub fn ai_key_has(provider: String) -> Result<bool, String> {
    match entry(&provider)?.get_password() {
        Ok(_) => Ok(true),
        Err(keyring::Error::NoEntry) => Ok(false),
        Err(e) => Err(format!("No se pudo leer el llavero: {e}")),
    }
}

#[tauri::command]
pub fn ai_key_clear(provider: String) -> Result<(), String> {
    match entry(&provider)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(format!("No se pudo borrar del llavero: {e}")),
    }
}

#[derive(Deserialize)]
pub struct AiFile {
    pub name: String,
    pub filename: String,
    pub mime: String,
    /// Contenido en base64.
    pub data: String,
}

#[derive(Deserialize)]
pub struct AiRequest {
    pub path: String,
    pub json: Option<serde_json::Value>,
    pub fields: Option<HashMap<String, String>>,
    pub files: Option<Vec<AiFile>>,
    pub accept: Option<String>,
}

#[derive(Serialize)]
pub struct AiResponse {
    pub status: u16,
    pub content_type: String,
    /// Cuerpo en base64.
    pub body: String,
}

/// Cabecera de autenticación de cada proveedor.
fn auth_header(_provider: &str, key: &str) -> (&'static str, String) {
    // Ambos proveedores aceptan `Authorization: Bearer`.
    ("Authorization", format!("Bearer {key}"))
}

#[tauri::command]
pub async fn ai_http(provider: String, request: AiRequest) -> Result<AiResponse, String> {
    let url = build_url(&provider, &request.path)?;
    let key = entry(&provider)?
        .get_password()
        .map_err(|e| match e {
            keyring::Error::NoEntry => "Falta la llave de este proveedor. Agrégala en Ajustes de IA.".to_string(),
            e => format!("No se pudo leer el llavero: {e}"),
        })?;
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(240))
        .build()
        .map_err(|e| e.to_string())?;
    let (hn, hv) = auth_header(&provider, &key);
    let mut rb = client.post(&url).header(hn, hv);
    if let Some(a) = request.accept.as_deref().filter(|a| a.starts_with("image/") || *a == "application/json") {
        rb = rb.header("Accept", a);
    }
    if let Some(files) = request.files.filter(|f| !f.is_empty()) {
        let mut form = reqwest::multipart::Form::new();
        for (k, v) in request.fields.unwrap_or_default() {
            form = form.text(k, v);
        }
        for f in files {
            let bytes = B64.decode(f.data.as_bytes()).map_err(|_| "Archivo de la petición dañado.".to_string())?;
            let part = reqwest::multipart::Part::bytes(bytes)
                .file_name(f.filename)
                .mime_str(&f.mime)
                .map_err(|_| "Tipo de archivo no válido.".to_string())?;
            form = form.part(f.name, part);
        }
        rb = rb.multipart(form);
    } else if let Some(fields) = request.fields.filter(|f| !f.is_empty()) {
        let mut form = reqwest::multipart::Form::new();
        for (k, v) in fields {
            form = form.text(k, v);
        }
        rb = rb.multipart(form);
    } else if let Some(j) = request.json {
        rb = rb.json(&j);
    }
    let resp = rb.send().await.map_err(|e| format!("No se pudo conectar con el proveedor: {}", e.without_url()))?;
    let status = resp.status().as_u16();
    let content_type = resp
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    if resp.content_length().is_some_and(|n| n as usize > MAX_RESPONSE) {
        return Err("La respuesta del proveedor es demasiado grande.".into());
    }
    let bytes = resp.bytes().await.map_err(|e| e.without_url().to_string())?;
    if bytes.len() > MAX_RESPONSE {
        return Err("La respuesta del proveedor es demasiado grande.".into());
    }
    Ok(AiResponse { status, content_type, body: B64.encode(&bytes) })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn url_solo_de_proveedores_y_rutas_conocidas() {
        assert_eq!(build_url("openai", "/v1/images/generations").unwrap(), "https://api.openai.com/v1/images/generations");
        assert_eq!(
            build_url("stability", "/v2beta/stable-image/edit/inpaint").unwrap(),
            "https://api.stability.ai/v2beta/stable-image/edit/inpaint"
        );
    }

    #[test]
    fn rechaza_rutas_peligrosas() {
        for p in [
            "/v1/images/../models",
            "/v1/chat/completions",
            "//evil.com/v1/images/x",
            "/v1/images/x@evil.com",
            "/v1/images/x#y",
            "v1/images/generations",
            "/v1/images\\x",
        ] {
            assert!(build_url("openai", p).is_err(), "{p}");
        }
        assert!(build_url("evil", "/v1/images/generations").is_err());
        assert!(build_url("stability", "/v1/images/generations").is_err());
    }

    #[test]
    fn llaves_con_formato_invalido_no_se_guardan() {
        assert!(ai_key_set("openai".into(), "corta".into()).is_err());
        assert!(ai_key_set("openai".into(), "con espacio en medio 123".into()).is_err());
        assert!(ai_key_set("desconocido".into(), "sk-1234567890".into()).is_err());
    }

    #[test]
    fn auth_es_bearer() {
        assert_eq!(auth_header("openai", "k").1, "Bearer k");
    }
}
