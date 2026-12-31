//! Canal local entre el puente `estudio-mcp` y la app: un socket solo del usuario, sin puertos de red.
//! Una petición JSON por línea; cada una se autoriza de nuevo. Con los agentes apagados el socket no existe.
//! En Mac y Linux es un socket; en Windows, una tubería con nombre (`listener.rs`).

use super::{
    export,
    grants::{Denied, Grants, Level, ProjectRef},
    listener::Listener,
    log::{ActionLog, Entry},
};
use serde::Deserialize;
use serde_json::{json, Value};
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{
    collections::HashMap,
    fs,
    future::Future,
    io,
    path::Path,
    pin::Pin,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::{SystemTime, UNIX_EPOCH},
};
use tokio::{
    io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader},
    task::JoinSet,
};

const MAX_REQUEST: u64 = 1024 * 1024;
const CALLS_PER_MINUTE: usize = 60;
const EXPORTS_PER_HOUR: usize = 10;

pub type Reply = Pin<Box<dyn Future<Output = Result<Value, String>> + Send>>;

/// Lo que la app pone detrás del canal. `call` recibe solo métodos ya autorizados, con el proyecto autorizado.
pub trait Host: Send + Sync + 'static {
    fn open_project(&self) -> Option<ProjectRef>;
    fn call(&self, method: String, params: Value, project: ProjectRef) -> Reply;
}

