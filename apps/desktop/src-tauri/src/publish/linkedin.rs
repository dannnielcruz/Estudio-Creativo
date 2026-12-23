//! LinkedIn (perfil personal). La persona pega un token creado con el generador de LinkedIn para su
//! propia app: no hace falta guardar el secreto ni abrir un puerto. Dura 60 días.
//! LinkedIn no deja leer las publicaciones propias con este permiso, así que tras un corte se pregunta.

use serde_json::{json, Value};

use super::{api_message, read_json, secret_name, Connection, Content, Publisher, SendError};
use crate::oauth::{self, now_secs};

const VERSION: &str = "202610";
const LIFE: i64 = 60 * 86400;

fn request(p: &Publisher, token: &str, path: &str) -> reqwest::RequestBuilder {
    p.http.post(format!("{}{path}", p.ep.linkedin)).bearer_auth(token).header("Linkedin-Version", VERSION).header("X-Restli-Protocol-Version", "2.0.0")
}

async fn me(p: &Publisher, token: &str) -> Result<(String, String), SendError> {
    let v = read_json(p.http.get(format!("{}/v2/userinfo", p.ep.linkedin)).bearer_auth(token).send().await, false).await?;
    let id = v["sub"].as_str().ok_or_else(|| SendError::Failed("LinkedIn no dijo de quién es el token. Pide los permisos openid y profile.".into()))?;
    Ok((id.into(), v["name"].as_str().unwrap_or("Tu perfil").into()))
}

pub async fn connect(p: &Publisher, token: &str) -> Result<Connection, String> {
    if token.len() < 20 || token.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("Ese texto no parece un token de acceso. Cópialo completo.".into());
    }
    let (id, name) = me(p, token).await.map_err(|e| match e {
        SendError::Failed(m) | SendError::Unsure(m) => m,
        SendError::Reauth => "LinkedIn no acepta ese token: venció o está incompleto.".into(),
    })?;
    // Se cuenta desde hoy: el token se acaba de crear.
    let c = Connection { id, name, expires_at: Some(now_secs() + LIFE) };
    p.store.set(&secret_name("linkedin"), token)?;
    p.set_connection("linkedin", c.clone())?;
    Ok(c)
}

fn token(p: &Publisher) -> Result<String, SendError> {
    p.store.get(&secret_name("linkedin")).map_err(SendError::Failed)?.ok_or(SendError::Reauth)
}

pub async fn test(p: &Publisher) -> Result<Connection, SendError> {
    let mut c = p.connection("linkedin").map_err(SendError::Failed)?;
    c.name = me(p, &token(p)?).await?.1;
    p.set_connection("linkedin", c.clone()).map_err(SendError::Failed)?;
    Ok(c)
}

/// En el texto de LinkedIn estos signos son parte de su formato: sin escaparlos corta la publicación.
/// «#» se deja para que los hashtags sigan funcionando.
pub fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        if "\\|{}@[]()<>*_~".contains(c) {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// El token solo viaja a LinkedIn.
fn upload_url<'a>(p: &Publisher, url: Option<&'a str>) -> Result<&'a str, SendError> {
    url.filter(|u| u.starts_with("https://www.linkedin.com/") || u.starts_with("https://api.linkedin.com/") || u.starts_with(&p.ep.linkedin))
        .ok_or_else(|| SendError::Failed("LinkedIn no dio una dirección de subida válida.".into()))
}

async fn put(p: &Publisher, token: &str, url: &str, bytes: Vec<u8>) -> Result<String, SendError> {
    let r = p
        .http
        .put(url)
        .bearer_auth(token)
        .header("Content-Type", "application/octet-stream")
        .body(bytes)
        .send()
        .await
        .map_err(|e| SendError::Failed(oauth::net_msg(&e)))?;
    if !r.status().is_success() {
        return Err(if r.status().as_u16() == 401 { SendError::Reauth } else { SendError::Failed(format!("LinkedIn no recibió el archivo ({}).", r.status())) });
    }
    Ok(r.headers().get("etag").and_then(|h| h.to_str().ok()).unwrap_or("").to_string())
}

