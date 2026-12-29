//! Canal local entre el puente `estudio-mcp` y la app: un socket solo del usuario, sin puertos de red.
//! Una petición JSON por línea; cada una se autoriza de nuevo. Con los agentes apagados el socket no existe.
//! En Mac y Linux es un socket; en Windows, una tubería con nombre (`listener.rs`).

use super::{
    grants::{Grants, Level, ProjectRef},
    listener::Listener,
    log::{ActionLog, Entry},
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs,
    future::Future,
    io,
    path::Path,
    pin::Pin,
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};
use tokio::{
    io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt, BufReader},
    task::JoinSet,
};

const MAX_REQUEST: u64 = 1024 * 1024;
const CALLS_PER_MINUTE: usize = 60;

pub type Reply = Pin<Box<dyn Future<Output = Result<Value, String>> + Send>>;

/// Lo que la app pone detrás del canal. `call` recibe solo métodos ya autorizados, con el proyecto autorizado.
pub trait Host: Send + Sync + 'static {
    fn open_project(&self) -> Option<ProjectRef>;
    fn call(&self, method: String, params: Value, project: ProjectRef) -> Reply;
}

/// Los únicos métodos que existen, con el permiso que pide cada uno. Esta versión solo lee.
fn required_level(method: &str) -> Option<Level> {
    match method {
        "project.summary" | "project.preview" => Some(Level::Read),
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
    } else if !allow(&mut shared.recent.lock().unwrap(), &request.agent_id, at) {
        failure("not_available", "Demasiadas llamadas: espera un minuto.")
    } else {
        // `authorize` ya comprobó que hay proyecto abierto y que es el autorizado.
        match host.call(request.method.clone(), request.params, open.clone().unwrap_or(ProjectRef { id: String::new(), path: String::new() })).await {
            // Revocar o pausar mientras la app preparaba la respuesta también la detiene.
            Ok(value) => match shared.grants.lock().unwrap().authorize(&request.agent_id, &request.secret, need, host.open_project().as_ref(), now()).err() {
                Some(denied) => failure(denied.code(), denied.message()),
                None => json!({ "ok": true, "result": value }),
            },
            Err(message) => failure("not_available", &message),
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

fn allow(recent: &mut HashMap<String, Vec<u64>>, agent: &str, at: u64) -> bool {
    let calls = recent.entry(agent.into()).or_default();
    calls.retain(|t| t + 60 > at);
    if calls.len() >= CALLS_PER_MINUTE {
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
        fn call(&self, _method: String, _params: Value, project: ProjectRef) -> Reply {
            Box::pin(async move { Ok(json!({ "name": "Prueba", "projectId": project.id })) })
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
}