/// Los únicos métodos que existen, con el permiso que pide cada uno. El proyecto del permiso es siempre una copia
/// hecha para el agente (la app la crea al dar el permiso): `project.edit` no alcanza otra cosa.
fn required_level(method: &str) -> Option<Level> {
    match method {
        "project.summary" | "project.preview" => Some(Level::Read),
        "project.edit" | "project.run" => Some(Level::Edit),
        "project.export" => Some(Level::Export),
        _ => None,
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Request {
    agent_id: String,
    secret: String,
    method: String,
    #[serde(default)]
    params: Value,
}

pub struct Shared {
    pub grants: Mutex<Grants>,
    log: ActionLog,
    recent: Mutex<HashMap<String, Vec<u64>>>,
    exports: Mutex<HashMap<String, Vec<u64>>>,
    exporting: AtomicBool,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn failure(code: &str, message: &str) -> Value {
    json!({ "ok": false, "error": { "code": code, "message": message } })
}

async fn answer(shared: &Shared, host: &dyn Host, line: &[u8]) -> Value {
    let Ok(request) = serde_json::from_slice::<Request>(line) else {
        return failure("invalid_request", "La petición no cumple el contrato.");
    };
    let Some(need) = required_level(&request.method) else {
        return failure("not_available", "Ese método no existe.");
    };
    let at = now();
    let open = host.open_project();
    // El candado se suelta antes de llamar a la app, para que revocar nunca espere a una llamada en curso.
    let denied = shared
        .grants
        .lock()
        .unwrap()
        .authorize(&request.agent_id, &request.secret, need, open.as_ref(), at)
        .err();
    let result = if let Some(denied) = denied {
        failure(denied.code(), denied.message())
    } else if !allow(&mut shared.recent.lock().unwrap(), &request.agent_id, at, 60, CALLS_PER_MINUTE) {
        failure("not_available", "Demasiadas llamadas: espera un minuto.")
    } else if request.method == "project.export" {
        export_file(shared, host, &request, open.clone(), at).await
    } else {
        // `authorize` ya comprobó que hay proyecto abierto y que es el autorizado.
        let project = open.clone().unwrap_or(ProjectRef { id: String::new(), path: String::new() });
        match prepare(shared, &request) {
            Err(message) => failure("not_available", message),
            Ok(Prepared::Answer(value)) => json!({ "ok": true, "result": value }),
            Ok(Prepared::Ask(params)) => match host.call(request.method.clone(), params, project).await {
                Ok(value) => {
                    adopt(shared, host, &request, &value);
                    match still_allowed(shared, host, &request, need) {
                        Some(denied) => failure(denied.code(), denied.message()),
                        None => json!({ "ok": true, "result": value }),
                    }
                }
                Err(message) => failure("not_available", &message),
            },
        }
    };
    // Un nombre de agente inventado por quien no está emparejado no debe inflar el registro.
    if result["error"]["code"] != "permission_denied" {
        let _ = shared.log.add(&Entry {
            at,
            agent: request.agent_id,
            project: open.map(|p| p.id).unwrap_or_default(),
            command: request.method,
            result: result["error"]["code"].as_str().unwrap_or("ok").into(),
        });
    }
    result
}

/// Revocar o pausar mientras la app preparaba la respuesta también la detiene.
enum Prepared {
    /// Se contesta sin preguntar a la interfaz.
    Answer(Value),
    Ask(Value),
}

/// Lo que la interfaz recibe: quién pide según el permiso (nunca la petición) y, al importar, el archivo leído aquí.
/// Nada de lo que traiga el agente en esos campos llega a la interfaz.
fn prepare(shared: &Shared, request: &Request) -> Result<Prepared, &'static str> {
    let mut params = request.params.clone();
    let Some(object) = params.as_object_mut() else {
        return Ok(Prepared::Ask(params));
    };
    object.remove("fileName");
    object.remove("fileData");
    let grant = shared.grants.lock().unwrap().list().iter().find(|g| g.agent_id == request.agent_id).cloned();
    object.insert("agent".into(), json!({ "id": request.agent_id, "name": grant.as_ref().map(|g| g.agent_name.clone()) }));
    if request.method == "project.run" {
        let folder = grant.and_then(|g| g.import_dir);
        let action = object.get("action").and_then(Value::as_str);
        if action == Some("archivo.listar") {
            let folder = folder.ok_or("Este permiso no tiene carpeta para importar.")?;
            return Ok(Prepared::Answer(json!({ "files": export::list_imports(Path::new(&folder)) })));
        }
        if action == Some("archivo.importar") {
            let folder = folder.ok_or("Este permiso no tiene carpeta para importar.")?;
            let name = object.get("params").and_then(|p| p["file"].as_str()).ok_or("Falta «file».")?.to_owned();
            let bytes = export::read_import(Path::new(&folder), &name)?;
            object.insert("fileData".into(), json!(STANDARD.encode(bytes)));
            object.insert("fileName".into(), json!(name));
        }
    }
    Ok(Prepared::Ask(params))
}

/// Tras crear un proyecto, el permiso pasa a él solo si de verdad es el que quedó a la vista.
fn adopt(shared: &Shared, host: &dyn Host, request: &Request, value: &Value) {
    if request.method != "project.run" {
        return;
    }
    if let (Some(id), Some(open)) = (value["newProjectId"].as_str(), host.open_project()) {
        if open.id == id {
            let _ = shared.grants.lock().unwrap().rebind(&request.agent_id, open);
        }
    }
}

fn still_allowed(shared: &Shared, host: &dyn Host, request: &Request, need: Level) -> Option<Denied> {
    shared.grants.lock().unwrap().authorize(&request.agent_id, &request.secret, need, host.open_project().as_ref(), now()).err()
}

struct Busy<'a>(&'a AtomicBool);

impl Drop for Busy<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

/// La app dibuja la imagen; el archivo lo escribe Rust, en la carpeta del permiso y solo si sigue vigente.
async fn export_file(shared: &Shared, host: &dyn Host, request: &Request, open: Option<ProjectRef>, at: u64) -> Value {
    let format = match request.params["format"].as_str().unwrap_or("png") {
        format @ ("png" | "jpg" | "pdf" | "svg" | "video" | "psd" | "tiff" | "web" | "eps" | "html" | "carrusel" | "paginas" | "audio" | "gif" | "rive" | "calendario" | "paquete" | "perfil" | "react" | "foto16") => format,
        _ => return failure("invalid_request", "Ese formato de exportación no existe."),
    };
    let folder = shared.grants.lock().unwrap().list().iter().find(|g| g.agent_id == request.agent_id).and_then(|g| g.export_dir.clone());
    let (Some(folder), Some(project)) = (folder, open) else {
        return failure("permission_denied", "Este permiso no tiene carpeta para exportar.");
    };
    if shared.exporting.swap(true, Ordering::SeqCst) {
        return failure("not_available", "Ya hay una exportación en curso.");
    }
    let _busy = Busy(&shared.exporting);
    if !allow(&mut shared.exports.lock().unwrap(), &request.agent_id, at, 3600, EXPORTS_PER_HOUR) {
        return failure("not_available", "Demasiadas exportaciones: máximo 10 por hora.");
    }
    let drawn = match host.call("project.export".into(), json!({ "format": format }), project).await {
        Ok(value) => value,
        Err(message) => return failure("not_available", &message),
    };
    // El video sale en MP4 o, si el equipo no codifica H.264, en WebM.
    let extension = match (format, drawn["extension"].as_str()) {
        ("video", Some("webm")) => "webm",
        ("video", _) => "mp4",
        ("tiff" | "foto16", _) => "tif",
        ("web", _) => "webp",
        ("html" | "carrusel" | "paginas" | "paquete" | "react", _) => "zip",
        ("calendario", _) => "ics",
        ("perfil", _) => "png",
        ("audio", _) => "wav",
        ("rive", _) => "riv",
        (other, _) => other,
    };
    let bytes = match export::decode(drawn["data"].as_str().unwrap_or_default(), extension) {
        Ok(bytes) => bytes,
        Err(message) => return failure("not_available", message),
    };
    let stem = export::file_stem(request.params["name"].as_str().or(drawn["name"].as_str()).unwrap_or_default());
    let folder = Path::new(&folder);
    let written = export::Partial::write(folder, &bytes).and_then(|partial| {
        if let Some(denied) = still_allowed(shared, host, request, Level::Export) {
            return Ok(Err(denied));
        }
        partial.publish(folder, &stem, extension).map(Ok)
    });
    match written {
        Ok(Ok(file)) => {
            let mut result = json!({ "file": file, "bytes": bytes.len(), "width": drawn["width"], "height": drawn["height"] });
            let fonts: Vec<&str> = drawn["missingFonts"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
            let mut notes: Vec<String> = drawn["warnings"].as_array().into_iter().flatten().filter_map(Value::as_str).map(String::from).collect();
            if !fonts.is_empty() {
                notes.insert(0, format!("Faltan fuentes ({}): ese texto se ve con otra letra.", fonts.join(", ")));
            }
            if !notes.is_empty() {
                result["aviso"] = json!(notes.join(" "));
            }
            json!({ "ok": true, "result": result })
        }
        Ok(Err(denied)) => failure(denied.code(), denied.message()),
        Err(_) => failure("not_available", "No se pudo escribir en la carpeta elegida."),
    }
}

fn allow(recent: &mut HashMap<String, Vec<u64>>, agent: &str, at: u64, window: u64, limit: usize) -> bool {
    let calls = recent.entry(agent.into()).or_default();
    calls.retain(|t| t + window > at);
    if calls.len() >= limit {
        return false;
    }
    calls.push(at);
    true
}

async fn serve<S: AsyncRead + AsyncWrite + Send>(stream: S, shared: Arc<Shared>, host: Arc<dyn Host>) {
    let (read, mut write) = tokio::io::split(stream);
    let mut reader = BufReader::new(read);
    loop {
        let mut line = Vec::new();
        let read = (&mut reader).take(MAX_REQUEST + 1).read_until(b'\n', &mut line).await;
        if !matches!(read, Ok(n) if n > 0) {
            return;
        }
        let too_big = line.len() as u64 > MAX_REQUEST;
        let response = if too_big { failure("invalid_request", "La petición pasa de 1 MB.") } else { answer(&shared, host.as_ref(), &line).await };
        let close = too_big || response["error"]["code"] == "permission_denied";
        if write.write_all(format!("{response}\n").as_bytes()).await.is_err() || close {
            return;
        }
    }
}

/// El canal abierto. Al soltarlo se cortan las conexiones y desaparece.
pub struct Server {
    task: tokio::task::JoinHandle<()>,
    cleanup: Listener,
}

impl Shared {
    /// Los permisos y el registro viven en `dir` aunque el canal esté apagado.
    pub fn open(dir: &Path) -> io::Result<Arc<Shared>> {
        fs::create_dir_all(dir)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(dir, fs::Permissions::from_mode(0o700))?;
        }
        Ok(Arc::new(Shared {
            grants: Mutex::new(Grants::load(&dir.join("agentes.json"))),
            log: ActionLog(dir.join("registro.jsonl")),
            recent: Mutex::default(),
            exports: Mutex::default(),
            exporting: AtomicBool::new(false),
        }))
    }

    pub fn log_text(&self) -> String {
        fs::read_to_string(&self.log.0).unwrap_or_default()
    }
}

impl Server {
    /// Tiene que llamarse dentro de un runtime de tokio.
    pub fn start(dir: &Path, shared: Arc<Shared>, host: Arc<dyn Host>) -> io::Result<Server> {
        let (cleanup, mut incoming) = Listener::bind(dir)?;
        let state = shared.clone();
        let task = tokio::spawn(async move {
            // Al abortar esta tarea se suelta el conjunto, y con él cada conexión.
            let mut connections = JoinSet::new();
            while let Ok(stream) = incoming.accept().await {
                while connections.try_join_next().is_some() {}
                if connections.len() < 8 {
                    connections.spawn(serve(stream, state.clone(), host.clone()));
                }
            }
        });
        Ok(Server { task, cleanup })
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        self.task.abort();
        self.cleanup.remove();
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;
    use tokio::net::UnixStream;

    struct Fake;
    impl Host for Fake {
        fn open_project(&self) -> Option<ProjectRef> {
            Some(ProjectRef { id: "doc_1".into(), path: "/a.estudio".into() })
        }
        fn call(&self, method: String, _params: Value, project: ProjectRef) -> Reply {
            Box::pin(async move {
                if method == "project.export" {
                    return Ok(json!({ "data": "iVBORw0KGgo=", "name": "Cartel", "width": 1, "height": 1 }));
                }
                Ok(json!({ "name": "Prueba", "projectId": project.id }))
            })
        }
    }

    async fn ask(stream: &mut BufReader<UnixStream>, request: &Value) -> Option<Value> {
        stream.get_mut().write_all(format!("{request}\n").as_bytes()).await.ok()?;
        let mut line = String::new();
        stream.read_line(&mut line).await.ok()?;
        serde_json::from_str(&line).ok()
    }

    #[tokio::test]
    async fn lee_con_permiso_y_revocar_corta() {
        let dir = std::env::temp_dir().join(format!("estudio-mcp-{}", std::process::id()));
        let shared = Shared::open(&dir).unwrap();
        let server = Server::start(&dir, shared.clone(), Arc::new(Fake)).unwrap();
        assert_eq!(fs::metadata(dir.join("mcp.sock")).unwrap().permissions().mode() & 0o777, 0o600);
        let secret = shared.grants.lock().unwrap().pair("sky", "Sky", Fake.open_project().unwrap(), Level::Read, 60, now()).unwrap();
        let request = json!({ "agentId": "sky", "secret": secret, "method": "project.summary" });
        let mut stream = BufReader::new(UnixStream::connect(dir.join("mcp.sock")).await.unwrap());

        assert_eq!(ask(&mut stream, &request).await.unwrap()["result"]["name"], "Prueba");
        let shell = json!({ "agentId": "sky", "secret": secret, "method": "shell.run" });
        assert_eq!(ask(&mut stream, &shell).await.unwrap()["error"]["code"], "not_available");
        shared.grants.lock().unwrap().revoke("sky").unwrap();
        assert_eq!(ask(&mut stream, &request).await.unwrap()["error"]["code"], "permission_denied");
        assert!(ask(&mut stream, &request).await.is_none(), "la conexión queda cortada");

        let log = fs::read_to_string(dir.join("registro.jsonl")).unwrap();
        assert!(log.contains("project.summary") && !log.contains(&secret) && !log.contains("Prueba"));
        drop(server);
        assert!(!dir.join("mcp.sock").exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn exporta_solo_con_permiso_y_a_la_carpeta_elegida() {
        let dir = std::env::temp_dir().join(format!("estudio-mcp-exp-{}", std::process::id()));
        let out = dir.join("salida");
        fs::create_dir_all(&out).unwrap();
        let shared = Shared::open(&dir).unwrap();
        let project = Fake.open_project().unwrap();
        let reader = shared.grants.lock().unwrap().pair("lee", "Lee", project.clone(), Level::Read, 60, now()).unwrap();
        let writer = shared.grants.lock().unwrap().pair("sky", "Sky", project, Level::Export, 60, now()).unwrap();
        shared.grants.lock().unwrap().set_export_dir("sky", out.display().to_string()).unwrap();
        let call = |agent: &str, secret: &str, params: Value| {
            serde_json::to_vec(&json!({ "agentId": agent, "secret": secret, "method": "project.export", "params": params })).unwrap()
        };

        let denied = answer(&shared, &Fake, &call("lee", &reader, json!({}))).await;
        assert_eq!(denied["error"]["code"], "permission_denied");
        let done = answer(&shared, &Fake, &call("sky", &writer, json!({ "name": "../../fuera" }))).await;
        assert_eq!(done["result"]["file"], "fuera.png");
        assert!(done["result"].get("data").is_none() && out.join("fuera.png").is_file() && !dir.join("fuera.png").exists());
        for _ in 1..EXPORTS_PER_HOUR {
            assert_eq!(answer(&shared, &Fake, &call("sky", &writer, json!({}))).await["ok"], true);
        }
        assert_eq!(answer(&shared, &Fake, &call("sky", &writer, json!({}))).await["error"]["code"], "not_available");
        assert_eq!(fs::read_dir(&out).unwrap().count(), EXPORTS_PER_HOUR);
        fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn importa_solo_de_la_carpeta_autorizada() {
        let dir = std::env::temp_dir().join(format!("estudio-mcp-imp-{}", std::process::id()));
        let inbox = dir.join("entrada");
        fs::create_dir_all(&inbox).unwrap();
        fs::write(inbox.join("foto.png"), b"abc").unwrap();
        fs::write(dir.join("secreto.txt"), b"no").unwrap();
        let shared = Shared::open(&dir).unwrap();
        let secret = shared.grants.lock().unwrap().pair("sky", "Sky", Fake.open_project().unwrap(), Level::Edit, 60, now()).unwrap();
        let request = |params: Value| Request { agent_id: "sky".into(), secret: secret.clone(), method: "project.run".into(), params };
        let import = |file: &str| request(json!({ "action": "archivo.importar", "params": { "file": file }, "fileData": "bm8=" }));

        assert!(prepare(&shared, &import("foto.png")).is_err(), "sin carpeta no se lee nada");
        shared.grants.lock().unwrap().set_import_dir("sky", inbox.display().to_string()).unwrap();
        assert!(prepare(&shared, &import("../secreto.txt")).is_err());
        let Ok(Prepared::Ask(params)) = prepare(&shared, &import("foto.png")) else { panic!("debía leer el archivo") };
        assert_eq!(params["fileData"], "YWJj");
        let Ok(Prepared::Ask(other)) = prepare(&shared, &request(json!({ "action": "imagen.filtro", "fileData": "bm8=" }))) else { panic!() };
        assert!(other.get("fileData").is_none(), "el agente no puede colar un archivo");
        let Ok(Prepared::Answer(list)) = prepare(&shared, &request(json!({ "action": "archivo.listar" }))) else { panic!() };
        assert_eq!(list["files"], json!(["foto.png"]));
        fs::remove_dir_all(dir).unwrap();
    }
}
