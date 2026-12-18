//! OAuth 2.0 con PKCE para apps de escritorio (RFC 7636 + RFC 8252): navegador del sistema +
//! redirección a un servidor local de un solo uso en 127.0.0.1. Sin secretos en la app: solo el
//! `client_id` público de cada registro (ver docs/nube-cuentas.md).
//!
//! Este módulo no toca el llavero ni la interfaz: solo sabe construir la URL de autorización,
//! esperar la redirección, canjear el código y renovar tokens. Los extremos (`Endpoints`) se pueden
//! sustituir en las pruebas para apuntar a un proveedor simulado.

use std::time::Duration;

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use url::Url;

/// Puertos de redirección fijos: hay que registrarlos tal cual en el panel de cada proveedor
/// (Dropbox exige coincidencia exacta; Google y Microsoft ignoran el puerto).
pub const LOOPBACK_PORTS: [u16; 4] = [53682, 53683, 53684, 53685];
pub const CALLBACK_PATH: &str = "/oauth/callback";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Provider {
    Gdrive,
    Onedrive,
    Dropbox,
}

impl Provider {
    pub const ALL: [Provider; 3] = [Provider::Gdrive, Provider::Onedrive, Provider::Dropbox];
    pub fn id(self) -> &'static str {
        match self {
            Provider::Gdrive => "gdrive",
            Provider::Onedrive => "onedrive",
            Provider::Dropbox => "dropbox",
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            Provider::Gdrive => "Google Drive",
            Provider::Onedrive => "OneDrive",
            Provider::Dropbox => "Dropbox",
        }
    }
    pub fn parse(s: &str) -> Option<Provider> {
        Provider::ALL.into_iter().find(|p| p.id() == s)
    }
    /// Microsoft solo acepta `localhost` (no la IP) como redirección de cliente público.
    fn redirect_host(self) -> &'static str {
        if self == Provider::Onedrive { "localhost" } else { "127.0.0.1" }
    }
    /// `client_id` público compilado en la app (variable de entorno al compilar) o, en desarrollo,
    /// de la variable de entorno en ejecución. `None` = la app aún no se registró en ese proveedor.
    pub fn client_id(self) -> Option<String> {
        let (compiled, name) = match self {
            Provider::Gdrive => (option_env!("ESTUDIO_GOOGLE_CLIENT_ID"), "ESTUDIO_GOOGLE_CLIENT_ID"),
            Provider::Onedrive => (option_env!("ESTUDIO_MICROSOFT_CLIENT_ID"), "ESTUDIO_MICROSOFT_CLIENT_ID"),
            Provider::Dropbox => (option_env!("ESTUDIO_DROPBOX_CLIENT_ID"), "ESTUDIO_DROPBOX_CLIENT_ID"),
        };
        let v = std::env::var(name).ok().or_else(|| compiled.map(str::to_string));
        v.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
    }
    /// Google llama «secreto» al de las apps de escritorio, pero lo documenta como no confidencial
    /// (va en cada copia de la app). Es opcional y nunca se exige a los demás proveedores.
    pub fn client_secret(self) -> Option<String> {
        if self != Provider::Gdrive {
            return None;
        }
        let v = std::env::var("ESTUDIO_GOOGLE_CLIENT_SECRET").ok().or_else(|| option_env!("ESTUDIO_GOOGLE_CLIENT_SECRET").map(str::to_string));
        v.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
    }
}

/// Direcciones del proveedor. En producción son las reales; las pruebas las reemplazan.
#[derive(Clone, Debug)]
pub struct Endpoints {
    pub auth: String,
    pub token: String,
    pub api: String,
    pub content: String,
}

