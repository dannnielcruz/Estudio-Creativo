//! Cuentas de nube conectadas por OAuth (Google Drive, OneDrive, Dropbox).
//!
//! * Los **tokens nunca llegan a la interfaz web**: el `refresh token` vive en el llavero del
//!   sistema (Keychain de macOS / Administrador de credenciales de Windows) y el de acceso solo en
//!   memoria. La interfaz solo ve un identificador de cuenta y su nombre.
//! * Toda la red sale de Rust; la CSP de la ventana sigue sin permitir ningún dominio externo.
//! * La lista de cuentas (sin secretos) se guarda en `cuentas.json` dentro de la carpeta de datos de la app.
//! * Los `client_id` son públicos y se compilan en la app; no hay secretos (ver docs/nube-cuentas.md).
//! * En la tablet Android, Google Drive lo autoriza el sistema (`google_native.rs`); OneDrive y Dropbox
//!   usan el mismo navegador y redirección local que el escritorio, con el permiso cifrado por Keystore.

use std::collections::HashMap;
use std::future::Future;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{Manager, State};
use tokio::sync::oneshot;

use crate::google_native::{self, Login, NativeAuth, NativeToken};
use crate::oauth::{self, Endpoints, Provider, TokenError, Tokens};
use crate::remote::{self, Ctx, Entry, Expect, Meta, Outcome, RemoteError};

/// Prefijo del mensaje de error cuando la sesión caducó y hay que volver a conectar la cuenta.
pub const REAUTH: &str = "REAUTH:";
/// Cuánto se reutiliza un token de Android antes de pedir otro a Play Services (que ya los renueva).
const NATIVE_TOKEN_SECS: i64 = 300;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct AccountInfo {
    pub id: String,
    pub provider: String,
    pub name: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct ProviderInfo {
    pub provider: String,
    pub label: String,
    /// `false` = la app todavía no tiene `client_id` para este proveedor (falta registrar la app).
    pub configured: bool,
}

// ---------------------------------------------------------------------------------------------
// Almacén de secretos
// ---------------------------------------------------------------------------------------------

pub trait SecretStore: Send + Sync {
    fn get(&self, account: &str) -> Result<Option<String>, String>;
    fn set(&self, account: &str, secret: &str) -> Result<(), String>;
    fn delete(&self, account: &str) -> Result<(), String>;
}

/// Almacén en memoria: pruebas y plataformas sin llavero.
#[derive(Default)]
#[allow(dead_code)]
pub struct MemoryStore(Mutex<HashMap<String, String>>);
impl SecretStore for MemoryStore {
    fn get(&self, a: &str) -> Result<Option<String>, String> {
        Ok(self.0.lock().unwrap().get(a).cloned())
    }
    fn set(&self, a: &str, s: &str) -> Result<(), String> {
        self.0.lock().unwrap().insert(a.into(), s.into());
        Ok(())
    }
    fn delete(&self, a: &str) -> Result<(), String> {
        self.0.lock().unwrap().remove(a);
        Ok(())
    }
}

/// Llavero del sistema. Se guarda el secreto como bytes (no como texto) para no duplicar su
/// tamaño en UTF-16 en Windows, cuyo límite por credencial es de ~2.5 KB.
#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
pub struct KeyringStore;
#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
impl KeyringStore {
    fn entry(a: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new("app.estudiocreativo.desktop.cuentas", a).map_err(|e| format!("Llavero no disponible: {e}"))
    }
}
#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
impl SecretStore for KeyringStore {
    fn get(&self, a: &str) -> Result<Option<String>, String> {
        match Self::entry(a)?.get_secret() {
            Ok(b) => Ok(String::from_utf8(b).ok()),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(format!("No se pudo leer el llavero: {e}")),
        }
    }
    fn set(&self, a: &str, s: &str) -> Result<(), String> {
        Self::entry(a)?.set_secret(s.as_bytes()).map_err(|e| format!("No se pudo guardar en el llavero: {e}"))
    }
    fn delete(&self, a: &str) -> Result<(), String> {
        match Self::entry(a)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(format!("No se pudo borrar del llavero: {e}")),
        }
    }
}

