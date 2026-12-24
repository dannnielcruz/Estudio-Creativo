//! Publicación en redes (ADR 0067). Cada persona registra su propia app: la nuestra no lleva secretos.
//!
//! * Los tokens viven en el llavero del sistema; la interfaz nunca los recibe.
//! * Antes de cada envío se anota en `publicaciones.json`. Un reintento consulta primero qué pasó:
//!   si ya salió no se repite, y si no se puede saber se le pregunta a la persona.
//! * TikTok, Pinterest y X quedan desactivadas.

mod facebook;
mod instagram;
mod linkedin;
mod youtube;

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::ipc::{InvokeBody, Request};
use tauri::{Manager, State};
use tokio::sync::oneshot;

use crate::accounts::{default_store, SecretStore, REAUTH};
use crate::oauth::{self, now_secs};

/// Aviso de «vence pronto».
pub const WARN_DAYS: i64 = 7;

#[derive(Clone)]
pub struct Endpoints {
    /// Graph API de Meta.
    pub graph: String,
    pub google_auth: String,
    pub google_token: String,
    pub youtube_api: String,
    pub youtube_upload: String,
    pub linkedin: String,
    /// Pausa entre consultas mientras Instagram procesa un video.
    pub poll: Duration,
}

impl Endpoints {
    pub fn real() -> Endpoints {
        Endpoints {
            graph: "https://graph.facebook.com/v26.0".into(),
            google_auth: "https://accounts.google.com/o/oauth2/v2/auth".into(),
            google_token: "https://oauth2.googleapis.com/token".into(),
            youtube_api: "https://www.googleapis.com/youtube/v3".into(),
            youtube_upload: "https://www.googleapis.com/upload/youtube/v3".into(),
            linkedin: "https://api.linkedin.com".into(),
            poll: Duration::from_secs(5),
        }
    }
}

