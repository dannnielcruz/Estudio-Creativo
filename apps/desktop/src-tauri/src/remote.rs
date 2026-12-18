//! Operaciones sobre los archivos de la nube de una cuenta conectada: listar, consultar, bajar y
//! subir (por partes). Una función por proveedor detrás de la misma interfaz; el resto de la app
//! no sabe qué API hay debajo.
//!
//! La «revisión» (`rev`) es la marca opaca de cada proveedor que cambia cuando el archivo cambia
//! (Drive: `version`; OneDrive: `eTag`; Dropbox: `rev`). Se usa igual que la firma del archivo local:
//! al guardar se exige que siga igual a la que se vio al abrir (`Expect::Same`).

use std::time::Duration;

use percent_encoding::{utf8_percent_encode, AsciiSet, NON_ALPHANUMERIC};
use reqwest::{header, Method, RequestBuilder, Response, StatusCode};
use serde::Serialize;
use serde_json::{json, Value};

use crate::oauth::{net_msg, Endpoints, Provider};

pub const MAX_DOWNLOAD: u64 = 1 << 30; // 1 GiB, el mismo tope de medios del formato .estudio
const MAX_PAGES: usize = 40;

#[derive(Debug, PartialEq, Eq)]
pub enum RemoteError {
    /// 401: el token de acceso no sirvió (la capa de cuentas lo renueva y reintenta una vez).
    Unauthorized,
    Msg(String),
}
impl From<String> for RemoteError {
    fn from(s: String) -> Self {
        RemoteError::Msg(s)
    }
}
type R<T> = Result<T, RemoteError>;
fn msg<T>(s: impl Into<String>) -> R<T> {
    Err(RemoteError::Msg(s.into()))
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Entry {
    pub id: String,
    pub name: String,
    pub is_dir: bool,
    pub size: Option<u64>,
    /// Fecha de modificación ISO 8601 tal como la da el proveedor.
    pub modified: Option<String>,
    pub rev: Option<String>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Meta {
    pub id: String,
    pub name: String,
    pub size: u64,
    pub rev: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Expect {
    /// El archivo no debe existir en esa carpeta.
    Absent,
    /// Debe seguir en esta revisión.
    Same(String),
    Force,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "status", rename_all = "lowercase")]
pub enum Outcome {
    Ok { id: String, rev: String },
    Conflict { current: Option<String> },
}

#[derive(Clone)]
pub struct Ctx {
    pub http: reqwest::Client,
    pub p: Provider,
    pub ep: Endpoints,
    pub token: String,
    /// Tamaño de cada parte al subir (múltiplo de 320 KiB, que exigen Drive y OneDrive).
    pub chunk: usize,
}

pub const DEFAULT_CHUNK: usize = 320 * 1024 * 16; // 5 MiB

pub fn new_client() -> reqwest::Client {
    reqwest::Client::builder()
        .user_agent("EstudioCreativo/1")
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(300))
        .build()
        .expect("cliente HTTP")
}

// ---------------------------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------------------------

const PATH_SET: &AsciiSet = &NON_ALPHANUMERIC.remove(b'-').remove(b'_').remove(b'.').remove(b'~');
fn pct(s: &str) -> String {
    utf8_percent_encode(s, PATH_SET).to_string()
}

/// Los identificadores llegan de la interfaz: solo caracteres que usan las APIs, nunca rutas.
pub fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 512 && !id.contains("..") && id.chars().all(|c| c.is_ascii_alphanumeric() || "-_!.=:$~".contains(c))
}
/// Rutas de Dropbox (carpetas): `""` es la raíz; empiezan con `/` y no suben de nivel.
pub fn valid_dropbox_folder(p: &str) -> bool {
    p.is_empty() || (p.starts_with('/') && p.len() <= 1024 && !p.split('/').any(|s| s == ".." || s == ".") && !p.contains('\0'))
}
pub fn valid_project_name(n: &str) -> bool {
    let n = n.trim();
    n.len() > 7 && n.len() <= 200 && n.to_lowercase().ends_with(".estudio") && !n.starts_with('.') && !n.chars().any(|c| "\\/:*?\"<>|\0".contains(c) || c.is_control())
}

/// JSON seguro para una cabecera HTTP (Dropbox exige ASCII): todo lo no ASCII va como `\uXXXX`.
pub fn ascii_json(v: &Value) -> String {
    let s = v.to_string();
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        if c.is_ascii() && c != '\x7f' {
            out.push(c);
        } else {
            let mut b = [0u16; 2];
            for u in c.encode_utf16(&mut b) {
                out.push_str(&format!("\\u{u:04x}"));
            }
        }
    }
    out
}

async fn send(rb: RequestBuilder) -> R<Response> {
    let r = rb.send().await.map_err(|e| RemoteError::Msg(net_msg(&e)))?;
    Ok(r)
}

/// Convierte códigos de error comunes en mensajes claros. `Ok` = respuesta 2xx.
async fn ok(r: Response) -> R<Response> {
    let s = r.status();
    if s.is_success() {
        return Ok(r);
    }
    match s {
        StatusCode::UNAUTHORIZED => Err(RemoteError::Unauthorized),
        StatusCode::FORBIDDEN => msg("La cuenta no permite esta acción (permisos o cuota)."),
        StatusCode::NOT_FOUND => msg("El archivo o la carpeta ya no existe en la nube."),
        StatusCode::TOO_MANY_REQUESTS => msg("El servicio pide esperar un momento (demasiadas solicitudes). Inténtalo de nuevo en unos segundos."),
        StatusCode::INSUFFICIENT_STORAGE => msg("No hay espacio en la nube."),
        s if s.is_server_error() => msg("El servicio de la nube tiene problemas ahora mismo. Inténtalo más tarde."),
        s => msg(format!("La nube rechazó la solicitud ({s}).")),
    }
}