/// Android: cifrado con una llave de Android Keystore (`CloudAuth.kt`).
#[cfg(target_os = "android")]
pub struct KeystoreStore;
#[cfg(target_os = "android")]
fn cloud_auth(method: &str, arg: &str) -> Result<Option<String>, String> {
    let r = google_native::call_static("CloudAuth", method, Some(arg)).map_err(|e| format!("La tablet no respondió: {e}"))?;
    match r.split_once(':') {
        Some(("ok", v)) => Ok(Some(v.into())),
        Some(("error", m)) => Err(m.into()),
        _ => Ok(None),
    }
}
#[cfg(target_os = "android")]
impl SecretStore for KeystoreStore {
    fn get(&self, a: &str) -> Result<Option<String>, String> {
        cloud_auth("load", a)
    }
    fn set(&self, a: &str, s: &str) -> Result<(), String> {
        cloud_auth("save", &format!("{a}\n{s}")).map(drop)
    }
    fn delete(&self, a: &str) -> Result<(), String> {
        cloud_auth("delete", a).map(drop)
    }
}

/// Almacén real de esta plataforma (Keychain, Administrador de credenciales, Secret Service o Keystore).
pub fn default_store() -> Box<dyn SecretStore> {
    #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
    {
        Box::new(KeyringStore)
    }
    #[cfg(target_os = "android")]
    {
        Box::new(KeystoreStore)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "android")))]
    {
        Box::new(MemoryStore::default())
    }
}

// ---------------------------------------------------------------------------------------------
// Cuentas
// ---------------------------------------------------------------------------------------------

type Fn1<A, B> = Arc<dyn Fn(A) -> B + Send + Sync>;

/// Todo lo que las pruebas necesitan sustituir (red, navegador, puertos).
pub struct Config {
    pub endpoints: Fn1<Provider, Endpoints>,
    pub client_id: Fn1<Provider, Option<String>>,
    pub open_url: Fn1<String, Result<(), String>>,
    pub ports: Vec<u16>,
    pub chunk: usize,
    pub login_timeout: Duration,
    /// Autorización del sistema (Android): si existe, es la única forma de conectar Google Drive.
    pub native: Option<Arc<dyn NativeAuth>>,
}

impl Config {
    fn native_for(&self, p: Provider) -> Option<Arc<dyn NativeAuth>> {
        self.native.clone().filter(|_| p == Provider::Gdrive)
    }
}

impl Config {
    pub fn real() -> Config {
        Config {
            endpoints: Arc::new(Endpoints::real),
            client_id: Arc::new(|p: Provider| p.client_id()),
            open_url: Arc::new(|u: String| {
                // Solo se abren las URL de autorización construidas aquí (https de los proveedores).
                if !u.starts_with("https://") {
                    return Err("URL de inicio de sesión no válida.".into());
                }
                #[cfg(target_os = "android")]
                {
                    cloud_auth("open", &u).map(drop)
                }
                #[cfg(not(target_os = "android"))]
                {
                    open::that(u).map_err(|e| format!("No se pudo abrir el navegador: {e}"))
                }
            }),
            ports: oauth::LOOPBACK_PORTS.to_vec(),
            chunk: remote::DEFAULT_CHUNK,
            login_timeout: Duration::from_secs(300),
            native: google_native::platform(),
        }
    }
}

pub struct Accounts {
    cfg: Config,
    index: PathBuf,
    store: Box<dyn SecretStore>,
    http: reqwest::Client,
    list: Mutex<Vec<AccountInfo>>,
    /// Token de acceso en memoria: cuenta → (token, vence en segundos Unix).
    cache: Mutex<HashMap<String, (String, i64)>>,
    cancel: Mutex<Option<oneshot::Sender<()>>>,
}

fn reauth() -> String {
    format!("{REAUTH}La sesión de esta cuenta caducó. Vuelve a conectarla.")
}

impl Accounts {
    pub fn new(index: PathBuf, store: Box<dyn SecretStore>, cfg: Config) -> Accounts {
        let list = std::fs::read(&index).ok().and_then(|b| serde_json::from_slice::<Vec<AccountInfo>>(&b).ok()).unwrap_or_default();
        Accounts { cfg, index, store, http: remote::new_client(), list: Mutex::new(list), cache: Mutex::new(HashMap::new()), cancel: Mutex::new(None) }
    }

    pub fn providers(&self) -> Vec<ProviderInfo> {
        Provider::ALL.iter().map(|&p| ProviderInfo { provider: p.id().into(), label: p.label().into(), configured: self.cfg.native_for(p).is_some() || (self.cfg.client_id)(p).is_some() }).collect()
    }

    pub fn accounts(&self) -> Vec<AccountInfo> {
        self.list.lock().unwrap().clone()
    }

    fn save_index(&self, list: &[AccountInfo]) -> Result<(), String> {
        if let Some(d) = self.index.parent() {
            let _ = std::fs::create_dir_all(d);
        }
        let tmp = self.index.with_extension("json.tmp");
        std::fs::write(&tmp, serde_json::to_vec_pretty(list).map_err(|e| e.to_string())?).map_err(|e| format!("No se pudo guardar la lista de cuentas: {e}"))?;
        std::fs::rename(&tmp, &self.index).map_err(|e| format!("No se pudo guardar la lista de cuentas: {e}"))
    }