async fn image(p: &Publisher, token: &str, owner: &str, bytes: &[u8]) -> Result<String, SendError> {
    let body = json!({"initializeUploadRequest": {"owner": owner}});
    let v = read_json(request(p, token, "/rest/images?action=initializeUpload").json(&body).send().await, false).await?;
    let urn = v["value"]["image"].as_str().ok_or_else(|| SendError::Failed("LinkedIn no aceptó la imagen.".into()))?.to_string();
    put(p, token, upload_url(p, v["value"]["uploadUrl"].as_str())?, bytes.to_vec()).await?;
    Ok(urn)
}

async fn video(p: &Publisher, token: &str, owner: &str, bytes: &[u8]) -> Result<String, SendError> {
    let body = json!({"initializeUploadRequest": {"owner": owner, "fileSizeBytes": bytes.len(), "uploadCaptions": false, "uploadThumbnail": false}});
    let v = read_json(request(p, token, "/rest/videos?action=initializeUpload").json(&body).send().await, false).await?;
    let bad = || SendError::Failed("LinkedIn no abrió la subida del video.".into());
    let urn = v["value"]["video"].as_str().ok_or_else(bad)?.to_string();
    let mut parts = Vec::new();
    for part in v["value"]["uploadInstructions"].as_array().ok_or_else(bad)? {
        let first = part["firstByte"].as_u64().ok_or_else(bad)? as usize;
        let last = part["lastByte"].as_u64().ok_or_else(bad)? as usize;
        let chunk = bytes.get(first..=last).ok_or_else(bad)?;
        parts.push(put(p, token, upload_url(p, part["uploadUrl"].as_str())?, chunk.to_vec()).await?);
    }
    let done = json!({"finalizeUploadRequest": {"video": urn, "uploadToken": v["value"]["uploadToken"].as_str().unwrap_or(""), "uploadedPartIds": parts}});
    let r = request(p, token, "/rest/videos?action=finalizeUpload").json(&done).send().await.map_err(|e| SendError::Failed(oauth::net_msg(&e)))?;
    if !r.status().is_success() {
        return Err(SendError::Failed(format!("LinkedIn no cerró la subida del video ({}).", r.status())));
    }
    Ok(urn)
}

pub async fn send(p: &Publisher, key: &str, c: &Content) -> Result<Option<String>, SendError> {
    let owner = format!("urn:li:person:{}", p.connection("linkedin").map_err(SendError::Failed)?.id);
    let token = token(p)?;
    let content: Value = if let Some(v) = &c.video {
        json!({"media": {"id": video(p, &token, &owner, &p.staged(v)?).await?}})
    } else {
        if c.images.len() > 20 {
            return Err(SendError::Failed("LinkedIn admite hasta 20 imágenes.".into()));
        }
        let mut ids = Vec::new();
        for i in &c.images {
            ids.push(image(p, &token, &owner, &p.staged(i)?).await?);
        }
        match ids.as_slice() {
            [] => return Err(SendError::Failed("No hay ninguna imagen ni video para publicar.".into())),
            [one] => json!({"media": {"id": one}}),
            many => json!({"multiImage": {"images": many.iter().map(|id| json!({"id": id})).collect::<Vec<_>>()}}),
        }
    };
    let post = json!({
        "author": owner,
        "commentary": escape(&c.message),
        "visibility": "PUBLIC",
        "distribution": {"feedDistribution": "MAIN_FEED", "targetEntities": [], "thirdPartyDistributionChannels": []},
        "content": content,
        "lifecycleState": "PUBLISHED",
        "isReshareDisabledByAuthor": false,
    });
    p.update(key, |e| e.committed = true).map_err(SendError::Failed)?;
    let r = request(p, &token, "/rest/posts")
        .json(&post)
        .send()
        .await
        .map_err(|e| if e.is_connect() { SendError::Failed(oauth::net_msg(&e)) } else { SendError::Unsure(oauth::net_msg(&e)) })?;
    let status = r.status();
    if status.is_success() {
        let id = r.headers().get("x-restli-id").and_then(|h| h.to_str().ok());
        return Ok(id.map(|id| format!("https://www.linkedin.com/feed/update/{id}/")));
    }
    let body = r.text().await.unwrap_or_default();
    let m = format!("LinkedIn rechazó la publicación ({status}): {}", api_message(&body));
    Err(match status.as_u16() {
        401 => SendError::Reauth,
        _ if status.is_server_error() => SendError::Unsure(m),
        _ => SendError::Failed(m),
    })
}