impl Endpoints {
    pub fn real(p: Provider) -> Endpoints {
        let s = |a: &str, t: &str, api: &str, c: &str| Endpoints { auth: a.into(), token: t.into(), api: api.into(), content: c.into() };
        match p {
            Provider::Gdrive => s(
                "https://accounts.google.com/o/oauth2/v2/auth",
                "https://oauth2.googleapis.com/token",
                "https://www.googleapis.com",
                "https://www.googleapis.com",
            ),
            Provider::Onedrive => s(
                "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
                "https://login.microsoftonline.com/common/oauth2/v2.0/token",
                "https://graph.microsoft.com/v1.0",
                "https://graph.microsoft.com/v1.0",
            ),
            Provider::Dropbox => s(
                "https://www.dropbox.com/oauth2/authorize",
                "https://api.dropboxapi.com/oauth2/token",
                "https://api.dropboxapi.com/2",
                "https://content.dropboxapi.com/2",
            ),
        }
    }
}

/// Permisos mínimos que se piden. Drive: lectura de todo (para explorar e importar) + escritura
/// solo de los archivos que la app crea. OneDrive: archivos de la persona. Dropbox: archivos.
pub fn scopes(p: Provider) -> &'static str {
    match p {
        Provider::Gdrive => "https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/drive.file",
        Provider::Onedrive => "Files.ReadWrite offline_access",
        Provider::Dropbox => "files.metadata.read files.content.read files.content.write account_info.read",
    }
}

// ---------------------------------------------------------------------------------------------
// PKCE y URL de autorización
// ---------------------------------------------------------------------------------------------

pub struct Pkce {
    pub verifier: String,
    pub challenge: String,
}

pub fn challenge_for(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

fn random_b64(n: usize) -> Result<String, String> {
    let mut b = vec![0u8; n];
    getrandom::getrandom(&mut b).map_err(|e| format!("No se pudo generar un valor aleatorio seguro: {e}"))?;
    Ok(URL_SAFE_NO_PAD.encode(b))
}

pub fn new_pkce() -> Result<Pkce, String> {
    let verifier = random_b64(48)?; // 64 caracteres (RFC 7636: 43–128)
    Ok(Pkce { challenge: challenge_for(&verifier), verifier })
}

pub fn new_state() -> Result<String, String> {
    random_b64(24)
}

pub fn redirect_uri(p: Provider, port: u16) -> String {
    format!("http://{}:{}{}", p.redirect_host(), port, CALLBACK_PATH)
}

pub fn auth_url(p: Provider, ep: &Endpoints, client_id: &str, redirect: &str, state: &str, challenge: &str) -> Result<String, String> {
    let mut u = Url::parse(&ep.auth).map_err(|e| e.to_string())?;
    {
        let mut q = u.query_pairs_mut();
        q.append_pair("client_id", client_id)
            .append_pair("response_type", "code")
            .append_pair("redirect_uri", redirect)
            .append_pair("scope", scopes(p))
            .append_pair("state", state)
            .append_pair("code_challenge", challenge)
            .append_pair("code_challenge_method", "S256");
        match p {
            Provider::Gdrive => { q.append_pair("access_type", "offline").append_pair("prompt", "consent"); }
            Provider::Dropbox => { q.append_pair("token_access_type", "offline"); }
            Provider::Onedrive => { q.append_pair("prompt", "select_account"); }
        }
    }
    Ok(u.to_string())
}

// ---------------------------------------------------------------------------------------------
// Redirección local
// ---------------------------------------------------------------------------------------------

#[derive(Debug, PartialEq, Eq)]
pub enum Callback {
    Code(String),
    /// El proveedor devolvió un error (p. ej. la persona canceló).
    Denied(String),
    /// Petición ajena (favicon, otra ruta, estado distinto): se ignora y se sigue esperando.
    Ignore,
}

/// Interpreta la primera línea de la petición HTTP. Solo acepta `GET /oauth/callback` con el
/// `state` exacto que generamos: cualquier otra cosa se ignora (defensa contra otros procesos o
/// pestañas que le peguen al puerto).
pub fn parse_callback(request_line: &str, state: &str) -> Callback {
    let mut it = request_line.split_whitespace();
    if it.next() != Some("GET") {
        return Callback::Ignore;
    }
    let Some(target) = it.next() else { return Callback::Ignore };
    let Ok(u) = Url::parse(&format!("http://localhost{target}")) else { return Callback::Ignore };
    if u.path() != CALLBACK_PATH {
        return Callback::Ignore;
    }
    let mut code = None;
    let mut error = None;
    let mut st = None;
    for (k, v) in u.query_pairs() {
        match &*k {
            "code" => code = Some(v.into_owned()),
            "error" => error = Some(v.into_owned()),
            "state" => st = Some(v.into_owned()),
            _ => {}
        }
    }
    if st.as_deref() != Some(state) {
        return Callback::Ignore;
    }
    match (code, error) {
        (_, Some(e)) => Callback::Denied(e),
        (Some(c), None) if !c.is_empty() => Callback::Code(c),
        _ => Callback::Ignore,
    }
}

const PAGE: &str = "<!doctype html><html lang=\"es\"><meta charset=\"utf-8\"><title>Estudio Creativo</title>\
<style>body{font:16px system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;background:#faf7f2;color:#2b2622}\
main{text-align:center;max-width:26rem;padding:2rem}h1{font-size:1.3rem;margin:0 0 .5rem}p{margin:0;color:#6b625a}</style>\
<main><h1>{T}</h1><p>{D}</p></main></html>";

fn response(ok: bool) -> String {
    let (t, d) = if ok {
        ("Cuenta conectada", "Ya puedes cerrar esta pestaña y volver a Estudio Creativo.")
    } else {
        ("No se conectó la cuenta", "Puedes cerrar esta pestaña y volver a intentarlo desde Estudio Creativo.")
    };
    let body = PAGE.replace("{T}", t).replace("{D}", d);
    format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\n\
         Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\nConnection: close\r\n\r\n{}",
        body.len(),
        body
    )
}

