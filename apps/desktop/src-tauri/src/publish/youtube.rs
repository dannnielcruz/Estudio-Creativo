//! YouTube: OAuth de escritorio (PKCE y puerto local) con la app que registra la persona, y subida
//! reanudable. YouTube solo crea el video cuando llegan todos los bytes de una sesión, así que
//! retomar la misma sesión nunca duplica.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::oneshot;

use super::{api_message, read_json, secret_name, Check, Connection, Content, Entry, Publisher, SendError};
use crate::oauth::{self, now_secs};

const SCOPES: &str = "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly";

#[derive(Serialize, Deserialize)]
struct Secret {
    client_id: String,
    client_secret: String,
    refresh: String,
}

async fn token_request(p: &Publisher, form: &[(&str, &str)]) -> Result<Value, SendError> {
    let r = p.http.post(&p.ep.google_token).form(form).send().await.map_err(|e| SendError::Failed(oauth::net_msg(&e)))?;
    let status = r.status();
    let body = r.text().await.map_err(|e| SendError::Failed(oauth::net_msg(&e)))?;
    let v: Value = serde_json::from_str(&body).unwrap_or_default();
    if status.is_success() && v["access_token"].is_string() {
        return Ok(v);
    }
    match v["error"].as_str() {
        Some("invalid_grant") => Err(SendError::Reauth),
        Some("invalid_client") => Err(SendError::Failed("Google no reconoce el ID de cliente o el secreto. Cópialos de nuevo.".into())),
        _ => Err(SendError::Failed(format!("Google rechazó el inicio de sesión ({status}): {}", api_message(&body)))),
    }
}

async fn access(p: &Publisher) -> Result<String, SendError> {
    let s = p.store.get(&secret_name("youtube")).map_err(SendError::Failed)?.ok_or(SendError::Reauth)?;
    let s: Secret = serde_json::from_str(&s).map_err(|_| SendError::Reauth)?;
    let v = token_request(p, &[("grant_type", "refresh_token"), ("refresh_token", &s.refresh), ("client_id", &s.client_id), ("client_secret", &s.client_secret)]).await?;
    Ok(v["access_token"].as_str().unwrap_or_default().to_string())
}

async fn channel(p: &Publisher, token: &str) -> Result<(String, String), SendError> {
    let url = format!("{}/channels?part=snippet&mine=true", p.ep.youtube_api);
    let v = read_json(p.http.get(url).bearer_auth(token).send().await, false).await?;
    let c = &v["items"][0];
    match (c["id"].as_str(), c["snippet"]["title"].as_str()) {
        (Some(id), Some(name)) => Ok((id.into(), name.into())),
        _ => Err(SendError::Failed("Esa cuenta de Google no tiene un canal de YouTube.".into())),
    }
}