async fn json_of(r: Response) -> R<Value> {
    r.json::<Value>().await.map_err(|_| RemoteError::Msg("Respuesta inesperada de la nube.".into()))
}

fn s(v: &Value, k: &str) -> Option<String> {
    v.get(k).and_then(Value::as_str).map(str::to_string)
}

impl Ctx {
    fn req(&self, m: Method, url: String) -> RequestBuilder {
        self.http.request(m, url).bearer_auth(&self.token)
    }
}

// ---------------------------------------------------------------------------------------------
// Cuenta
// ---------------------------------------------------------------------------------------------

/// (identificador estable de la cuenta, nombre para mostrar)
pub async fn whoami(c: &Ctx) -> R<(String, String)> {
    match c.p {
        Provider::Gdrive => {
            let v = json_of(ok(send(c.req(Method::GET, format!("{}/drive/v3/about?fields=user(emailAddress,displayName,permissionId)", c.ep.api))).await?).await?).await?;
            let u = v.get("user").cloned().unwrap_or(Value::Null);
            let name = s(&u, "emailAddress").or_else(|| s(&u, "displayName")).unwrap_or_else(|| "Google Drive".into());
            Ok((s(&u, "permissionId").unwrap_or_else(|| name.clone()), name))
        }
        Provider::Onedrive => {
            let v = json_of(ok(send(c.req(Method::GET, format!("{}/me/drive?$select=id,owner", c.ep.api))).await?).await?).await?;
            let user = v.pointer("/owner/user").cloned().unwrap_or(Value::Null);
            let name = s(&user, "email").or_else(|| s(&user, "displayName")).unwrap_or_else(|| "OneDrive".into());
            Ok((s(&v, "id").unwrap_or_else(|| name.clone()), name))
        }
        Provider::Dropbox => {
            let v = json_of(ok(send(c.req(Method::POST, format!("{}/users/get_current_account", c.ep.api))).await?).await?).await?;
            let name = s(&v, "email").unwrap_or_else(|| "Dropbox".into());
            Ok((s(&v, "account_id").unwrap_or_else(|| name.clone()), name))
        }
    }
}

// ---------------------------------------------------------------------------------------------
// Listar
// ---------------------------------------------------------------------------------------------

/// Carpetas y archivos de `parent` (`None` = raíz). `projects_only`: solo carpetas y `.estudio`.
pub async fn list(c: &Ctx, parent: Option<&str>, projects_only: bool) -> R<Vec<Entry>> {
    let mut out = match c.p {
        Provider::Gdrive => g_list(c, parent).await?,
        Provider::Onedrive => o_list(c, parent).await?,
        Provider::Dropbox => d_list(c, parent).await?,
    };
    out.retain(|e| e.is_dir || !projects_only || e.name.to_lowercase().ends_with(".estudio"));
    out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(out)
}

async fn g_list(c: &Ctx, parent: Option<&str>) -> R<Vec<Entry>> {
    let parent = parent.unwrap_or("root");
    if !valid_id(parent) {
        return msg("Carpeta no válida.");
    }
    let mut out = vec![];
    let mut token: Option<String> = None;
    for _ in 0..MAX_PAGES {
        let mut u = url::Url::parse(&format!("{}/drive/v3/files", c.ep.api)).map_err(|e| e.to_string())?;
        {
            let mut q = u.query_pairs_mut();
            q.append_pair("q", &format!("'{parent}' in parents and trashed = false"))
                .append_pair("fields", "nextPageToken,files(id,name,mimeType,size,modifiedTime,version)")
                .append_pair("pageSize", "200")
                .append_pair("supportsAllDrives", "true")
                .append_pair("includeItemsFromAllDrives", "true");
            if let Some(t) = &token {
                q.append_pair("pageToken", t);
            }
        }
        let v = json_of(ok(send(c.req(Method::GET, u.to_string())).await?).await?).await?;
        for f in v.get("files").and_then(Value::as_array).into_iter().flatten() {
            let mime = s(f, "mimeType").unwrap_or_default();
            let is_dir = mime == "application/vnd.google-apps.folder";
            // Documentos nativos de Google (Docs, Hojas…) no se pueden bajar tal cual.
            if !is_dir && mime.starts_with("application/vnd.google-apps.") {
                continue;
            }
            out.push(Entry {
                id: s(f, "id").unwrap_or_default(),
                name: s(f, "name").unwrap_or_default(),
                is_dir,
                size: s(f, "size").and_then(|x| x.parse().ok()),
                modified: s(f, "modifiedTime"),
                rev: s(f, "version"),
            });
        }
        token = s(&v, "nextPageToken");
        if token.is_none() {
            break;
        }
    }
    Ok(out)
}

fn o_item(v: &Value) -> Entry {
    Entry {
        id: s(v, "id").unwrap_or_default(),
        name: s(v, "name").unwrap_or_default(),
        is_dir: v.get("folder").is_some(),
        size: v.get("size").and_then(Value::as_u64),
        modified: s(v, "lastModifiedDateTime"),
        rev: s(v, "eTag"),
    }
}

async fn o_list(c: &Ctx, parent: Option<&str>) -> R<Vec<Entry>> {
    let base = match parent {
        None => format!("{}/me/drive/root/children", c.ep.api),
        Some(p) if valid_id(p) => format!("{}/me/drive/items/{}/children", c.ep.api, pct(p)),
        _ => return msg("Carpeta no válida."),
    };
    let mut next = Some(format!("{base}?$select=id,name,size,folder,lastModifiedDateTime,eTag&$top=200"));
    let mut out = vec![];
    for _ in 0..MAX_PAGES {
        let Some(u) = next.take() else { break };
        let v = json_of(ok(send(c.req(Method::GET, u)).await?).await?).await?;
        out.extend(v.get("value").and_then(Value::as_array).into_iter().flatten().map(o_item));
        next = s(&v, "@odata.nextLink");
    }
    Ok(out)
}