/// Abre el puerto (el primero libre de `LOOPBACK_PORTS`, solo en 127.0.0.1).
pub async fn bind_loopback(ports: &[u16]) -> Result<(TcpListener, u16), String> {
    for &p in ports {
        if let Ok(l) = TcpListener::bind(("127.0.0.1", p)).await {
            return Ok((l, p));
        }
    }
    Err("No se pudo abrir el puerto local para el inicio de sesión (otro programa usa los puertos 53682–53685).".into())
}

/// Espera la redirección hasta `timeout`. Atiende conexiones una a una; ignora las ajenas.
pub async fn wait_callback(l: &TcpListener, state: &str, timeout: Duration) -> Result<String, String> {
    let work = async {
        loop {
            let Ok((mut s, _)) = l.accept().await else { continue };
            let mut buf = Vec::with_capacity(1024);
            let mut tmp = [0u8; 1024];
            // Solo necesitamos la primera línea; límite de 8 KB y 5 s por conexión.
            let read = tokio::time::timeout(Duration::from_secs(5), async {
                while buf.len() < 8192 && !buf.windows(2).any(|w| w == b"\r\n") {
                    match s.read(&mut tmp).await {
                        Ok(0) | Err(_) => break,
                        Ok(n) => buf.extend_from_slice(&tmp[..n]),
                    }
                }
            })
            .await;
            if read.is_err() {
                continue;
            }
            let line = String::from_utf8_lossy(&buf).lines().next().unwrap_or("").to_string();
            match parse_callback(&line, state) {
                Callback::Code(c) => {
                    let _ = s.write_all(response(true).as_bytes()).await;
                    return Ok(c);
                }
                Callback::Denied(e) => {
                    let _ = s.write_all(response(false).as_bytes()).await;
                    return Err(if e == "access_denied" { "Se canceló el inicio de sesión.".to_string() } else { format!("El proveedor rechazó el inicio de sesión ({e}).") });
                }
                Callback::Ignore => {
                    let _ = s.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await;
                }
            }
        }
    };
    tokio::time::timeout(timeout, work).await.map_err(|_| "Se agotó el tiempo para iniciar sesión (5 minutos).".to_string())?
}

// ---------------------------------------------------------------------------------------------
// Tokens
// ---------------------------------------------------------------------------------------------

#[derive(Deserialize, Debug)]
struct TokenReply {
    access_token: String,
    refresh_token: Option<String>,
    expires_in: Option<i64>,
}

