//! Páginas de Facebook. La persona pega un token de usuario de larga duración de su propia app; con
//! él se pide el token de la página, que es el único que se guarda.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::{read_json, secret_name, Check, Connection, Content, Entry, Publisher, SendError};
use crate::oauth::now_secs;

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq)]
pub struct Page {
    pub id: String,
    pub name: String,
}

struct FullPage {
    page: Page,
    token: String,
}

async fn fetch_pages(p: &Publisher, token: &str) -> Result<Vec<FullPage>, String> {
    if token.len() < 20 || token.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("Ese texto no parece un token de acceso. Cópialo completo.".into());
    }
    let url = format!("{}/me/accounts?fields=id,name,access_token&limit=100", p.ep.graph);
    let v = read_json(p.http.get(url).bearer_auth(token).send().await, false).await.map_err(plain)?;
    let pages: Vec<FullPage> = v["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|x| Some(FullPage { page: Page { id: x["id"].as_str()?.into(), name: x["name"].as_str()?.into() }, token: x["access_token"].as_str()?.into() }))
        .collect();
    if pages.is_empty() {
        return Err("Ese token no tiene ninguna página. Revisa que al generarlo marcaste tu página y los permisos de la guía.".into());
    }
    Ok(pages)
}

pub(super) fn plain(e: SendError) -> String {
    match e {
        SendError::Failed(m) | SendError::Unsure(m) => m,
        SendError::Reauth => "Facebook no acepta ese token: venció o está incompleto. Genera uno nuevo.".into(),
    }
}

pub async fn pages(p: &Publisher, token: &str) -> Result<Vec<Page>, String> {
    Ok(fetch_pages(p, token).await?.into_iter().map(|f| f.page).collect())
}

/// Vencimiento del token de usuario: (`expires_at`, `data_access_expires_at`); 0 = no vence.
async fn expiry(p: &Publisher, token: &str) -> Option<(i64, i64)> {
    let r = p.http.get(format!("{}/debug_token", p.ep.graph)).query(&[("input_token", token)]).bearer_auth(token).send().await;
    let v = read_json(r, false).await.ok()?;
    let d = &v["data"];
    Some((d["expires_at"].as_i64().unwrap_or(0), d["data_access_expires_at"].as_i64().unwrap_or(0)))
}

/// Token de la página (el que se guarda) y cuándo habrá que renovar el acceso.
pub(super) async fn page_token(p: &Publisher, token: &str, page: &str) -> Result<(String, String, Option<i64>), String> {
    let found = fetch_pages(p, token).await?.into_iter().find(|f| f.page.id == page).ok_or("Esa página no está en el token.")?;
    let (expires, data_access) = expiry(p, token).await.unwrap_or((0, 0));
    if expires != 0 && expires - now_secs() < 2 * 86400 {
        return Err("Ese token dura muy poco. Amplíalo (último paso antes de pegar) y usa el nuevo.".into());
    }
    Ok((found.token, found.page.name, (data_access > 0).then_some(data_access)))
}

pub async fn connect(p: &Publisher, token: &str, page: &str) -> Result<Connection, String> {
    let (page_token, name, expires_at) = page_token(p, token, page).await?;
    let c = Connection { id: page.into(), name, expires_at };
    p.store.set(&secret_name("facebook"), &page_token)?;
    p.set_connection("facebook", c.clone())?;
    Ok(c)
}

fn token(p: &Publisher) -> Result<String, SendError> {
    p.store.get(&secret_name("facebook")).map_err(SendError::Failed)?.ok_or(SendError::Reauth)
}

pub async fn test(p: &Publisher) -> Result<Connection, SendError> {
    let mut c = p.connection("facebook").map_err(SendError::Failed)?;
    let url = format!("{}/{}?fields=name", p.ep.graph, c.id);
    let v = read_json(p.http.get(url).bearer_auth(token(p)?).send().await, false).await?;
    if let Some(n) = v["name"].as_str() {
        c.name = n.into();
    }
    p.set_connection("facebook", c.clone()).map_err(SendError::Failed)?;
    Ok(c)
}

fn link(id: &str) -> Option<String> {
    Some(format!("https://www.facebook.com/{id}"))
}

/// Marca que la siguiente petición publica; si no se puede anotar, no se envía.
fn commit(p: &Publisher, key: &str, handle: Option<String>) -> Result<(), SendError> {
    p.update(key, |e| {
        e.committed = true;
        e.handle = handle;
    })
    .map_err(SendError::Failed)
}