fn d_entry(v: &Value) -> Option<Entry> {
    let tag = s(v, ".tag")?;
    let is_dir = match tag.as_str() {
        "folder" => true,
        "file" => false,
        _ => return None,
    };
    Some(Entry {
        // Las carpetas se identifican por su ruta (hace falta para guardar dentro); los archivos por su id.
        id: if is_dir { s(v, "path_display")? } else { s(v, "id")? },
        name: s(v, "name")?,
        is_dir,
        size: v.get("size").and_then(Value::as_u64),
        modified: s(v, "server_modified"),
        rev: s(v, "rev"),
    })
}

async fn d_list(c: &Ctx, parent: Option<&str>) -> R<Vec<Entry>> {
    let path = parent.unwrap_or("");
    if !valid_dropbox_folder(path) {
        return msg("Carpeta no válida.");
    }
    let mut v = json_of(ok(send(c.req(Method::POST, format!("{}/files/list_folder", c.ep.api)).json(&json!({"path": path, "limit": 500, "recursive": false}))).await?).await?).await?;
    let mut out = vec![];
    for _ in 0..MAX_PAGES {
        out.extend(v.get("entries").and_then(Value::as_array).into_iter().flatten().filter_map(d_entry));
        if v.get("has_more").and_then(Value::as_bool) != Some(true) {
            break;
        }
        let cursor = s(&v, "cursor").unwrap_or_default();
        v = json_of(ok(send(c.req(Method::POST, format!("{}/files/list_folder/continue", c.ep.api)).json(&json!({"cursor": cursor}))).await?).await?).await?;
    }
    Ok(out)
}

// ---------------------------------------------------------------------------------------------
// Consultar y bajar
// ---------------------------------------------------------------------------------------------

/// `None` si el archivo ya no existe (o está en la papelera).
pub async fn stat(c: &Ctx, id: &str) -> R<Option<Meta>> {
    if !valid_id(id) {
        return msg("Archivo no válido.");
    }
    match c.p {
        Provider::Gdrive => {
            let r = send(c.req(Method::GET, format!("{}/drive/v3/files/{}?fields=id,name,size,version,trashed&supportsAllDrives=true", c.ep.api, pct(id)))).await?;
            if r.status() == StatusCode::NOT_FOUND {
                return Ok(None);
            }
            let v = json_of(ok(r).await?).await?;
            if v.get("trashed").and_then(Value::as_bool) == Some(true) {
                return Ok(None);
            }
            Ok(Some(Meta { id: id.into(), name: s(&v, "name").unwrap_or_default(), size: s(&v, "size").and_then(|x| x.parse().ok()).unwrap_or(0), rev: s(&v, "version").unwrap_or_default() }))
        }
        Provider::Onedrive => {
            let r = send(c.req(Method::GET, format!("{}/me/drive/items/{}?$select=id,name,size,eTag,deleted", c.ep.api, pct(id)))).await?;
            if r.status() == StatusCode::NOT_FOUND {
                return Ok(None);
            }
            let v = json_of(ok(r).await?).await?;
            if v.get("deleted").is_some() {
                return Ok(None);
            }
            Ok(Some(Meta { id: id.into(), name: s(&v, "name").unwrap_or_default(), size: v.get("size").and_then(Value::as_u64).unwrap_or(0), rev: s(&v, "eTag").unwrap_or_default() }))
        }
        Provider::Dropbox => {
            let r = send(c.req(Method::POST, format!("{}/files/get_metadata", c.ep.api)).json(&json!({"path": id}))).await?;
            if r.status() == StatusCode::CONFLICT {
                return Ok(None); // not_found
            }
            let v = json_of(ok(r).await?).await?;
            if s(&v, ".tag").as_deref() != Some("file") {
                return Ok(None);
            }
            Ok(Some(Meta { id: id.into(), name: s(&v, "name").unwrap_or_default(), size: v.get("size").and_then(Value::as_u64).unwrap_or(0), rev: s(&v, "rev").unwrap_or_default() }))
        }
    }
}

pub async fn download(c: &Ctx, id: &str) -> R<Vec<u8>> {
    if !valid_id(id) {
        return msg("Archivo no válido.");
    }
    let rb = match c.p {
        Provider::Gdrive => c.req(Method::GET, format!("{}/drive/v3/files/{}?alt=media&supportsAllDrives=true", c.ep.api, pct(id))),
        Provider::Onedrive => c.req(Method::GET, format!("{}/me/drive/items/{}/content", c.ep.api, pct(id))),
        Provider::Dropbox => c.req(Method::POST, format!("{}/files/download", c.ep.content)).header("Dropbox-API-Arg", ascii_json(&json!({"path": id}))),
    };
    let r = ok(send(rb).await?).await?;
    if r.content_length().is_some_and(|n| n > MAX_DOWNLOAD) {
        return msg("El archivo supera el límite de 1 GB.");
    }
    let mut r = r;
    let mut out = Vec::new();
    while let Some(chunk) = r.chunk().await.map_err(|e| RemoteError::Msg(net_msg(&e)))? {
        if out.len() as u64 + chunk.len() as u64 > MAX_DOWNLOAD {
            return msg("El archivo supera el límite de 1 GB.");
        }
        out.extend_from_slice(&chunk);
    }
    Ok(out)
}