    fn find(&self, id: &str) -> Result<(AccountInfo, Provider), String> {
        let a = self.list.lock().unwrap().iter().find(|a| a.id == id).cloned().ok_or("Esa cuenta ya no está conectada.")?;
        let p = Provider::parse(&a.provider).ok_or("Proveedor desconocido.")?;
        Ok((a, p))
    }

    /// Cancela el inicio de sesión en curso, si lo hay.
    pub fn cancel_connect(&self) {
        if let Some(tx) = self.cancel.lock().unwrap().take() {
            let _ = tx.send(());
        }
    }

    /// Guarda la cuenta (sin secretos) y su token de acceso en memoria.
    fn remember(&self, info: &AccountInfo, access: String, expires_at: i64) -> Result<(), String> {
        self.cache.lock().unwrap().insert(info.id.clone(), (access, expires_at));
        let mut list = self.list.lock().unwrap();
        match list.iter_mut().find(|a| a.id == info.id) {
            Some(a) => *a = info.clone(),
            None => list.push(info.clone()),
        }
        self.save_index(&list)
    }

    async fn identify(&self, p: Provider, token: &str) -> Result<AccountInfo, String> {
        let ctx = Ctx { http: self.http.clone(), p, ep: (self.cfg.endpoints)(p), token: token.into(), chunk: self.cfg.chunk };
        let (subject, name) = remote::whoami(&ctx).await.map_err(|e| match e {
            RemoteError::Unauthorized => "El proveedor rechazó la cuenta recién conectada.".to_string(),
            RemoteError::Msg(m) => m,
        })?;
        Ok(AccountInfo { id: format!("{}:{}", p.id(), subject), provider: p.id().into(), name })
    }

    /// Inicio de sesión del sistema: abre la ventana de Google y espera su resultado.
    async fn connect_native(&self, p: Provider, native: &Arc<dyn NativeAuth>) -> Result<AccountInfo, String> {
        let (tx, mut rx) = oneshot::channel();
        if let Some(old) = self.cancel.lock().unwrap().replace(tx) {
            let _ = old.send(());
        }
        native.start()?;
        let deadline = tokio::time::Instant::now() + self.cfg.login_timeout;
        let result = loop {
            match native.poll() {
                Login::Pending => {}
                Login::Token(t) => break Ok(t),
                Login::Cancelled => break Err("Se canceló el inicio de sesión.".to_string()),
                Login::Failed(m) => break Err(m),
            }
            if tokio::time::Instant::now() > deadline {
                native.cancel();
                break Err("Se agotó el tiempo para iniciar sesión.".to_string());
            }
            tokio::select! {
                _ = tokio::time::sleep(Duration::from_millis(200)) => {}
                _ = &mut rx => {
                    native.cancel();
                    break Err("Se canceló el inicio de sesión.".to_string());
                }
            }
        };
        self.cancel.lock().unwrap().take();
        let token = result?;
        let info = self.identify(p, &token).await?;
        self.remember(&info, token, oauth::now_secs() + NATIVE_TOKEN_SECS)?;
        Ok(info)
    }

    /// Token del sistema para una cuenta ya autorizada. `stale`: uno rechazado que hay que olvidar antes.
    async fn native_token(&self, native: Arc<dyn NativeAuth>, email: String, stale: Option<String>) -> Result<String, String> {
        let got = tokio::task::spawn_blocking(move || {
            if let Some(t) = stale {
                native.clear(&t);
            }
            native.token(&email)
        })
        .await
        .map_err(|e| e.to_string())?;
        match got {
            NativeToken::Token(t) => Ok(t),
            NativeToken::Reauth => Err(reauth()),
            NativeToken::Failed(m) => Err(m),
        }
    }