#[derive(Debug, Clone)]
pub struct Tokens {
    pub access: String,
    pub refresh: Option<String>,
    /// Segundos Unix en que vence el token de acceso.
    pub expires_at: i64,
}

pub fn now_secs() -> i64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

#[derive(Debug)]
pub enum TokenError {
    /// El refresh token ya no sirve (revocado, caducado): hay que volver a conectar la cuenta.
    Reauth,
    Other(String),
}

async fn post_token(http: &reqwest::Client, ep: &Endpoints, form: Vec<(&str, String)>) -> Result<Tokens, TokenError> {
    let r = http.post(&ep.token).header("Accept", "application/json").form(&form).send().await.map_err(|e| TokenError::Other(net_msg(&e)))?;
    let status = r.status();
    let text = r.text().await.map_err(|e| TokenError::Other(net_msg(&e)))?;
    if !status.is_success() {
        let err = serde_json::from_str::<serde_json::Value>(&text).ok().and_then(|v| v.get("error").and_then(|e| e.as_str().map(str::to_string))).unwrap_or_default();
        if err == "invalid_grant" || err == "interaction_required" {
            return Err(TokenError::Reauth);
        }
        return Err(TokenError::Other(format!("El proveedor rechazó la solicitud de acceso ({status}{}).", if err.is_empty() { String::new() } else { format!(": {err}") })));
    }
    let t: TokenReply = serde_json::from_str(&text).map_err(|_| TokenError::Other("Respuesta inesperada del proveedor.".into()))?;
    Ok(Tokens { access: t.access_token, refresh: t.refresh_token, expires_at: now_secs() + t.expires_in.unwrap_or(3600) })
}

pub fn net_msg(e: &reqwest::Error) -> String {
    if e.is_timeout() { "El servicio tardó demasiado en responder.".into() } else if e.is_connect() { "Sin conexión con el servicio.".into() } else { "Error de red al hablar con el servicio.".into() }
}

pub async fn exchange_code(http: &reqwest::Client, p: Provider, ep: &Endpoints, client_id: &str, code: &str, verifier: &str, redirect: &str) -> Result<Tokens, TokenError> {
    let mut f = vec![
        ("grant_type", "authorization_code".to_string()),
        ("code", code.to_string()),
        ("redirect_uri", redirect.to_string()),
        ("client_id", client_id.to_string()),
        ("code_verifier", verifier.to_string()),
    ];
    if let Some(s) = p.client_secret() {
        f.push(("client_secret", s));
    }
    post_token(http, ep, f).await
}