type OpenUrl = Arc<dyn Fn(String) -> Result<(), String> + Send + Sync>;

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Connection {
    pub id: String,
    pub name: String,
    /// Segundos Unix en que habrá que volver a conectar; `None` si no se sabe o no vence.
    pub expires_at: Option<i64>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum SendState {
    #[default]
    Sending,
    Done,
    Unknown,
    Failed,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Entry {
    pub state: SendState,
    pub started_at: i64,
    /// `true` desde que se hace la petición que publica: antes de eso reintentar no puede duplicar.
    #[serde(default)]
    pub committed: bool,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub message: String,
    /// Dato para comprobar qué pasó: id del video (Facebook) o sesión de subida (YouTube).
    #[serde(default)]
    pub handle: Option<String>,
    #[serde(default)]
    pub size: u64,
}

#[derive(Serialize, Deserialize, Default)]
struct Data {
    #[serde(default)]
    connections: HashMap<String, Connection>,
    /// «red:cuenta:publicación» → estado.
    #[serde(default)]
    ledger: HashMap<String, Entry>,
}

#[derive(Deserialize, Clone, Debug, Default)]
pub struct Content {
    #[serde(default)]
    pub message: String,
    #[serde(default)]
    pub title: String,
    /// Ids devueltos por `publish_stage`.
    #[serde(default)]
    pub images: Vec<String>,
    #[serde(default)]
    pub video: Option<String>,
    /// YouTube: `private`, `unlisted` o `public`.
    #[serde(default)]
    pub privacy: String,
    #[serde(default)]
    pub made_for_kids: Option<bool>,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Outcome {
    Published { url: Option<String>, already: bool },
    /// No se sabe si salió: la persona tiene que mirarlo.
    Unknown { message: String },
}

/// Por qué falló un envío.
#[derive(Debug)]
pub enum SendError {
    /// Seguro que no se publicó nada.
    Failed(String),
    /// Pudo haberse publicado.
    Unsure(String),
    Reauth,
}

/// Qué pasó con un envío anterior.
pub enum Check {
    Published(Option<String>),
    NotPublished,
    CantTell(String),
}

#[derive(Serialize, Debug, Clone)]
pub struct NetworkStatus {
    pub network: &'static str,
    pub label: &'static str,
    /// `false` = preparada pero desactivada.
    pub enabled: bool,
    pub account: Option<Connection>,
    /// Días que faltan para que venza el permiso, si vence pronto.
    pub expires_in_days: Option<i64>,
    /// Todavía no se ha subido nada: YouTube empieza en privado.
    pub first_upload: bool,
}

const NETWORKS: [(&str, &str, bool); 7] = [
    ("facebook", "Facebook", true),
    ("youtube", "YouTube", true),
    ("instagram", "Instagram", true),
    ("linkedin", "LinkedIn", true),
    ("tiktok", "TikTok", false),
    ("pinterest", "Pinterest", false),
    ("x", "X", false),
];

pub struct Publisher {
    file: PathBuf,
    pub(crate) store: Box<dyn SecretStore>,
    pub(crate) http: reqwest::Client,
    pub(crate) ep: Endpoints,
    pub(crate) open_url: OpenUrl,
    pub(crate) login_timeout: Duration,
    data: Mutex<Data>,
    stage: Mutex<HashMap<String, Arc<Vec<u8>>>>,
    busy: Mutex<HashSet<String>>,
    pub(crate) cancel: Mutex<Option<oneshot::Sender<()>>>,
}

/// Libera el candado de «se está enviando» pase lo que pase.
struct Busy<'a>(&'a Publisher, String);
impl Drop for Busy<'_> {
    fn drop(&mut self) {
        self.0.busy.lock().unwrap().remove(&self.1);
    }
}

impl Publisher {
    pub fn new(file: PathBuf, store: Box<dyn SecretStore>, ep: Endpoints, open_url: OpenUrl) -> Publisher {
        let data = std::fs::read(&file).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        Publisher {
            file,
            store,
            http: reqwest::Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .connect_timeout(Duration::from_secs(20))
                .timeout(Duration::from_secs(900))
                .build()
                .unwrap_or_default(),
            ep,
            open_url,
            login_timeout: Duration::from_secs(300),
            data: Mutex::new(data),
            stage: Mutex::default(),
            busy: Mutex::default(),
            cancel: Mutex::default(),
        }
    }

    fn save(&self, d: &Data) -> Result<(), String> {
        let err = |e: std::io::Error| format!("No se pudo guardar el registro de publicaciones: {e}");
        if let Some(dir) = self.file.parent() {
            std::fs::create_dir_all(dir).map_err(err)?;
        }
        let tmp = self.file.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_vec_pretty(d).map_err(|e| e.to_string())?).map_err(err)?;
        std::fs::rename(&tmp, &self.file).map_err(err)
    }

    pub(crate) fn connection(&self, network: &str) -> Result<Connection, String> {
        self.data.lock().unwrap().connections.get(network).cloned().ok_or_else(|| "Esa cuenta no está conectada.".to_string())
    }

    pub(crate) fn set_connection(&self, network: &str, c: Connection) -> Result<(), String> {
        let mut d = self.data.lock().unwrap();
        d.connections.insert(network.into(), c);
        self.save(&d)
    }

    pub fn disconnect(&self, network: &str) -> Result<(), String> {
        self.store.delete(&secret_name(network))?;
        let mut d = self.data.lock().unwrap();
        d.connections.remove(network);
        self.save(&d)
    }

    pub fn status(&self) -> Vec<NetworkStatus> {
        let d = self.data.lock().unwrap();
        NETWORKS
            .iter()
            .map(|&(network, label, enabled)| {
                let account = d.connections.get(network).cloned();
                let days = account.as_ref().and_then(|a| a.expires_at).map(|t| (t - now_secs()).div_euclid(86400));
                let prefix = format!("{network}:");
                NetworkStatus {
                    network,
                    label,
                    enabled,
                    expires_in_days: days.filter(|d| *d <= WARN_DAYS),
                    first_upload: !d.ledger.iter().any(|(k, e)| k.starts_with(&prefix) && e.state == SendState::Done),
                    account,
                }
            })
            .collect()
    }

    pub fn stage(&self, bytes: Vec<u8>) -> Result<String, String> {
        let id = oauth::new_state()?;
        self.stage.lock().unwrap().insert(id.clone(), Arc::new(bytes));
        Ok(id)
    }

    pub(crate) fn staged(&self, id: &str) -> Result<Arc<Vec<u8>>, SendError> {
        self.stage.lock().unwrap().get(id).cloned().ok_or_else(|| SendError::Failed("Falta el archivo que se iba a subir. Vuelve a intentarlo.".into()))
    }

    pub fn clear_stage(&self) {
        self.stage.lock().unwrap().clear();
    }

    pub(crate) fn update(&self, key: &str, f: impl FnOnce(&mut Entry)) -> Result<(), String> {
        let mut d = self.data.lock().unwrap();
        f(d.ledger.entry(key.to_string()).or_default());
        self.save(&d)
    }

    fn entry(&self, key: &str) -> Option<Entry> {
        self.data.lock().unwrap().ledger.get(key).cloned()
    }

    /// Publica una vez. `not_there` = la persona miró la red y confirma que no salió.
    pub async fn publish(&self, network: &str, post: &str, content: Content, not_there: bool) -> Result<Outcome, String> {
        if !NETWORKS.iter().any(|n| n.0 == network && n.2) {
            return Err("La publicación en esa red está desactivada.".into());
        }
        let account = self.connection(network)?;
        let key = format!("{network}:{}:{post}", account.id);
        if !self.busy.lock().unwrap().insert(key.clone()) {
            return Err("Esta publicación ya se está enviando.".into());
        }
        let _busy = Busy(self, key.clone());

        let previous = self.entry(&key);
        if let Some(e) = &previous {
            if e.state == SendState::Done {
                return Ok(Outcome::Published { url: e.url.clone(), already: true });
            }
            if e.committed && e.state != SendState::Failed && !not_there {
                let check = match network {
                    "facebook" => facebook::check(self, e).await,
                    "instagram" => instagram::check(self, e).await,
                    "youtube" => youtube::check(self, e).await,
                    _ => Ok(Check::CantTell("No se sabe si el intento anterior llegó a publicarse. Míralo en tu perfil antes de enviarla otra vez.".into())),
                };
                match check.map_err(|e| self.message(network, e))? {
                    Check::Published(url) => {
                        self.update(&key, |e| {
                            e.state = SendState::Done;
                            e.url = url.clone();
                        })?;
                        return Ok(Outcome::Published { url, already: true });
                    }
                    Check::NotPublished => {}
                    Check::CantTell(message) => return Ok(Outcome::Unknown { message }),
                }
            }
        }

        // Una sesión de subida a medias se retoma; lo demás empieza de cero.
        let resume = previous.filter(|_| !not_there).and_then(|e| e.handle.map(|h| (h, e.size, e.message)));
        self.update(&key, |e| *e = Entry { started_at: now_secs(), message: content.message.clone(), ..Entry::default() })?;

        let sent = match network {
            "facebook" => facebook::send(self, &key, &content).await,
            "instagram" => instagram::send(self, &key, &content, resume).await,
            "linkedin" => linkedin::send(self, &key, &content).await,
            _ => youtube::send(self, &key, &content, resume.map(|(h, size, _)| (h, size))).await,
        };
        match sent {
            Ok(url) => {
                // Ya salió: si el disco falla se informa igual como publicada.
                let _ = self.update(&key, |e| {
                    e.state = SendState::Done;
                    e.url = url.clone();
                });
                self.clear_stage();
                Ok(Outcome::Published { url, already: false })
            }
            Err(SendError::Unsure(why)) => {
                self.update(&key, |e| e.state = SendState::Unknown)?;
                Ok(Outcome::Unknown { message: why })
            }
            Err(err) => {
                self.update(&key, |e| e.state = SendState::Failed)?;
                Err(self.message(network, err))
            }
        }
    }

    fn message(&self, network: &str, e: SendError) -> String {
        match e {
            SendError::Failed(m) | SendError::Unsure(m) => m,
            SendError::Reauth => format!("{REAUTH}El permiso de {network} venció o se revocó. Vuelve a conectar la cuenta."),
        }
    }
}