async fn photo(p: &Publisher, page: &str, token: &str, bytes: &[u8], caption: Option<&str>) -> Result<Value, SendError> {
    let part = reqwest::multipart::Part::bytes(bytes.to_vec()).file_name("imagen.png");
    let mut form = reqwest::multipart::Form::new().part("source", part).text("published", if caption.is_some() { "true" } else { "false" });
    if let Some(c) = caption {
        form = form.text("caption", c.to_string());
    }
    let r = p.http.post(format!("{}/{page}/photos", p.ep.graph)).bearer_auth(token).multipart(form).send().await;
    read_json(r, caption.is_some()).await
}

pub async fn send(p: &Publisher, key: &str, c: &Content) -> Result<Option<String>, SendError> {
    let page = p.connection("facebook").map_err(SendError::Failed)?.id;
    let token = token(p)?;
    let missing = |what: &str| SendError::Unsure(format!("Facebook no devolvió {what}. Mira la página antes de reintentar."));

    if let Some(video) = &c.video {
        let bytes = p.staged(video)?;
        let url = format!("{}/{page}/video_reels", p.ep.graph);
        let start = read_json(p.http.post(&url).bearer_auth(&token).json(&json!({"upload_phase": "start"})).send().await, false).await?;
        let (Some(id), Some(upload)) = (start["video_id"].as_str(), start["upload_url"].as_str()) else {
            return Err(SendError::Failed("Facebook no abrió la subida del video.".into()));
        };
        // El token solo viaja a Meta.
        if !upload.starts_with("https://rupload.facebook.com/") && !upload.starts_with(&p.ep.graph) {
            return Err(SendError::Failed("Facebook indicó una dirección de subida inesperada.".into()));
        }
        let r = p
            .http
            .post(upload)
            .header("Authorization", format!("OAuth {token}"))
            .header("offset", "0")
            .header("file_size", bytes.len().to_string())
            .body(bytes.to_vec())
            .send()
            .await;
        read_json(r, false).await?;
        commit(p, key, Some(id.to_string()))?;
        let r = p
            .http
            .post(&url)
            .bearer_auth(&token)
            .json(&json!({"upload_phase": "finish", "video_id": id, "video_state": "PUBLISHED", "description": c.message}))
            .send()
            .await;
        read_json(r, true).await?;
        return Ok(Some(format!("https://www.facebook.com/reel/{id}")));
    }

    match c.images.as_slice() {
        [] => Err(SendError::Failed("No hay ninguna imagen ni video para publicar.".into())),
        [one] => {
            let bytes = p.staged(one)?;
            commit(p, key, None)?;
            let v = photo(p, &page, &token, &bytes, Some(&c.message)).await?;
            let id = v["post_id"].as_str().or_else(|| v["id"].as_str()).ok_or_else(|| missing("la publicación"))?;
            Ok(link(id))
        }
        many => {
            // Las fotos sueltas quedan sin publicar: repetirlas no duplica nada visible.
            let mut media = Vec::new();
            for one in many {
                let v = photo(p, &page, &token, &p.staged(one)?, None).await?;
                let id = v["id"].as_str().ok_or_else(|| SendError::Failed("Facebook no aceptó una de las imágenes.".into()))?;
                media.push(json!({"media_fbid": id}));
            }
            commit(p, key, None)?;
            let r = p.http.post(format!("{}/{page}/feed", p.ep.graph)).bearer_auth(&token).json(&json!({"message": c.message, "attached_media": media})).send().await;
            let v = read_json(r, true).await?;
            Ok(link(v["id"].as_str().ok_or_else(|| missing("la publicación"))?))
        }
    }
}

pub async fn check(p: &Publisher, e: &Entry) -> Result<Check, SendError> {
    let page = p.connection("facebook").map_err(SendError::Failed)?.id;
    let token = token(p)?;
    if let Some(video) = &e.handle {
        let r = p.http.get(format!("{}/{video}?fields=status", p.ep.graph)).bearer_auth(&token).send().await;
        let v = read_json(r, false).await?;
        return Ok(match v["status"]["publishing_phase"]["status"].as_str() {
            Some("complete" | "in_progress") => Check::Published(Some(format!("https://www.facebook.com/reel/{video}"))),
            Some("not_started") => Check::NotPublished,
            _ => Check::CantTell("Facebook no dice si el reel se publicó. Míralo en tu página.".into()),
        });
    }
    let url = format!("{}/{page}/published_posts?fields=id,message&limit=25&since={}", p.ep.graph, e.started_at - 120);
    let v = read_json(p.http.get(url).bearer_auth(&token).send().await, false).await?;
    let wanted = e.message.trim();
    let found = v["data"].as_array().into_iter().flatten().find(|x| !wanted.is_empty() && x["message"].as_str().is_some_and(|m| m.trim() == wanted));
    Ok(match found.and_then(|x| x["id"].as_str()) {
        Some(id) => Check::Published(link(id)),
        None => Check::CantTell("No se sabe si el intento anterior llegó a publicarse y no aparece uno igual en la página. Míralo antes de enviarla otra vez.".into()),
    })
}