/// Renueva el token de acceso. Si el proveedor no devuelve un refresh token nuevo, se conserva el anterior.
pub async fn refresh(http: &reqwest::Client, p: Provider, ep: &Endpoints, client_id: &str, refresh_token: &str) -> Result<Tokens, TokenError> {
    let mut f = vec![
        ("grant_type", "refresh_token".to_string()),
        ("refresh_token", refresh_token.to_string()),
        ("client_id", client_id.to_string()),
    ];
    if p == Provider::Onedrive {
        f.push(("scope", scopes(p).to_string()));
    }
    if let Some(s) = p.client_secret() {
        f.push(("client_secret", s));
    }
    let mut t = post_token(http, ep, f).await?;
    if t.refresh.is_none() {
        t.refresh = Some(refresh_token.to_string());
    }
    Ok(t)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_cumple_rfc7636() {
        // Vector de prueba del apéndice B del RFC 7636.
        assert_eq!(challenge_for("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
        let p = new_pkce().unwrap();
        assert!((43..=128).contains(&p.verifier.len()));
        assert_eq!(p.challenge, challenge_for(&p.verifier));
        assert_ne!(new_pkce().unwrap().verifier, p.verifier);
    }

    #[test]
    fn url_de_autorizacion_incluye_pkce_y_alcances_minimos() {
        for p in Provider::ALL {
            let ep = Endpoints::real(p);
            let u = auth_url(p, &ep, "cid", &redirect_uri(p, 53682), "st", "ch").unwrap();
            let url = Url::parse(&u).unwrap();
            let q: std::collections::HashMap<_, _> = url.query_pairs().into_owned().collect();
            assert_eq!(q["code_challenge_method"], "S256");
            assert_eq!(q["code_challenge"], "ch");
            assert_eq!(q["state"], "st");
            assert_eq!(q["response_type"], "code");
            assert!(!q.contains_key("client_secret"));
            assert!(q["redirect_uri"].starts_with("http://"));
            assert!(q["redirect_uri"].ends_with("/oauth/callback"));
        }
        assert!(redirect_uri(Provider::Onedrive, 1).starts_with("http://localhost:"));
        assert!(redirect_uri(Provider::Dropbox, 1).starts_with("http://127.0.0.1:"));
        assert!(!scopes(Provider::Gdrive).contains("/auth/drive "), "no se pide acceso total a Drive");
    }

    #[test]
    fn callback_exige_estado_y_ruta() {
        let l = |t: &str| format!("GET {t} HTTP/1.1");
        assert_eq!(parse_callback(&l("/oauth/callback?code=abc&state=S"), "S"), Callback::Code("abc".into()));
        assert_eq!(parse_callback(&l("/oauth/callback?code=abc&state=OTRO"), "S"), Callback::Ignore);
        assert_eq!(parse_callback(&l("/oauth/callback?code=abc"), "S"), Callback::Ignore);
        assert_eq!(parse_callback(&l("/favicon.ico"), "S"), Callback::Ignore);
        assert_eq!(parse_callback(&l("/otra?code=abc&state=S"), "S"), Callback::Ignore);
        assert_eq!(parse_callback("POST /oauth/callback?code=a&state=S HTTP/1.1", "S"), Callback::Ignore);
        assert_eq!(parse_callback(&l("/oauth/callback?error=access_denied&state=S"), "S"), Callback::Denied("access_denied".into()));
        assert_eq!(parse_callback(&l("/oauth/callback?code=&state=S"), "S"), Callback::Ignore);
        assert_eq!(parse_callback("", "S"), Callback::Ignore);
    }

    async fn hit(port: u16, target: &str) -> String {
        let mut s = tokio::net::TcpStream::connect(("127.0.0.1", port)).await.unwrap();
        s.write_all(format!("GET {target} HTTP/1.1\r\nHost: x\r\n\r\n").as_bytes()).await.unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).await.unwrap();
        out
    }

    #[tokio::test]
    async fn servidor_local_ignora_ajenos_y_entrega_el_codigo() {
        let (l, port) = bind_loopback(&[0]).await.unwrap();
        let port = l.local_addr().map(|a| a.port()).unwrap_or(port);
        let waiter = tokio::spawn(async move { wait_callback(&l, "S", Duration::from_secs(10)).await });
        assert!(hit(port, "/favicon.ico").await.starts_with("HTTP/1.1 404"));
        assert!(hit(port, "/oauth/callback?code=x&state=MAL").await.starts_with("HTTP/1.1 404"));
        let ok = hit(port, "/oauth/callback?code=CODIGO&state=S").await;
        assert!(ok.contains("Cuenta conectada") && ok.contains("Content-Security-Policy"));
        assert_eq!(waiter.await.unwrap().unwrap(), "CODIGO");
    }

    #[tokio::test]
    async fn servidor_local_informa_cancelacion_y_tiempo_agotado() {
        let (l, _) = bind_loopback(&[0]).await.unwrap();
        let port = l.local_addr().unwrap().port();
        let w = tokio::spawn(async move { wait_callback(&l, "S", Duration::from_secs(10)).await });
        hit(port, "/oauth/callback?error=access_denied&state=S").await;
        assert_eq!(w.await.unwrap().unwrap_err(), "Se canceló el inicio de sesión.");
        let (l2, _) = bind_loopback(&[0]).await.unwrap();
        assert!(wait_callback(&l2, "S", Duration::from_millis(50)).await.unwrap_err().contains("Se agotó"));
    }
}