// ---------------------------------------------------------------------------------------------
// Subir
// ---------------------------------------------------------------------------------------------

/// Crea (`id = None`, dentro de `parent`) o reemplaza (`id = Some`) un archivo `.estudio`.
pub async fn upload(c: &Ctx, parent: Option<&str>, name: &str, id: Option<&str>, expect: &Expect, bytes: &[u8]) -> R<Outcome> {
    if !valid_project_name(name) {
        return msg("Nombre de archivo no válido: debe terminar en .estudio y no llevar / \\ : * ? \" < > |.");
    }
    if bytes.is_empty() {
        return msg("El proyecto está vacío.");
    }
    if let Some(i) = id {
        if !valid_id(i) {
            return msg("Archivo no válido.");
        }
    }
    match c.p {
        Provider::Gdrive => g_upload(c, parent, name, id, expect, bytes).await,
        Provider::Onedrive => o_upload(c, parent, name, id, expect, bytes).await,
        Provider::Dropbox => d_upload(c, parent, name, id, expect, bytes).await,
    }
}

fn range(start: usize, len: usize, total: usize) -> String {
    format!("bytes {}-{}/{}", start, start + len - 1, total)
}

async fn g_find(c: &Ctx, parent: &str, name: &str) -> R<Option<Entry>> {
    Ok(g_list(c, Some(parent)).await?.into_iter().find(|e| !e.is_dir && e.name == name))
}

async fn g_upload(c: &Ctx, parent: Option<&str>, name: &str, id: Option<&str>, expect: &Expect, bytes: &[u8]) -> R<Outcome> {
    let parent = parent.unwrap_or("root");
    if !valid_id(parent) {
        return msg("Carpeta no válida.");
    }
    // Comprobación previa (Drive no ofrece «solo si no cambió»; la ventana entre esta y la subida es corta).
    let mut target = id.map(str::to_string);
    match (expect, id) {
        (Expect::Absent, _) => {
            if let Some(e) = g_find(c, parent, name).await? {
                return Ok(Outcome::Conflict { current: e.rev });
            }
        }
        (Expect::Same(rev), Some(i)) => match stat(c, i).await? {
            None => return Ok(Outcome::Conflict { current: None }),
            Some(m) if &m.rev != rev => return Ok(Outcome::Conflict { current: Some(m.rev) }),
            _ => {}
        },
        (Expect::Same(_), None) => return msg("Falta el archivo que se quiere actualizar."),
        (Expect::Force, None) => {
            // «Reemplazar» por nombre: si ya existe uno igual en la carpeta, se actualiza ese.
            target = g_find(c, parent, name).await?.map(|e| e.id);
        }
        (Expect::Force, Some(_)) => {}
    }
    let (method, url, body) = match &target {
        Some(t) => (Method::PATCH, format!("{}/upload/drive/v3/files/{}?uploadType=resumable&supportsAllDrives=true&fields=id,version", c.ep.content, pct(t)), json!({})),
        None => (Method::POST, format!("{}/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,version", c.ep.content), json!({"name": name, "parents": [parent]})),
    };
    let init = send(c.req(method, url).header("X-Upload-Content-Type", "application/octet-stream").header("X-Upload-Content-Length", bytes.len().to_string()).json(&body)).await?;
    if target.is_some() && matches!(init.status(), StatusCode::FORBIDDEN | StatusCode::NOT_FOUND) {
        // Con el permiso mínimo `drive.file`, Google solo deja modificar los archivos que creó esta app.
        return msg("Google Drive solo permite que la app modifique los archivos que ella misma creó. Usa «Guardar en la nube» para guardar una copia en esa carpeta.");
    }
    let init = ok(init).await?;
    let loc = init.headers().get(header::LOCATION).and_then(|h| h.to_str().ok()).map(str::to_string).ok_or_else(|| RemoteError::Msg("Drive no abrió la subida.".into()))?;
    let v = put_chunks(c, &loc, bytes, false).await?;
    Ok(Outcome::Ok { id: s(&v, "id").unwrap_or_default(), rev: s(&v, "version").unwrap_or_default() })
}

/// Sube `bytes` por partes con `Content-Range` (Drive y OneDrive). Devuelve el JSON de la respuesta final.
async fn put_chunks(c: &Ctx, url: &str, bytes: &[u8], anonymous: bool) -> R<Value> {
    let total = bytes.len();
    let step = c.chunk.max(320 * 1024);
    let mut start = 0;
    while start < total {
        let end = (start + step).min(total);
        let mut rb = c.http.put(url).header(header::CONTENT_RANGE, range(start, end - start, total)).body(bytes[start..end].to_vec());
        if !anonymous {
            rb = rb.bearer_auth(&c.token);
        }
        let r = send(rb).await?;
        let st = r.status();
        if end < total {
            // 308 (Drive) o 202 (OneDrive): sigue.
            if st.as_u16() == 308 || st == StatusCode::ACCEPTED || st.is_success() {
                start = end;
                continue;
            }
            ok(r).await?;
            return msg("La subida se interrumpió.");
        }
        return json_of(ok(r).await?).await;
    }
    msg("La subida se interrumpió.")
}