pub(crate) fn secret_name(network: &str) -> String {
    format!("publicar:{network}")
}

/// Mensaje de error de Meta y Google: `{"error": {"message": …}}`.
pub(crate) fn api_message(body: &str) -> String {
    let v: serde_json::Value = serde_json::from_str(body).unwrap_or_default();
    let m = v["error"]["message"].as_str().or_else(|| v["error_description"].as_str()).or_else(|| v["message"].as_str()).unwrap_or("");
    m.chars().take(300).collect()
}

/// Respuesta de una petición. `publishes` = si esta petición es la que publica (un corte deja la duda).
pub(crate) async fn read_json(r: Result<reqwest::Response, reqwest::Error>, publishes: bool) -> Result<serde_json::Value, SendError> {
    let unsure = |m: String| if publishes { SendError::Unsure(m) } else { SendError::Failed(m) };
    let r = r.map_err(|e| if e.is_connect() { SendError::Failed(oauth::net_msg(&e)) } else { unsure(oauth::net_msg(&e)) })?;
    let status = r.status();
    let body = r.text().await.map_err(|e| unsure(oauth::net_msg(&e)))?;
    if status.is_success() {
        return serde_json::from_str(&body).map_err(|_| unsure("La red respondió algo que no se entiende.".into()));
    }
    let detail = api_message(&body);
    let code = serde_json::from_str::<serde_json::Value>(&body).ok().and_then(|v| v["error"]["code"].as_i64());
    // 190 = token vencido o revocado en Meta.
    if status.as_u16() == 401 || code == Some(190) {
        return Err(SendError::Reauth);
    }
    let m = format!("La red rechazó la solicitud ({status}){}", if detail.is_empty() { ".".into() } else { format!(": {detail}") });
    Err(if status.is_server_error() { unsure(m) } else { SendError::Failed(m) })
}

