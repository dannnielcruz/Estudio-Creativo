//! Importar de Figma (ADR 0133): la llave personal y las peticiones a la API REST oficial.
//!
//! * **La llave nunca llega a la interfaz.** Se guarda en el almacén seguro del sistema (Keychain,
//!   Administrador de credenciales, Secret Service o Keystore de Android). La interfaz solo puede
//!   guardarla, borrarla o preguntar si existe; no hay comando que la devuelva, y no se escribe en el
//!   proyecto ni en ningún registro.
//! * **Solo se lee.** `figma_get` arma la URL con el host fijo `api.figma.com` y dos rutas de lectura
//!   (basta el permiso `file_content:read`). No sigue redirecciones.
//! * **Las imágenes se bajan sin la llave**, solo por HTTPS desde los dominios de Figma o de su
//!   almacenamiento.

use std::time::Duration;

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use serde::Serialize;

use crate::accounts::default_store;

const ACCOUNT: &str = "figma-token";
const API: &str = "https://api.figma.com";
const MAX_JSON: usize = 128 * 1024 * 1024;
const MAX_IMAGE: usize = 40 * 1024 * 1024;

pub fn valid_token(token: &str) -> bool {
    (8..=512).contains(&token.len()) && token.chars().all(|c| c.is_ascii_graphic())
}

#[tauri::command]
pub async fn figma_token_set(token: String) -> Result<(), String> {
    let token = token.trim();
    if !valid_token(token) {
        return Err("La llave no parece válida.".into());
    }
    default_store().set(ACCOUNT, token)
}

#[tauri::command]
pub async fn figma_token_has() -> Result<bool, String> {
    Ok(default_store().get(ACCOUNT)?.is_some())
}

#[tauri::command]
pub async fn figma_token_clear() -> Result<(), String> {
    default_store().delete(ACCOUNT)
}

/// Las dos lecturas que hace el importador. La clave del archivo solo admite letras y números.
pub fn api_url(file_key: &str, what: &str) -> Result<String, String> {
    if !(10..=128).contains(&file_key.len()) || !file_key.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("La dirección del archivo de Figma no es válida.".into());
    }
    match what {
        "file" => Ok(format!("{API}/v1/files/{file_key}?geometry=paths")),
        "images" => Ok(format!("{API}/v1/files/{file_key}/images")),
        _ => Err("Petición no permitida.".into()),
    }
}

/// De dónde se aceptan imágenes: Figma y el almacenamiento que usa (Amazon S3 / CloudFront).
pub fn image_host_ok(url: &url::Url) -> bool {
    let Some(host) = url.host_str() else { return false };
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && (host == "figma.com" || host.ends_with(".figma.com") || host.ends_with(".amazonaws.com"))
}

async fn read_limited(mut resp: reqwest::Response, max: usize, what: &str) -> Result<Vec<u8>, String> {
    if resp.content_length().is_some_and(|n| n > max as u64) {
        return Err(format!("{what} es demasiado grande para importarlo."));
    }
    let mut out = Vec::new();
    while let Some(chunk) = resp.chunk().await.map_err(|e| format!("Se cortó la descarga: {}", e.without_url()))? {
        if out.len() + chunk.len() > max {
            return Err(format!("{what} es demasiado grande para importarlo."));
        }
        out.extend_from_slice(&chunk);
    }
    Ok(out)
}

#[derive(Serialize)]
pub struct FigmaResponse {
    pub status: u16,
    /// Segundos que pide esperar Figma cuando limita las peticiones.
    pub retry_after: Option<u64>,
    pub body: String,
}