async fn o_upload(c: &Ctx, parent: Option<&str>, name: &str, id: Option<&str>, expect: &Expect, bytes: &[u8]) -> R<Outcome> {
    let (url, behavior) = match id {
        Some(i) => (format!("{}/me/drive/items/{}/createUploadSession", c.ep.api, pct(i)), "replace"),
        None => {
            let base = match parent {
                None => format!("{}/me/drive/root:", c.ep.api),
                Some(p) if valid_id(p) => format!("{}/me/drive/items/{}:", c.ep.api, pct(p)),
                _ => return msg("Carpeta no válida."),
            };
            (format!("{base}/{}:/createUploadSession", pct(name)), if *expect == Expect::Force { "replace" } else { "fail" })
        }
    };
    let mut rb = c.req(Method::POST, url).json(&json!({"item": {"@microsoft.graph.conflictBehavior": behavior, "name": name}}));
    if let (Expect::Same(rev), Some(_)) = (expect, id) {
        rb = rb.header(header::IF_MATCH, rev);
    }
    let r = send(rb).await?;
    if matches!(r.status(), StatusCode::CONFLICT | StatusCode::PRECONDITION_FAILED) {
        let current = match id {
            Some(i) => stat(c, i).await?.map(|m| m.rev),
            None => o_list(c, parent).await?.into_iter().find(|e| !e.is_dir && e.name == name).and_then(|e| e.rev),
        };
        return Ok(Outcome::Conflict { current });
    }
    if r.status() == StatusCode::NOT_FOUND && id.is_some() {
        return Ok(Outcome::Conflict { current: None });
    }
    let sess = json_of(ok(r).await?).await?;
    let up = s(&sess, "uploadUrl").ok_or_else(|| RemoteError::Msg("OneDrive no abrió la subida.".into()))?;
    let v = put_chunks(c, &up, bytes, true).await?;
    Ok(Outcome::Ok { id: s(&v, "id").unwrap_or_default(), rev: s(&v, "eTag").unwrap_or_default() })
}

async fn d_upload(c: &Ctx, parent: Option<&str>, name: &str, id: Option<&str>, expect: &Expect, bytes: &[u8]) -> R<Outcome> {
    let folder = parent.unwrap_or("");
    if !valid_dropbox_folder(folder) {
        return msg("Carpeta no válida.");
    }
    let path = match id {
        Some(i) => i.to_string(),
        None => format!("{folder}/{name}"),
    };
    let mode = match expect {
        Expect::Absent => json!("add"),
        Expect::Same(rev) => json!({".tag": "update", "update": rev}),
        Expect::Force => json!("overwrite"),
    };
    let commit = json!({"path": path, "mode": mode, "autorename": false, "mute": true});
    let arg = |v: &Value| ascii_json(v);
    let step = c.chunk.max(320 * 1024);
    let res: R<Response> = if bytes.len() <= step {
        let rb = c.req(Method::POST, format!("{}/files/upload", c.ep.content)).header("Dropbox-API-Arg", arg(&commit)).header(header::CONTENT_TYPE, "application/octet-stream").body(bytes.to_vec());
        send(rb).await
    } else {
        let first = send(c.req(Method::POST, format!("{}/files/upload_session/start", c.ep.content)).header("Dropbox-API-Arg", arg(&json!({"close": false}))).header(header::CONTENT_TYPE, "application/octet-stream").body(bytes[..step].to_vec())).await?;
        let sid = s(&json_of(ok(first).await?).await?, "session_id").ok_or_else(|| RemoteError::Msg("Dropbox no abrió la subida.".into()))?;
        let mut off = step;
        while bytes.len() - off > step {
            let a = arg(&json!({"cursor": {"session_id": sid, "offset": off}, "close": false}));
            ok(send(c.req(Method::POST, format!("{}/files/upload_session/append_v2", c.ep.content)).header("Dropbox-API-Arg", a).header(header::CONTENT_TYPE, "application/octet-stream").body(bytes[off..off + step].to_vec())).await?).await?;
            off += step;
        }
        let a = arg(&json!({"cursor": {"session_id": sid, "offset": off}, "commit": commit}));
        send(c.req(Method::POST, format!("{}/files/upload_session/finish", c.ep.content)).header("Dropbox-API-Arg", a).header(header::CONTENT_TYPE, "application/octet-stream").body(bytes[off..].to_vec())).await
    };
    let r = res?;
    if r.status() == StatusCode::CONFLICT {
        let text = r.text().await.unwrap_or_default();
        if text.contains("path/conflict") || text.contains("path/not_found") || text.contains("conflict") {
            let current = match stat(c, &path).await {
                Ok(Some(m)) => Some(m.rev),
                _ => None,
            };
            return Ok(Outcome::Conflict { current });
        }
        return msg("Dropbox rechazó guardar el archivo.");
    }
    let v = json_of(ok(r).await?).await?;
    Ok(Outcome::Ok { id: s(&v, "id").unwrap_or_default(), rev: s(&v, "rev").unwrap_or_default() })
}