pub async fn connect(p: &Publisher, client_id: &str, client_secret: &str) -> Result<Connection, String> {
    let bad = |s: &str| s.len() < 8 || s.len() > 512 || s.chars().any(|c| c.is_whitespace() || c.is_control());
    if bad(client_id) || bad(client_secret) {
        return Err("Pega el ID de cliente y el secreto completos.".into());
    }
    let (listener, port) = oauth::bind_loopback(&oauth::LOOPBACK_PORTS).await?;
    let port = listener.local_addr().map(|a| a.port()).unwrap_or(port);
    let redirect = format!("http://127.0.0.1:{port}{}", oauth::CALLBACK_PATH);
    let pkce = oauth::new_pkce()?;
    let state = oauth::new_state()?;
    let mut url = url::Url::parse(&p.ep.google_auth).map_err(|e| e.to_string())?;
    url.query_pairs_mut()
        .append_pair("client_id", client_id)
        .append_pair("response_type", "code")
        .append_pair("redirect_uri", &redirect)
        .append_pair("scope", SCOPES)
        .append_pair("state", &state)
        .append_pair("code_challenge", &pkce.challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent");
    let (tx, rx) = oneshot::channel();
    if let Some(old) = p.cancel.lock().unwrap().replace(tx) {
        let _ = old.send(());
    }
    (p.open_url)(url.to_string())?;
    let code = tokio::select! {
        r = oauth::wait_callback(&listener, &state, p.login_timeout) => r,
        _ = rx => Err("Se canceló el inicio de sesión.".to_string()),
    };
    p.cancel.lock().unwrap().take();
    drop(listener);
    let code = code?;
    let plain = |e: SendError| match e {
        SendError::Failed(m) | SendError::Unsure(m) => m,
        SendError::Reauth => "Google rechazó el permiso. Vuelve a intentarlo.".into(),
    };
    let v = token_request(
        p,
        &[("grant_type", "authorization_code"), ("code", &code), ("redirect_uri", &redirect), ("client_id", client_id), ("client_secret", client_secret), ("code_verifier", &pkce.verifier)],
    )
    .await
    .map_err(plain)?;
    let refresh = v["refresh_token"].as_str().ok_or("Google no entregó un permiso duradero. Inténtalo de nuevo.")?;
    let (id, name) = channel(p, v["access_token"].as_str().unwrap_or_default()).await.map_err(plain)?;
    // Con la app «en prueba», Google avisa cuándo vence el permiso (7 días).
    let expires_at = v["refresh_token_expires_in"].as_i64().map(|s| now_secs() + s);
    let secret = Secret { client_id: client_id.into(), client_secret: client_secret.into(), refresh: refresh.into() };
    p.store.set(&secret_name("youtube"), &serde_json::to_string(&secret).map_err(|e| e.to_string())?)?;
    let c = Connection { id, name, expires_at };
    p.set_connection("youtube", c.clone())?;
    Ok(c)
}

pub async fn test(p: &Publisher) -> Result<Connection, SendError> {
    let mut c = p.connection("youtube").map_err(SendError::Failed)?;
    let token = access(p).await?;
    c.name = channel(p, &token).await?.1;
    p.set_connection("youtube", c.clone()).map_err(SendError::Failed)?;
    Ok(c)
}

enum Session {
    Done(Option<String>),
    /// Bytes que YouTube ya tiene.
    Partial(u64),
    Gone,
}

fn watch(v: &Value) -> Option<String> {
    v["id"].as_str().map(|id| format!("https://youtu.be/{id}"))
}

async fn session_status(p: &Publisher, token: &str, session: &str, size: u64) -> Result<Session, SendError> {
    let r = p
        .http
        .put(session)
        .bearer_auth(token)
        .header("Content-Range", format!("bytes */{size}"))
        .header("Content-Length", "0")
        .send()
        .await
        .map_err(|e| SendError::Unsure(oauth::net_msg(&e)))?;
    match r.status().as_u16() {
        200 | 201 => Ok(Session::Done(watch(&r.json().await.unwrap_or_default()))),
        308 => {
            let had = r.headers().get("range").and_then(|h| h.to_str().ok()).and_then(|h| h.rsplit('-').next()).and_then(|n| n.parse::<u64>().ok());
            Ok(Session::Partial(had.map_or(0, |n| n + 1)))
        }
        401 => Err(SendError::Reauth),
        404 | 410 => Ok(Session::Gone),
        s => Err(SendError::Unsure(format!("YouTube no respondió sobre la subida ({s})."))),
    }
}

async fn put_from(p: &Publisher, token: &str, session: &str, bytes: &[u8], from: u64) -> Result<Option<String>, SendError> {
    let size = bytes.len() as u64;
    let mut rb = p.http.put(session).bearer_auth(token).header("Content-Type", "video/*");
    if from > 0 {
        rb = rb.header("Content-Range", format!("bytes {from}-{}/{size}", size - 1));
    }
    let v = read_json(rb.body(bytes[from as usize..].to_vec()).send().await, true).await?;
    Ok(watch(&v))
}

pub async fn send(p: &Publisher, key: &str, c: &Content, resume: Option<(String, u64)>) -> Result<Option<String>, SendError> {
    let video = c.video.as_ref().ok_or_else(|| SendError::Failed("YouTube necesita un video.".into()))?;
    let bytes = p.staged(video)?;
    let size = bytes.len() as u64;
    let title = c.title.trim();
    if title.is_empty() || title.chars().count() > 100 || title.contains(['<', '>']) {
        return Err(SendError::Failed("El título debe tener de 1 a 100 caracteres, sin < ni >.".into()));
    }
    if !["private", "unlisted", "public"].contains(&c.privacy.as_str()) {
        return Err(SendError::Failed("Elige quién puede ver el video.".into()));
    }
    let kids = c.made_for_kids.ok_or_else(|| SendError::Failed("Indica si el video es para niños.".into()))?;
    let token = access(p).await?;
    let save = |session: &str| {
        p.update(key, |e| {
            e.committed = true;
            e.handle = Some(session.to_string());
            e.size = size;
        })
        .map_err(SendError::Failed)
    };

    // Retomar solo si es el mismo archivo (mismo tamaño).
    if let Some((session, _)) = resume.filter(|(_, old)| *old == size) {
        save(&session)?;
        match session_status(p, &token, &session, size).await? {
            Session::Done(url) => return Ok(url),
            Session::Partial(from) if from < size => return put_from(p, &token, &session, &bytes, from).await,
            _ => {}
        }
    }

    let url = format!("{}/videos?uploadType=resumable&part=snippet,status", p.ep.youtube_upload);
    let meta = json!({
        "snippet": { "title": title, "description": c.message },
        "status": { "privacyStatus": c.privacy, "selfDeclaredMadeForKids": kids },
    });
    let r = p
        .http
        .post(url)
        .bearer_auth(&token)
        .header("X-Upload-Content-Length", size.to_string())
        .header("X-Upload-Content-Type", "video/*")
        .json(&meta)
        .send()
        .await
        .map_err(|e| SendError::Failed(oauth::net_msg(&e)))?;
    if !r.status().is_success() {
        let status = r.status().as_u16();
        let body = r.text().await.unwrap_or_default();
        return Err(if status == 401 { SendError::Reauth } else { SendError::Failed(format!("YouTube rechazó la subida ({status}): {}", api_message(&body))) });
    }
    let session = r.headers().get("location").and_then(|h| h.to_str().ok()).map(str::to_string).ok_or_else(|| SendError::Failed("YouTube no abrió la subida.".into()))?;
    if !session.starts_with("https://www.googleapis.com/") && !session.starts_with(&p.ep.youtube_upload) {
        return Err(SendError::Failed("YouTube indicó una dirección de subida inesperada.".into()));
    }
    save(&session)?;
    put_from(p, &token, &session, &bytes, 0).await
}

pub async fn check(p: &Publisher, e: &Entry) -> Result<Check, SendError> {
    let Some(session) = &e.handle else { return Ok(Check::NotPublished) };
    let token = access(p).await?;
    Ok(match session_status(p, &token, session, e.size).await? {
        Session::Done(url) => Check::Published(url),
        // Sin todos los bytes no hay video: `send` retoma esta misma sesión.
        Session::Partial(_) => Check::NotPublished,
        Session::Gone => Check::CantTell("La subida anterior ya no se puede consultar. Mira tu canal antes de enviarla otra vez.".into()),
    })
}