    /// Abre el navegador, espera la redirección local y guarda la cuenta. Devuelve la cuenta conectada.
    pub async fn connect(&self, provider: &str) -> Result<AccountInfo, String> {
        let p = Provider::parse(provider).ok_or("Proveedor desconocido.")?;
        if let Some(native) = self.cfg.native_for(p) {
            return self.connect_native(p, &native).await;
        }
        let client_id = (self.cfg.client_id)(p).ok_or_else(|| format!("{} todavía no está configurado en esta versión de la app (falta registrar la aplicación y su identificador de cliente).", p.label()))?;
        let ep = (self.cfg.endpoints)(p);
        let (listener, port) = oauth::bind_loopback(&self.cfg.ports).await?;
        let port = listener.local_addr().map(|a| a.port()).unwrap_or(port);
        let redirect = oauth::redirect_uri(p, port);
        let pkce = oauth::new_pkce()?;
        let state = oauth::new_state()?;
        let url = oauth::auth_url(p, &ep, &client_id, &redirect, &state, &pkce.challenge)?;

        let (tx, rx) = oneshot::channel();
        if let Some(old) = self.cancel.lock().unwrap().replace(tx) {
            let _ = old.send(());
        }
        (self.cfg.open_url)(url)?;
        let code = tokio::select! {
            r = oauth::wait_callback(&listener, &state, self.cfg.login_timeout) => r,
            _ = rx => Err("Se canceló el inicio de sesión.".to_string()),
        };
        self.cancel.lock().unwrap().take();
        drop(listener);
        let code = code?;

        let tokens = oauth::exchange_code(&self.http, p, &ep, &client_id, &code, &pkce.verifier, &redirect).await.map_err(token_msg)?;
        let refresh = tokens.refresh.clone().ok_or("El proveedor no entregó un permiso de acceso duradero. Inténtalo de nuevo.")?;
        let info = self.identify(p, &tokens.access).await?;
        self.store.set(&info.id, &refresh)?;
        self.remember(&info, tokens.access, tokens.expires_at)?;
        Ok(info)
    }

    pub fn disconnect(&self, id: &str) -> Result<(), String> {
        let (_, p) = self.find(id)?;
        self.store.delete(id)?;
        let cached = self.cache.lock().unwrap().remove(id);
        // Android: se olvida también el token que guarda Play Services (sin esperar la respuesta).
        if let (Some(native), Some((token, _))) = (self.cfg.native_for(p), cached) {
            std::thread::spawn(move || native.clear(&token));
        }
        let mut list = self.list.lock().unwrap();
        list.retain(|a| a.id != id);
        self.save_index(&list)
    }

    /// Contexto con un token de acceso vigente (renovándolo si hace falta o si `force`).
    async fn ctx(&self, acc: &AccountInfo, p: Provider, force: bool) -> Result<Ctx, String> {
        let ep = (self.cfg.endpoints)(p);
        let cached = self.cache.lock().unwrap().get(&acc.id).cloned();
        let token = match cached {
            Some((t, exp)) if !force && exp > oauth::now_secs() + 60 => t,
            cached if self.cfg.native_for(p).is_some() => {
                let native = self.cfg.native_for(p).expect("comprobado arriba");
                let stale = cached.filter(|_| force).map(|(t, _)| t);
                let access = self.native_token(native, acc.name.clone(), stale).await?;
                self.cache.lock().unwrap().insert(acc.id.clone(), (access.clone(), oauth::now_secs() + NATIVE_TOKEN_SECS));
                access
            }
            _ => {
                let refresh = self.store.get(&acc.id)?.ok_or_else(reauth)?;
                let client_id = (self.cfg.client_id)(p).ok_or("Esta versión de la app ya no tiene configurado ese servicio.")?;
                match oauth::refresh(&self.http, p, &ep, &client_id, &refresh).await {
                    Ok(Tokens { access, refresh: new_refresh, expires_at }) => {
                        if let Some(r) = new_refresh.filter(|r| *r != refresh) {
                            self.store.set(&acc.id, &r)?;
                        }
                        self.cache.lock().unwrap().insert(acc.id.clone(), (access.clone(), expires_at));
                        access
                    }
                    Err(TokenError::Reauth) => {
                        let _ = self.store.delete(&acc.id);
                        self.cache.lock().unwrap().remove(&acc.id);
                        return Err(reauth());
                    }
                    Err(e) => return Err(token_msg(e)),
                }
            }
        };
        Ok(Ctx { http: self.http.clone(), p, ep, token, chunk: self.cfg.chunk })
    }

    /// Ejecuta una operación; si el proveedor responde 401 renueva el token y reintenta una vez.
    pub async fn run<T, F, Fut>(&self, id: &str, f: F) -> Result<T, String>
    where
        F: Fn(Ctx) -> Fut,
        Fut: Future<Output = Result<T, RemoteError>>,
    {
        let (acc, p) = self.find(id)?;
        for attempt in 0..2 {
            let ctx = self.ctx(&acc, p, attempt == 1).await?;
            match f(ctx).await {
                Ok(v) => return Ok(v),
                Err(RemoteError::Unauthorized) if attempt == 0 => continue,
                Err(RemoteError::Unauthorized) => return Err(reauth()),
                Err(RemoteError::Msg(m)) => return Err(m),
            }
        }
        Err(reauth())
    }
}