// ---------------------------------------------------------------------------------------------
// Pruebas con proveedores simulados
// ---------------------------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testmock::{serve, Mock, Resp};
    use std::sync::{Arc, Mutex};

    fn ctx(p: Provider, m: &Mock, chunk: usize) -> Ctx {
        Ctx { http: new_client(), p, ep: Endpoints { auth: String::new(), token: String::new(), api: m.base.clone(), content: m.base.clone() }, token: "TOKEN".into(), chunk }
    }
    fn data(n: usize) -> Vec<u8> {
        (0..n).map(|i| (i % 251) as u8).collect()
    }

    #[test]
    fn validaciones() {
        assert!(valid_id("1AbC-_x") && valid_id("id:abc123") && valid_id("01ABC!123"));
        assert!(!valid_id("") && !valid_id("../x") && !valid_id("a/b") && !valid_id("a b") && !valid_id("a?b"));
        assert!(valid_dropbox_folder("") && valid_dropbox_folder("/Proyectos/Año"));
        assert!(!valid_dropbox_folder("Proyectos") && !valid_dropbox_folder("/a/../b"));
        assert!(valid_project_name("Cartel.estudio") && valid_project_name("Año 2026.ESTUDIO"));
        assert!(!valid_project_name("Cartel.png") && !valid_project_name(".estudio") && !valid_project_name("a/b.estudio") && !valid_project_name(".oculto.estudio") && !valid_project_name(".x.estudio"));
        assert_eq!(ascii_json(&json!({"p": "/Ñandú/😀"})), r#"{"p":"/\u00d1and\u00fa/\ud83d\ude00"}"#);
    }

    // ---- Google Drive ----
    #[tokio::test]
    async fn drive_lista_filtra_y_pagina() {
        let m = serve(|r, _| {
            assert_eq!(r.header("authorization"), "Bearer TOKEN");
            assert!(r.query("q").unwrap().contains("'root' in parents and trashed = false"));
            if r.query("pageToken").is_none() {
                Resp::json(200, json!({"nextPageToken": "P2", "files": [
                    {"id": "f1", "name": "Fotos", "mimeType": "application/vnd.google-apps.folder"},
                    {"id": "d1", "name": "Doc", "mimeType": "application/vnd.google-apps.document"},
                    {"id": "a", "name": "Cartel.estudio", "mimeType": "application/octet-stream", "size": "120", "version": "7", "modifiedTime": "2026-12-01T10:00:00Z"}]}))
            } else {
                Resp::json(200, json!({"files": [{"id": "b", "name": "foto.png", "mimeType": "image/png", "size": "5", "version": "2"}]}))
            }
        })
        .await;
        let c = ctx(Provider::Gdrive, &m, 1 << 20);
        let all = list(&c, None, false).await.unwrap();
        assert_eq!(all.iter().map(|e| e.name.as_str()).collect::<Vec<_>>(), ["Fotos", "Cartel.estudio", "foto.png"]);
        assert_eq!(all[1].size, Some(120));
        assert_eq!(all[1].rev.as_deref(), Some("7"));
        let proj = list(&c, None, true).await.unwrap();
        assert_eq!(proj.iter().map(|e| e.name.as_str()).collect::<Vec<_>>(), ["Fotos", "Cartel.estudio"]);
    }

    #[tokio::test]
    async fn drive_sube_por_partes_y_detecta_conflictos() {
        let received = Arc::new(Mutex::new(Vec::<u8>::new()));
        let rc = received.clone();
        let m = serve(move |r, base| match (r.method.as_str(), r.path()) {
            ("GET", "/drive/v3/files") => Resp::json(200, json!({"files": [{"id": "x1", "name": "Existe.estudio", "mimeType": "a/b", "version": "9"}]})),
            ("GET", "/drive/v3/files/x1") => Resp::json(200, json!({"id": "x1", "name": "Existe.estudio", "size": "3", "version": "9"})),
            ("POST", "/upload/drive/v3/files") => {
                assert_eq!(r.json(), json!({"name": "Nuevo.estudio", "parents": ["carpeta1"]}));
                Resp::bytes(200, vec![]).with("Location", &format!("{base}/session/1"))
            }
            ("PATCH", "/upload/drive/v3/files/x1") => Resp::bytes(200, vec![]).with("Location", &format!("{base}/session/2")),
            ("PUT", p) if p.starts_with("/session/") => {
                assert_eq!(r.header("authorization"), "Bearer TOKEN");
                rc.lock().unwrap().extend_from_slice(&r.body);
                let cr = r.header("content-range").to_string();
                let (rng, total) = cr.trim_start_matches("bytes ").split_once('/').unwrap();
                let end: usize = rng.split_once('-').unwrap().1.parse().unwrap();
                if end + 1 < total.parse::<usize>().unwrap() { Resp::bytes(308, vec![]) } else { Resp::json(200, json!({"id": "nuevoId", "version": "10"})) }
            }
            _ => Resp::bytes(500, vec![]),
        })
        .await;
        let c = ctx(Provider::Gdrive, &m, 320 * 1024);
        let bytes = data(320 * 1024 * 2 + 17);
        let out = upload(&c, Some("carpeta1"), "Nuevo.estudio", None, &Expect::Absent, &bytes).await.unwrap();
        assert_eq!(out, Outcome::Ok { id: "nuevoId".into(), rev: "10".into() });
        assert_eq!(*received.lock().unwrap(), bytes, "las partes se concatenan en orden");
        assert_eq!(m.count("PUT", "/session/"), 3);

        // Ya existe con ese nombre → conflicto sin subir nada más.
        let before = m.requests().len();
        let c1 = upload(&c, Some("carpeta1"), "Existe.estudio", None, &Expect::Absent, &bytes).await.unwrap();
        assert_eq!(c1, Outcome::Conflict { current: Some("9".into()) });
        assert!(m.requests().len() > before && m.count("PUT", "/session/") == 3);
        // Revisión distinta → conflicto; misma → actualiza.
        let c2 = upload(&c, None, "Existe.estudio", Some("x1"), &Expect::Same("8".into()), &bytes).await.unwrap();
        assert_eq!(c2, Outcome::Conflict { current: Some("9".into()) });
        let ok = upload(&c, None, "Existe.estudio", Some("x1"), &Expect::Same("9".into()), &data(100)).await.unwrap();
        assert!(matches!(ok, Outcome::Ok { .. }));
        assert_eq!(m.count("PATCH", "/upload/drive/v3/files/x1"), 1);
    }

    #[tokio::test]
    async fn drive_stat_papelera_y_descarga() {
        let m = serve(|r, _| match r.path() {
            "/drive/v3/files/gone" => Resp::bytes(404, vec![]),
            "/drive/v3/files/trash" => Resp::json(200, json!({"id": "trash", "trashed": true})),
            "/drive/v3/files/ok" if r.query("alt").as_deref() == Some("media") => Resp::bytes(200, b"contenido".to_vec()),
            "/drive/v3/files/ok" => Resp::json(200, json!({"id": "ok", "name": "n", "size": "9", "version": "3"})),
            "/drive/v3/files/bad" => Resp::bytes(401, vec![]),
            _ => Resp::bytes(500, vec![]),
        })
        .await;
        let c = ctx(Provider::Gdrive, &m, 1 << 20);
        assert_eq!(stat(&c, "gone").await.unwrap(), None);
        assert_eq!(stat(&c, "trash").await.unwrap(), None);
        assert_eq!(stat(&c, "ok").await.unwrap().unwrap().rev, "3");
        assert_eq!(download(&c, "ok").await.unwrap(), b"contenido");
        assert_eq!(stat(&c, "bad").await.unwrap_err(), RemoteError::Unauthorized);
        assert!(stat(&c, "../x").await.is_err());
    }

    // ---- OneDrive ----
    #[tokio::test]
    async fn onedrive_lista_sube_y_usa_if_match() {
        let received = Arc::new(Mutex::new(Vec::<u8>::new()));
        let rc = received.clone();
        let m = serve(move |r, base| match (r.method.as_str(), r.path()) {
            ("POST", "/me/drive/root:/Nuevo.estudio:/createUploadSession") => {
                assert_eq!(r.json()["item"]["@microsoft.graph.conflictBehavior"], "fail");
                Resp::json(200, json!({"uploadUrl": format!("{base}/up/1")}))
            }
            ("POST", "/me/drive/items/01A/createUploadSession") => {
                if r.header("if-match") == "\"{A},2\"" { Resp::json(200, json!({"uploadUrl": format!("{base}/up/2")})) } else { Resp::bytes(412, vec![]) }
            }
            ("POST", "/me/drive/items/01C:/Dup.estudio:/createUploadSession") => Resp::bytes(409, vec![]),
            ("GET", "/me/drive/items/01C/children") => Resp::json(200, json!({"value": [{"id": "01D", "name": "Dup.estudio", "eTag": "e9"}]})),
            ("GET", "/me/drive/items/01A") => Resp::json(200, json!({"id": "01A", "name": "Cartel.estudio", "size": 10, "eTag": "\"{A},3\""})),
            ("PUT", p) if p.starts_with("/up/") => {
                assert_eq!(r.header("authorization"), "", "la URL de subida va sin token");
                rc.lock().unwrap().extend_from_slice(&r.body);
                let cr = r.header("content-range").to_string();
                let (rng, total) = cr.trim_start_matches("bytes ").split_once('/').unwrap();
                let end: usize = rng.split_once('-').unwrap().1.parse().unwrap();
                if end + 1 < total.parse::<usize>().unwrap() { Resp::json(202, json!({"nextExpectedRanges": []})) } else { Resp::json(201, json!({"id": "01N", "eTag": "\"{N},1\""})) }
            }
            _ => Resp::bytes(404, vec![]),
        })
        .await;
        let c = ctx(Provider::Onedrive, &m, 320 * 1024);
        let bytes = data(320 * 1024 + 5);
        let out = upload(&c, None, "Nuevo.estudio", None, &Expect::Absent, &bytes).await.unwrap();
        assert_eq!(out, Outcome::Ok { id: "01N".into(), rev: "\"{N},1\"".into() });
        assert_eq!(*received.lock().unwrap(), bytes);
        let stale = upload(&c, None, "Cartel.estudio", Some("01A"), &Expect::Same("\"{A},1\"".into()), &bytes).await.unwrap();
        assert_eq!(stale, Outcome::Conflict { current: Some("\"{A},3\"".into()) });
        let fresh = upload(&c, None, "Cartel.estudio", Some("01A"), &Expect::Same("\"{A},2\"".into()), &data(10)).await.unwrap();
        assert!(matches!(fresh, Outcome::Ok { .. }));
        let dup = upload(&c, Some("01C"), "Dup.estudio", None, &Expect::Absent, &data(10)).await;
        assert_eq!(dup.unwrap(), Outcome::Conflict { current: Some("e9".into()) });
    }

    #[tokio::test]
    async fn onedrive_lista_primera_pagina() {
        let m = serve(|r, _| {
            assert!(r.target.contains("%24select") || r.target.contains("$select"));
            Resp::json(200, json!({"value": [
                {"id": "01F", "name": "Docs", "folder": {}},
                {"id": "01A", "name": "Cartel.estudio", "size": 10, "eTag": "e1"},
                {"id": "01B", "name": "nota.txt", "size": 1, "eTag": "e2"}]}))
        })
        .await;
        let c = ctx(Provider::Onedrive, &m, 1 << 20);
        let l = list(&c, None, true).await.unwrap();
        assert_eq!(l.iter().map(|e| (e.name.as_str(), e.is_dir)).collect::<Vec<_>>(), [("Docs", true), ("Cartel.estudio", false)]);
        assert_eq!(l[1].rev.as_deref(), Some("e1"));
    }

    // ---- Dropbox ----
    #[tokio::test]
    async fn dropbox_lista_descarga_y_sube() {
        let received = Arc::new(Mutex::new(Vec::<u8>::new()));
        let rc = received.clone();
        let m = serve(move |r, _| match (r.method.as_str(), r.path()) {
            ("POST", "/files/list_folder") => {
                assert_eq!(r.json()["path"], "/Proyectos");
                Resp::json(200, json!({"has_more": true, "cursor": "C1", "entries": [
                    {".tag": "folder", "name": "Año", "path_display": "/Proyectos/Año", "id": "id:f"},
                    {".tag": "file", "name": "Cartel.estudio", "id": "id:a", "rev": "r1", "size": 20, "server_modified": "2026-12-01T00:00:00Z"}]}))
            }
            ("POST", "/files/list_folder/continue") => Resp::json(200, json!({"has_more": false, "entries": [{".tag": "file", "name": "x.png", "id": "id:b", "rev": "r2", "size": 3}, {".tag": "deleted", "name": "z"}]})),
            ("POST", "/files/download") => {
                assert_eq!(serde_json::from_str::<Value>(r.header("dropbox-api-arg")).unwrap()["path"], "id:a");
                Resp::bytes(200, b"hola".to_vec())
            }
            ("POST", "/files/get_metadata") => if r.json()["path"] == "id:gone" { Resp::json(409, json!({"error_summary": "path/not_found/.."})) } else { Resp::json(200, json!({".tag": "file", "name": "Cartel.estudio", "rev": "r9", "size": 1})) },
            ("POST", "/files/upload") => {
                let a: Value = serde_json::from_str(r.header("dropbox-api-arg")).unwrap();
                if a["mode"] == json!({".tag": "update", "update": "viejo"}) { return Resp::json(409, json!({"error_summary": "path/conflict/file/.."})); }
                assert_eq!(a["autorename"], false);
                rc.lock().unwrap().extend_from_slice(&r.body);
                Resp::json(200, json!({"id": "id:n", "rev": "rN"}))
            }
            ("POST", "/files/upload_session/start") => { rc.lock().unwrap().extend_from_slice(&r.body); Resp::json(200, json!({"session_id": "S"})) }
            ("POST", "/files/upload_session/append_v2") => {
                let a: Value = serde_json::from_str(r.header("dropbox-api-arg")).unwrap();
                assert_eq!(a["cursor"]["offset"].as_u64().unwrap() as usize, rc.lock().unwrap().len(), "el desplazamiento coincide con lo recibido");
                rc.lock().unwrap().extend_from_slice(&r.body);
                Resp::json(200, json!(null))
            }
            ("POST", "/files/upload_session/finish") => {
                let a: Value = serde_json::from_str(r.header("dropbox-api-arg")).unwrap();
                assert_eq!(a["cursor"]["offset"].as_u64().unwrap() as usize, rc.lock().unwrap().len());
                assert_eq!(a["commit"]["path"], "/Proyectos/Grande.estudio");
                rc.lock().unwrap().extend_from_slice(&r.body);
                Resp::json(200, json!({"id": "id:g", "rev": "rG"}))
            }
            _ => Resp::bytes(404, vec![]),
        })
        .await;
        let c = ctx(Provider::Dropbox, &m, 320 * 1024);
        let l = list(&c, Some("/Proyectos"), false).await.unwrap();
        assert_eq!(l.iter().map(|e| e.id.as_str()).collect::<Vec<_>>(), ["/Proyectos/Año", "id:a", "id:b"]);
        assert_eq!(download(&c, "id:a").await.unwrap(), b"hola");
        assert_eq!(stat(&c, "id:gone").await.unwrap(), None);
        // Pequeño: una sola petición.
        let small = data(1000);
        let o = upload(&c, Some("/Proyectos"), "Cartel.estudio", None, &Expect::Absent, &small).await.unwrap();
        assert_eq!(o, Outcome::Ok { id: "id:n".into(), rev: "rN".into() });
        // Conflicto por revisión vieja.
        let cf = upload(&c, None, "Cartel.estudio", Some("id:a"), &Expect::Same("viejo".into()), &small).await.unwrap();
        assert_eq!(cf, Outcome::Conflict { current: Some("r9".into()) });
        // Grande: sesión con 3 partes.
        received.lock().unwrap().clear();
        let big = data(320 * 1024 * 2 + 33);
        let o = upload(&c, Some("/Proyectos"), "Grande.estudio", None, &Expect::Force, &big).await.unwrap();
        assert_eq!(o, Outcome::Ok { id: "id:g".into(), rev: "rG".into() });
        assert_eq!(*received.lock().unwrap(), big);
    }

    #[tokio::test]
    async fn whoami_de_cada_proveedor() {
        let m = serve(|r, _| match r.path() {
            "/drive/v3/about" => Resp::json(200, json!({"user": {"emailAddress": "a@b.c", "permissionId": "77"}})),
            "/me/drive" => Resp::json(200, json!({"id": "drv1", "owner": {"user": {"displayName": "Ana"}}})),
            "/users/get_current_account" => Resp::json(200, json!({"account_id": "dbid:1", "email": "d@e.f"})),
            _ => Resp::bytes(404, vec![]),
        })
        .await;
        assert_eq!(whoami(&ctx(Provider::Gdrive, &m, 1)).await.unwrap(), ("77".into(), "a@b.c".into()));
        assert_eq!(whoami(&ctx(Provider::Onedrive, &m, 1)).await.unwrap(), ("drv1".into(), "Ana".into()));
        assert_eq!(whoami(&ctx(Provider::Dropbox, &m, 1)).await.unwrap(), ("dbid:1".into(), "d@e.f".into()));
    }

    #[tokio::test]
    async fn rechaza_nombres_que_no_son_proyectos() {
        let m = serve(|_, _| Resp::bytes(500, vec![])).await;
        let c = ctx(Provider::Dropbox, &m, 1 << 20);
        for n in ["a.png", "../x.estudio", ".estudio", "a\\b.estudio"] {
            assert!(upload(&c, Some("/"), n, None, &Expect::Force, b"x").await.is_err(), "{n}");
        }
        assert_eq!(m.requests().len(), 0, "no se llegó a la red");
    }
}