/// Sitios a los que llevan las guías: la interfaz no puede abrir ninguna otra dirección.
const GUIDE_HOSTS: [&str; 6] = ["developers.facebook.com", "console.cloud.google.com", "sites.google.com", "www.linkedin.com", "developer.linkedin.com", "www.instagram.com"];

pub fn guide_url(raw: &str) -> Result<url::Url, String> {
    url::Url::parse(raw)
        .ok()
        .filter(|u| u.scheme() == "https" && u.username().is_empty() && u.host_str().is_some_and(|h| GUIDE_HOSTS.contains(&h)))
        .ok_or_else(|| "Esa dirección no es de una guía.".to_string())
}

// ---------------------------------------------------------------------------------------------
// Comandos
// ---------------------------------------------------------------------------------------------

pub fn init(app: &tauri::AppHandle) -> Result<Publisher, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let open_url: OpenUrl = Arc::new(|u: String| {
        if !u.starts_with("https://") {
            return Err("URL de inicio de sesión no válida.".into());
        }
        open::that(u).map_err(|e| format!("No se pudo abrir el navegador: {e}"))
    });
    Ok(Publisher::new(dir.join("publicaciones.json"), default_store(), Endpoints::real(), open_url))
}

#[tauri::command]
pub fn publish_open(url: String) -> Result<(), String> {
    open::that(guide_url(&url)?.as_str()).map_err(|e| format!("No se pudo abrir el navegador: {e}"))
}

#[tauri::command]
pub fn publish_status(s: State<'_, Publisher>) -> Vec<NetworkStatus> {
    s.status()
}

/// Cuerpo binario = una imagen o un video. Devuelve el id con el que se referencia al publicar.
#[tauri::command]
pub fn publish_stage(s: State<'_, Publisher>, request: Request<'_>) -> Result<String, String> {
    let InvokeBody::Raw(bytes) = request.body() else { return Err("El cuerpo debe ser binario.".into()) };
    s.stage(bytes.clone())
}

#[tauri::command]
pub async fn publish_send(s: State<'_, Publisher>, network: String, post: String, content: Content, not_there: bool) -> Result<Outcome, String> {
    s.publish(&network, &post, content, not_there).await
}

#[tauri::command]
pub async fn publish_facebook_pages(s: State<'_, Publisher>, token: String) -> Result<Vec<facebook::Page>, String> {
    facebook::pages(&s, token.trim()).await
}

#[tauri::command]
pub async fn publish_facebook_connect(s: State<'_, Publisher>, token: String, page: String) -> Result<Connection, String> {
    facebook::connect(&s, token.trim(), &page).await
}

#[tauri::command]
pub async fn publish_instagram_connect(s: State<'_, Publisher>, token: String, page: String) -> Result<Connection, String> {
    instagram::connect(&s, token.trim(), &page).await
}

#[tauri::command]
pub async fn publish_linkedin_connect(s: State<'_, Publisher>, token: String) -> Result<Connection, String> {
    linkedin::connect(&s, token.trim()).await
}

#[tauri::command]
pub async fn publish_youtube_connect(s: State<'_, Publisher>, client_id: String, client_secret: String) -> Result<Connection, String> {
    youtube::connect(&s, client_id.trim(), client_secret.trim()).await
}

#[tauri::command]
pub fn publish_cancel_connect(s: State<'_, Publisher>) {
    if let Some(tx) = s.cancel.lock().unwrap().take() {
        let _ = tx.send(());
    }
}

#[tauri::command]
pub async fn publish_test(s: State<'_, Publisher>, network: String) -> Result<Connection, String> {
    let r = match network.as_str() {
        "facebook" => facebook::test(&s).await,
        "youtube" => youtube::test(&s).await,
        "instagram" => instagram::test(&s).await,
        "linkedin" => linkedin::test(&s).await,
        _ => return Err("La publicación en esa red está desactivada.".into()),
    };
    r.map_err(|e| s.message(&network, e))
}

#[tauri::command]
pub fn publish_disconnect(s: State<'_, Publisher>, network: String) -> Result<(), String> {
    s.disconnect(&network)
}

#[cfg(test)]
mod tests;