fn token_msg(e: TokenError) -> String {
    match e {
        TokenError::Reauth => reauth(),
        TokenError::Other(m) => m,
    }
}

// ---------------------------------------------------------------------------------------------
// Comandos (lo único que ve la interfaz)
// ---------------------------------------------------------------------------------------------

pub fn init(app: &tauri::AppHandle) -> Result<Accounts, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(Accounts::new(dir.join("cuentas.json"), default_store(), Config::real()))
}

#[tauri::command]
pub fn accounts_providers(s: State<'_, Accounts>) -> Vec<ProviderInfo> {
    s.providers()
}

#[tauri::command]
pub fn accounts_list(s: State<'_, Accounts>) -> Vec<AccountInfo> {
    s.accounts()
}

#[tauri::command]
pub async fn account_connect(s: State<'_, Accounts>, provider: String) -> Result<AccountInfo, String> {
    s.connect(&provider).await
}

#[tauri::command]
pub fn account_cancel_connect(s: State<'_, Accounts>) {
    s.cancel_connect()
}

#[tauri::command]
pub fn account_disconnect(s: State<'_, Accounts>, account: String) -> Result<(), String> {
    s.disconnect(&account)
}

#[tauri::command]
pub async fn remote_list(s: State<'_, Accounts>, account: String, parent: Option<String>, projects_only: bool) -> Result<Vec<Entry>, String> {
    s.run(&account, |c| {
        let parent = parent.clone();
        async move { remote::list(&c, parent.as_deref(), projects_only).await }
    })
    .await
}

#[tauri::command]
pub async fn remote_stat(s: State<'_, Accounts>, account: String, id: String) -> Result<Option<Meta>, String> {
    s.run(&account, |c| {
        let id = id.clone();
        async move { remote::stat(&c, &id).await }
    })
    .await
}

#[tauri::command]
pub async fn remote_read(s: State<'_, Accounts>, account: String, id: String) -> Result<Response, String> {
    let bytes = s
        .run(&account, |c| {
            let id = id.clone();
            async move { remote::download(&c, &id).await }
        })
        .await?;
    Ok(Response::new(bytes))
}

/// Android no deja leer el cuerpo binario de la petición: Tauri lo manda como lista JSON de bytes.
fn body_bytes(body: &InvokeBody) -> Result<std::borrow::Cow<'_, [u8]>, String> {
    let bad = || "El cuerpo debe ser binario.".to_string();
    match body {
        InvokeBody::Raw(b) => Ok(b.as_slice().into()),
        InvokeBody::Json(serde_json::Value::Array(a)) => a.iter().map(|v| v.as_u64().and_then(|n| u8::try_from(n).ok()).ok_or_else(bad)).collect::<Result<Vec<u8>, _>>().map(Into::into),
        _ => Err(bad()),
    }
}

fn header(req: &Request<'_>, name: &str) -> Option<String> {
    req.headers().get(name)?.to_str().ok().map(String::from)
}

fn decode(s: &str) -> String {
    percent_encoding::percent_decode_str(s).decode_utf8_lossy().into_owned()
}

/// Cuerpo binario = el proyecto. Cabeceras: `x-account`, `x-name` (codificado), `x-parent` y `x-id`
/// (opcionales, codificados), `x-expect` = `absent` | `force` | `same` (con `x-rev`).
#[tauri::command]
pub async fn remote_write(s: State<'_, Accounts>, request: Request<'_>) -> Result<Outcome, String> {
    let account = header(&request, "x-account").ok_or("Falta la cuenta.")?;
    let name = decode(&header(&request, "x-name").ok_or("Falta el nombre.")?);
    let parent = header(&request, "x-parent").map(|v| decode(&v)).filter(|v| !v.is_empty());
    let id = header(&request, "x-id").map(|v| decode(&v)).filter(|v| !v.is_empty());
    let expect = match header(&request, "x-expect").as_deref() {
        Some("absent") => Expect::Absent,
        Some("force") => Expect::Force,
        Some("same") => Expect::Same(decode(&header(&request, "x-rev").ok_or("Falta x-rev.")?)),
        _ => return Err("x-expect no válido.".into()),
    };
    let bytes = body_bytes(request.body())?;
    let bytes: &[u8] = &bytes;
    s.run(&account, |c| {
        let (parent, name, id, expect) = (parent.clone(), name.clone(), id.clone(), expect.clone());
        async move { remote::upload(&c, parent.as_deref(), &name, id.as_deref(), &expect, bytes).await }
    })
    .await
}

