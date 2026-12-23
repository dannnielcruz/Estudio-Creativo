//! Instagram (cuenta profesional unida a una página). Solo reels: el video se sube directo a Meta.
//! Un contenedor se publica una sola vez, así que comprobar su estado evita duplicados.

use serde_json::{json, Value};

use super::{facebook, read_json, secret_name, Check, Connection, Content, Entry, Publisher, SendError};

/// Punto de conexión para alojar imágenes: Instagram exige una dirección pública. Sin alojamiento
/// configurado (hoy no hay ninguno) las imágenes van con el paquete manual.
fn image_host_missing() -> SendError {
    SendError::Failed("Instagram solo recibe imágenes desde una dirección pública. Usa «Exportar paquete para publicar».".into())
}

pub async fn connect(p: &Publisher, token: &str, page: &str) -> Result<Connection, String> {
    let (page_token, _, expires_at) = facebook::page_token(p, token, page).await?;
    let url = format!("{}/{page}?fields=instagram_business_account{{id,username}}", p.ep.graph);
    let v = read_json(p.http.get(url).bearer_auth(&page_token).send().await, false).await.map_err(facebook::plain)?;
    let ig = &v["instagram_business_account"];
    let id = ig["id"].as_str().ok_or("Esa página no tiene una cuenta profesional de Instagram unida. Revisa el paso 1 de la guía.")?;
    let c = Connection { id: id.into(), name: format!("@{}", ig["username"].as_str().unwrap_or(id)), expires_at };
    p.store.set(&secret_name("instagram"), &page_token)?;
    p.set_connection("instagram", c.clone())?;
    Ok(c)
}

fn token(p: &Publisher) -> Result<String, SendError> {
    p.store.get(&secret_name("instagram")).map_err(SendError::Failed)?.ok_or(SendError::Reauth)
}

pub async fn test(p: &Publisher) -> Result<Connection, SendError> {
    let mut c = p.connection("instagram").map_err(SendError::Failed)?;
    let url = format!("{}/{}?fields=username", p.ep.graph, c.id);
    let v = read_json(p.http.get(url).bearer_auth(token(p)?).send().await, false).await?;
    if let Some(n) = v["username"].as_str() {
        c.name = format!("@{n}");
    }
    p.set_connection("instagram", c.clone()).map_err(SendError::Failed)?;
    Ok(c)
}

async fn status(p: &Publisher, token: &str, container: &str) -> Result<Option<String>, SendError> {
    let url = format!("{}/{container}?fields=status_code", p.ep.graph);
    let v: Value = read_json(p.http.get(url).bearer_auth(token).send().await, false).await?;
    Ok(v["status_code"].as_str().map(str::to_string))
}

/// Espera a que Meta termine de procesar el video (hasta 5 minutos).
async fn wait_ready(p: &Publisher, token: &str, container: &str) -> Result<(), SendError> {
    for _ in 0..60 {
        match status(p, token, container).await?.as_deref() {
            Some("FINISHED") => return Ok(()),
            Some("ERROR" | "EXPIRED") => return Err(SendError::Failed("Instagram no pudo procesar el video. Revisa que sea MP4 vertical y vuelve a intentarlo.".into())),
            _ => tokio::time::sleep(p.ep.poll).await,
        }
    }
    Err(SendError::Failed("Instagram sigue procesando el video. Vuelve a intentarlo en unos minutos: no se sube otra vez.".into()))
}

pub async fn send(p: &Publisher, key: &str, c: &Content, resume: Option<(String, u64, String)>) -> Result<Option<String>, SendError> {
    let Some(video) = &c.video else { return Err(image_host_missing()) };
    let ig = p.connection("instagram").map_err(SendError::Failed)?.id;
    let token = token(p)?;
    let bytes = p.staged(video)?;
    let size = bytes.len() as u64;
    let save = |id: &str, committed: bool| {
        p.update(key, |e| {
            e.handle = Some(id.to_string());
            e.size = size;
            e.committed = committed;
        })
        .map_err(SendError::Failed)
    };

    // Un contenedor anterior solo sirve si el video y el texto son los mismos y no se publicó.
    let mut container = None;
    if let Some((id, _, _)) = resume.filter(|(_, s, m)| *s == size && *m == c.message) {
        if matches!(status(p, &token, &id).await?.as_deref(), Some("FINISHED" | "IN_PROGRESS")) {
            save(&id, false)?;
            container = Some(id);
        }
    }
    let container = match container {
        Some(id) => id,
        None => {
            let url = format!("{}/{ig}/media", p.ep.graph);
            let body = json!({"media_type": "REELS", "upload_type": "resumable", "caption": c.message});
            let v = read_json(p.http.post(url).bearer_auth(&token).json(&body).send().await, false).await?;
            let (Some(id), Some(upload)) = (v["id"].as_str(), v["uri"].as_str()) else {
                return Err(SendError::Failed("Instagram no abrió la subida del video.".into()));
            };
            if !upload.starts_with("https://rupload.facebook.com/") && !upload.starts_with(&p.ep.graph) {
                return Err(SendError::Failed("Instagram indicó una dirección de subida inesperada.".into()));
            }
            let r = p
                .http
                .post(upload)
                .header("Authorization", format!("OAuth {token}"))
                .header("offset", "0")
                .header("file_size", size.to_string())
                .body(bytes.to_vec())
                .send()
                .await;
            read_json(r, false).await?;
            save(id, false)?;
            id.to_string()
        }
    };
    wait_ready(p, &token, &container).await?;
    save(&container, true)?;
    let url = format!("{}/{ig}/media_publish", p.ep.graph);
    let v = read_json(p.http.post(url).bearer_auth(&token).json(&json!({"creation_id": container})).send().await, true).await?;
    // El enlace es opcional: si falla, la publicación ya salió.
    let Some(id) = v["id"].as_str() else { return Ok(None) };
    let url = format!("{}/{id}?fields=permalink", p.ep.graph);
    let v = read_json(p.http.get(url).bearer_auth(&token).send().await, false).await.unwrap_or_default();
    Ok(v["permalink"].as_str().map(str::to_string))
}

pub async fn check(p: &Publisher, e: &Entry) -> Result<Check, SendError> {
    let Some(container) = &e.handle else { return Ok(Check::NotPublished) };
    Ok(match status(p, &token(p)?, container).await?.as_deref() {
        Some("PUBLISHED") => Check::Published(None),
        Some("FINISHED" | "ERROR" | "EXPIRED") => Check::NotPublished,
        _ => Check::CantTell("Instagram todavía no dice si el reel salió. Míralo en tu perfil.".into()),
    })
}