#[tauri::command]
pub async fn figma_get(file_key: String, what: String) -> Result<FigmaResponse, String> {
    let url = api_url(&file_key, &what)?;
    let token = default_store().get(ACCOUNT)?.ok_or("Falta tu llave de Figma.")?;
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client
        .get(url)
        .header("X-Figma-Token", token)
        .send()
        .await
        .map_err(|e| format!("No se pudo conectar con Figma: {}", e.without_url()))?;
    let status = resp.status().as_u16();
    let retry_after = resp.headers().get("retry-after").and_then(|v| v.to_str().ok()).and_then(|v| v.parse().ok());
    let body = if resp.status().is_success() {
        String::from_utf8(read_limited(resp, MAX_JSON, "El archivo").await?).map_err(|_| "La respuesta de Figma no se entiende.".to_string())?
    } else {
        String::new()
    };
    Ok(FigmaResponse { status, retry_after, body })
}

#[derive(Serialize)]
pub struct FigmaImage {
    pub mime: &'static str,
    /// Contenido en base64.
    pub data: String,
}

pub fn image_mime(b: &[u8]) -> Option<&'static str> {
    if b.starts_with(&[0x89, b'P', b'N', b'G']) {
        Some("image/png")
    } else if b.starts_with(&[0xff, 0xd8, 0xff]) {
        Some("image/jpeg")
    } else if b.starts_with(b"GIF8") {
        Some("image/gif")
    } else if b.len() > 12 && b.starts_with(b"RIFF") && &b[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

#[tauri::command]
pub async fn figma_image(url: String) -> Result<FigmaImage, String> {
    let url = url::Url::parse(&url).map_err(|_| "Dirección de imagen no válida.".to_string())?;
    if !image_host_ok(&url) {
        return Err("Dirección de imagen no permitida.".into());
    }
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::custom(|a| {
            if a.previous().len() < 4 && image_host_ok(a.url()) {
                a.follow()
            } else {
                a.stop()
            }
        }))
        .timeout(Duration::from_secs(120))
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client.get(url).send().await.map_err(|e| format!("No se pudo descargar una imagen: {}", e.without_url()))?;
    if !resp.status().is_success() {
        return Err(format!("No se pudo descargar una imagen ({}).", resp.status().as_u16()));
    }
    let bytes = read_limited(resp, MAX_IMAGE, "Una imagen").await?;
    let mime = image_mime(&bytes).ok_or("Una imagen no tiene un formato compatible.")?;
    Ok(FigmaImage { mime, data: B64.encode(&bytes) })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solo_lecturas_de_un_archivo() {
        assert_eq!(api_url("AbC123def456", "file").unwrap(), "https://api.figma.com/v1/files/AbC123def456?geometry=paths");
        assert_eq!(api_url("AbC123def456", "images").unwrap(), "https://api.figma.com/v1/files/AbC123def456/images");
        for k in ["", "corta", "../../v1/me1234", "AbC123def456/comments", "AbC123def456?x=1"] {
            assert!(api_url(k, "file").is_err(), "{k}");
        }
        assert!(api_url("AbC123def456", "comments").is_err());
    }

    #[test]
    fn imagenes_solo_de_figma_y_su_almacenamiento() {
        let ok = |u: &str| image_host_ok(&url::Url::parse(u).unwrap());
        assert!(ok("https://s3-alpha.figma.com/img/abc"));
        assert!(ok("https://figma-alpha-api.s3.us-west-2.amazonaws.com/images/abc"));
        for u in ["http://s3-alpha.figma.com/x", "https://figma.com.evil.test/x", "https://evil.test/figma.com", "https://a@figma.com/x", "file:///etc/passwd"] {
            assert!(!ok(u), "{u}");
        }
    }

    #[test]
    fn llave_y_formatos() {
        assert!(valid_token("figd_abcdefgh123456"));
        assert!(!valid_token("corta"));
        assert!(!valid_token("con espacio 123456"));
        assert!(!valid_token("salto\nde línea"));
        assert_eq!(image_mime(&[0x89, b'P', b'N', b'G', 0]), Some("image/png"));
        assert_eq!(image_mime(b"<svg/>"), None);
    }
}