// ---------------------------------------------------------------------------------------------
// Pruebas
// ---------------------------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testmock::{serve, Mock, Resp};
    use serde_json::json;
    use std::sync::atomic::{AtomicUsize, Ordering};

    fn tmp_index(n: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("estudio-cuentas-{}-{}", std::process::id(), n));
        let _ = std::fs::remove_dir_all(&d);
        d.join("cuentas.json")
    }

    /// Un «navegador» que visita la URL de autorización y responde como si la persona aceptara.
    fn browser(accept: bool) -> Fn1<String, Result<(), String>> {
        Arc::new(move |url: String| {
            let u = url::Url::parse(&url).unwrap();
            let q: HashMap<_, _> = u.query_pairs().into_owned().collect();
            assert_eq!(q["client_id"], "CID");
            assert_eq!(q["code_challenge_method"], "S256");
            let target = if accept { format!("{}?code=CODIGO&state={}", q["redirect_uri"], q["state"]) } else { format!("{}?error=access_denied&state={}", q["redirect_uri"], q["state"]) };
            let target = target.replace("http://localhost:", "http://127.0.0.1:"); // en la prueba «localhost» puede ser IPv6
            tokio::spawn(async move {
                let _ = reqwest::get(target).await;
            });
            Ok(())
        })
    }

    fn cfg(m: &Mock, open_url: Fn1<String, Result<(), String>>) -> Config {
        let base = m.base.clone();
        Config {
            endpoints: Arc::new(move |_| Endpoints { auth: "https://login.example/authorize".into(), token: format!("{base}/token"), api: base.clone(), content: base.clone() }),
            client_id: Arc::new(|_| Some("CID".into())),
            open_url,
            ports: vec![0],
            chunk: 320 * 1024,
            login_timeout: Duration::from_secs(10),
            native: None,
        }
    }

    fn provider_server(counter: Arc<AtomicUsize>) -> impl Fn(&crate::testmock::Req, &str) -> Resp + Send + Sync + 'static {
        move |r, _| match r.path() {
            "/token" => {
                let body = String::from_utf8_lossy(&r.body).to_string();
                assert!(!body.contains("client_secret"), "sin secretos");
                if body.contains("grant_type=authorization_code") {
                    assert!(body.contains("code=CODIGO") && body.contains("code_verifier="));
                    Resp::json(200, json!({"access_token": "A1", "refresh_token": "R1", "expires_in": 3600}))
                } else {
                    let n = counter.fetch_add(1, Ordering::SeqCst);
                    if body.contains("refresh_token=MUERTO") { Resp::json(400, json!({"error": "invalid_grant"})) } else { Resp::json(200, json!({"access_token": format!("A{}", n + 2), "expires_in": 3600})) }
                }
            }
            "/users/get_current_account" => {
                assert!(r.header("authorization").starts_with("Bearer A"));
                Resp::json(200, json!({"account_id": "dbid:9", "email": "dani@example.com"}))
            }
            "/files/list_folder" => if r.header("authorization") == "Bearer A1" { Resp::bytes(401, vec![]) } else { Resp::json(200, json!({"has_more": false, "entries": []})) },
            _ => Resp::bytes(404, vec![]),
        }
    }

    #[tokio::test]
    async fn conectar_guarda_la_cuenta_sin_exponer_tokens() {
        let m = serve(provider_server(Arc::new(AtomicUsize::new(0)))).await;
        let idx = tmp_index("conectar");
        let acc = Accounts::new(idx.clone(), Box::new(MemoryStore::default()), cfg(&m, browser(true)));
        let info = acc.connect("dropbox").await.unwrap();
        assert_eq!(info, AccountInfo { id: "dropbox:dbid:9".into(), provider: "dropbox".into(), name: "dani@example.com".into() });
        assert_eq!(acc.store.get("dropbox:dbid:9").unwrap().as_deref(), Some("R1"));
        let on_disk = std::fs::read_to_string(&idx).unwrap();
        assert!(on_disk.contains("dani@example.com") && !on_disk.contains("R1") && !on_disk.contains("A1"), "el archivo de cuentas no guarda tokens");
        // Reabrir la app: la cuenta sigue, el token de acceso en memoria no.
        let again = Accounts::new(idx, Box::new(MemoryStore::default()), cfg(&m, browser(true)));
        assert_eq!(again.accounts(), vec![info]);
        assert!(again.providers().iter().all(|p| p.configured));
    }

    #[tokio::test]
    async fn cancelar_o_rechazar_no_deja_cuenta() {
        let m = serve(provider_server(Arc::new(AtomicUsize::new(0)))).await;
        let acc = Accounts::new(tmp_index("rechazo"), Box::new(MemoryStore::default()), cfg(&m, browser(false)));
        assert_eq!(acc.connect("dropbox").await.unwrap_err(), "Se canceló el inicio de sesión.");
        assert!(acc.accounts().is_empty());
        // Cancelar desde la interfaz mientras se espera.
        let acc = Arc::new(Accounts::new(tmp_index("cancel"), Box::new(MemoryStore::default()), cfg(&m, Arc::new(|_| Ok(())))));
        let a2 = acc.clone();
        let t = tokio::spawn(async move { a2.connect("gdrive").await });
        tokio::time::sleep(Duration::from_millis(200)).await;
        acc.cancel_connect();
        assert_eq!(t.await.unwrap().unwrap_err(), "Se canceló el inicio de sesión.");
    }

    #[tokio::test]
    async fn sin_client_id_explica_que_falta_registrar_la_app() {
        let m = serve(provider_server(Arc::new(AtomicUsize::new(0)))).await;
        let mut c = cfg(&m, browser(true));
        c.client_id = Arc::new(|_| None);
        let acc = Accounts::new(tmp_index("sinid"), Box::new(MemoryStore::default()), c);
        assert!(acc.providers().iter().all(|p| !p.configured));
        let e = acc.connect("onedrive").await.unwrap_err();
        assert!(e.contains("OneDrive") && e.contains("registrar"), "{e}");
        assert!(acc.connect("icloud").await.is_err(), "iCloud no tiene API de archivos para terceros");
    }

    #[tokio::test]
    async fn un_401_renueva_el_token_y_reintenta() {
        let renewals = Arc::new(AtomicUsize::new(0));
        let m = serve(provider_server(renewals.clone())).await;
        let acc = Accounts::new(tmp_index("renovar"), Box::new(MemoryStore::default()), cfg(&m, browser(true)));
        let info = acc.connect("dropbox").await.unwrap();
        let l = acc.run(&info.id, |c| async move { remote::list(&c, None, false).await }).await.unwrap();
        assert!(l.is_empty());
        assert_eq!(renewals.load(Ordering::SeqCst), 1, "una renovación y un reintento");
        assert_eq!(m.count("POST", "/files/list_folder"), 2);
        // Con token vigente no se vuelve a renovar.
        acc.run(&info.id, |c| async move { remote::list(&c, None, false).await }).await.unwrap();
        assert_eq!(renewals.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn sesion_caducada_pide_reconectar_y_desconectar_borra_todo() {
        let m = serve(provider_server(Arc::new(AtomicUsize::new(0)))).await;
        let acc = Accounts::new(tmp_index("reauth"), Box::new(MemoryStore::default()), cfg(&m, browser(true)));
        let info = acc.connect("dropbox").await.unwrap();
        acc.store.set(&info.id, "MUERTO").unwrap();
        acc.cache.lock().unwrap().clear();
        let e = acc.run(&info.id, |c| async move { remote::list(&c, None, false).await }).await.unwrap_err();
        assert!(e.starts_with(REAUTH), "{e}");
        assert_eq!(acc.accounts().len(), 1, "la cuenta sigue listada para poder reconectarla");
        assert_eq!(acc.store.get(&info.id).unwrap(), None);
        acc.disconnect(&info.id).unwrap();
        assert!(acc.accounts().is_empty());
        assert!(acc.run(&info.id, |c| async move { remote::list(&c, None, false).await }).await.is_err());
    }

    // ---- Android: autorización del sistema ----

    #[derive(Default)]
    struct FakeNative {
        log: Mutex<Vec<String>>,
        login: Mutex<Vec<Login>>,
        revoked: std::sync::atomic::AtomicBool,
    }
    impl NativeAuth for FakeNative {
        fn start(&self) -> Result<(), String> {
            self.log.lock().unwrap().push("start".into());
            Ok(())
        }
        fn poll(&self) -> Login {
            self.login.lock().unwrap().pop().unwrap_or(Login::Pending)
        }
        fn cancel(&self) {
            self.log.lock().unwrap().push("cancel".into());
        }
        fn token(&self, email: &str) -> NativeToken {
            self.log.lock().unwrap().push(format!("token {email}"));
            if self.revoked.load(Ordering::SeqCst) { NativeToken::Reauth } else { NativeToken::Token("N2".into()) }
        }
        fn clear(&self, token: &str) {
            self.log.lock().unwrap().push(format!("clear {token}"));
        }
    }

    fn drive_server() -> impl Fn(&crate::testmock::Req, &str) -> Resp + Send + Sync + 'static {
        |r, _| match r.path() {
            "/drive/v3/about" => Resp::json(200, json!({"user": {"emailAddress": "dani@example.com", "permissionId": "77"}})),
            // El primer token ya no vale para listar.
            "/drive/v3/files" => if r.header("authorization") == "Bearer N1" { Resp::bytes(401, vec![]) } else { Resp::json(200, json!({"files": []})) },
            _ => Resp::bytes(404, vec![]),
        }
    }

    fn native_accounts(m: &Mock, fake: Arc<FakeNative>, n: &str) -> Accounts {
        let mut c = cfg(m, Arc::new(|_| panic!("en Android no se abre el navegador")));
        c.native = Some(fake);
        Accounts::new(tmp_index(n), Box::new(MemoryStore::default()), c)
    }

    #[tokio::test]
    async fn en_android_drive_usa_el_sistema_sin_guardar_permisos() {
        let m = serve(drive_server()).await;
        let fake = Arc::new(FakeNative::default());
        fake.login.lock().unwrap().push(Login::Token("N1".into()));
        let acc = native_accounts(&m, fake.clone(), "android");
        let configured: Vec<String> = acc.providers().into_iter().filter(|p| p.configured).map(|p| p.provider).collect();
        assert_eq!(configured, ["gdrive", "onedrive", "dropbox"]);
        let info = acc.connect("gdrive").await.unwrap();
        assert_eq!(info.name, "dani@example.com");
        assert_eq!(acc.store.get(&info.id).unwrap(), None, "no se guarda ningún permiso");
        assert!(!std::fs::read_to_string(&acc.index).unwrap().contains("N1"));
        // Un 401 olvida el token rechazado y pide otro para esa cuenta.
        acc.run(&info.id, |c| async move { remote::list(&c, None, false).await }).await.unwrap();
        assert_eq!(*fake.log.lock().unwrap(), ["start", "clear N1", "token dani@example.com"]);
        acc.disconnect(&info.id).unwrap();
        assert!(acc.accounts().is_empty());
        assert!(!std::fs::read_to_string(&acc.index).unwrap().contains("dani@"));
        for _ in 0..50 {
            if fake.log.lock().unwrap().contains(&"clear N2".to_string()) {
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        assert!(fake.log.lock().unwrap().contains(&"clear N2".to_string()), "al quitar la cuenta se olvida su token");
    }

    #[tokio::test]
    async fn en_android_dropbox_va_por_el_navegador_y_guarda_su_permiso() {
        let m = serve(provider_server(Arc::new(AtomicUsize::new(0)))).await;
        let fake = Arc::new(FakeNative::default());
        let mut c = cfg(&m, browser(true));
        c.native = Some(fake.clone());
        let acc = Accounts::new(tmp_index("android-dropbox"), Box::new(MemoryStore::default()), c);
        let info = acc.connect("dropbox").await.unwrap();
        assert!(acc.store.get(&info.id).unwrap().is_some(), "el permiso duradero queda en el almacén");
        acc.disconnect(&info.id).unwrap();
        assert_eq!(acc.store.get(&info.id).unwrap(), None);
        assert!(fake.log.lock().unwrap().is_empty(), "no pasa por Google");
    }

    #[tokio::test]
    async fn en_android_permiso_retirado_pide_reconectar_y_se_puede_cancelar() {
        let m = serve(drive_server()).await;
        let fake = Arc::new(FakeNative::default());
        fake.login.lock().unwrap().push(Login::Token("N1".into()));
        let acc = Arc::new(native_accounts(&m, fake.clone(), "android-reauth"));
        let info = acc.connect("gdrive").await.unwrap();
        fake.revoked.store(true, Ordering::SeqCst);
        acc.cache.lock().unwrap().clear();
        let e = acc.run(&info.id, |c| async move { remote::list(&c, None, false).await }).await.unwrap_err();
        assert!(e.starts_with(REAUTH), "{e}");
        let a2 = acc.clone();
        let t = tokio::spawn(async move { a2.connect("gdrive").await });
        tokio::time::sleep(Duration::from_millis(100)).await;
        acc.cancel_connect();
        assert_eq!(t.await.unwrap().unwrap_err(), "Se canceló el inicio de sesión.");
        assert!(fake.log.lock().unwrap().contains(&"cancel".to_string()));
    }

    #[test]
    fn el_cuerpo_puede_llegar_como_lista_json() {
        assert_eq!(&*body_bytes(&InvokeBody::Raw(vec![1, 255])).unwrap(), [1, 255]);
        assert_eq!(&*body_bytes(&InvokeBody::Json(json!([0, 255]))).unwrap(), [0, 255]);
        assert!(body_bytes(&InvokeBody::Json(json!([256]))).is_err());
        assert!(body_bytes(&InvokeBody::Json(json!({"a": 1}))).is_err());
    }
}
