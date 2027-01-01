//! Comandos de Tauri de la pantalla de agentes y el paso de cada petición a la ventana principal.

use super::{
    grants::{Level, ProjectRef},
    secret,
    server::{Host, Reply, Server, Shared},
};
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tokio::sync::oneshot;

const EVENT: &str = "agent-request";
/// Los proyectos viven en la biblioteca de la app, sin ruta propia. Abrir un archivo con el mismo id retira los
/// permisos (lo hace la interfaz con `agent_forget_project`), así que una copia nunca hereda el acceso.
const LIBRARY: &str = "biblioteca";

#[derive(Default)]
struct Window {
    project: Mutex<Option<ProjectRef>>,
    pending: Mutex<HashMap<u64, oneshot::Sender<Result<Value, String>>>>,
    next: AtomicU64,
}

#[derive(Default)]
pub struct Agents {
    window: Arc<Window>,
    shared: Mutex<Option<Arc<Shared>>>,
    server: Mutex<Option<Server>>,
}

struct AppHost {
    app: AppHandle,
    window: Arc<Window>,
}

impl Host for AppHost {
    fn open_project(&self) -> Option<ProjectRef> {
        self.window.project.lock().unwrap().clone()
    }

    fn call(&self, method: String, params: Value, project: ProjectRef) -> Reply {
        let (app, window) = (self.app.clone(), self.window.clone());
        Box::pin(async move {
            let id = window.next.fetch_add(1, Ordering::Relaxed);
            let (send, receive) = oneshot::channel();
            window.pending.lock().unwrap().insert(id, send);
            let request = json!({ "id": id, "method": method, "params": params, "projectId": project.id });
            // Exportar puede tardar; lo demás, un minuto.
            let limit = Duration::from_secs(if method == "project.export" || method == "project.run" { 600 } else { 60 });
            let sent = app.emit_to("main", EVENT, request).is_ok();
            let reply = if sent { tokio::time::timeout(limit, receive).await.ok().and_then(Result::ok) } else { None };
            window.pending.lock().unwrap().remove(&id);
            reply.unwrap_or_else(|| Err("La app no respondió a tiempo.".into()))
        })
    }
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

fn main_only(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == "main" {
        Ok(())
    } else {
        Err("Los agentes se administran desde la ventana principal.".into())
    }
}

fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map(|d| d.join("agents")).map_err(|e| e.to_string())
}

fn shared(app: &AppHandle, agents: &Agents) -> Result<Arc<Shared>, String> {
    let mut slot = agents.shared.lock().unwrap();
    if let Some(shared) = slot.as_ref() {
        return Ok(shared.clone());
    }
    let shared = Shared::open(&folder(app)?).map_err(|e| e.to_string())?;
    *slot = Some(shared.clone());
    Ok(shared)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentInfo {
    id: String,
    name: String,
    project_id: String,
    expires_at: u64,
    paused: bool,
    export_dir: Option<String>,
    import_dir: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    enabled: bool,
    agents: Vec<AgentInfo>,
    /// carpeta que hay que dar a `estudio-mcp --dir`
    dir: String,
    /// ruta del programa incluido con la app, si está
    bridge: Option<String>,
    log: Vec<String>,
}

fn status(app: &AppHandle, agents: &Agents) -> Result<Status, String> {
    let shared = shared(app, agents)?;
    let list = shared.grants.lock().unwrap().list().to_vec();
    let name = if cfg!(windows) { "estudio-mcp.exe" } else { "estudio-mcp" };
    let bridge = std::env::current_exe().ok().map(|exe| exe.with_file_name(name)).filter(|p| p.is_file());
    let log = shared.log_text();
    Ok(Status {
        enabled: agents.server.lock().unwrap().is_some(),
        agents: list
            .into_iter()
            .map(|g| AgentInfo { id: g.agent_id, name: g.agent_name, project_id: g.project.id, expires_at: g.expires_at, paused: g.paused, export_dir: g.export_dir, import_dir: g.import_dir })
            .collect(),
        dir: folder(app)?.display().to_string(),
        bridge: bridge.map(|p| p.display().to_string()),
        log: log.lines().rev().take(50).map(String::from).collect(),
    })
}

#[tauri::command]
pub fn agent_status(window: WebviewWindow, app: AppHandle, agents: State<'_, Agents>) -> Result<Status, String> {
    main_only(&window)?;
    status(&app, &agents)
}

#[tauri::command]
pub async fn agent_enable(window: WebviewWindow, app: AppHandle, agents: State<'_, Agents>, enabled: bool) -> Result<Status, String> {
    main_only(&window)?;
    let shared = shared(&app, &agents)?;
    // Se suelta primero el anterior para que al reiniciar no borre el canal recién creado.
    agents.server.lock().unwrap().take();
    if enabled {
        let host = Arc::new(AppHost { app: app.clone(), window: agents.window.clone() });
        let server = Server::start(&folder(&app)?, shared, host).map_err(|e| format!("No se pudo abrir el canal local: {e}"))?;
        *agents.server.lock().unwrap() = Some(server);
    }
    status(&app, &agents)
}

/// La persona lo pide desde la pantalla (esa es la confirmación). El secreto va al llavero y no vuelve a la interfaz.
/// Exportar pide además elegir la carpeta en el diálogo del sistema (la interfaz nunca la dicta) y dura 8 horas.
#[tauri::command]
pub async fn agent_pair(window: WebviewWindow, app: AppHandle, agents: State<'_, Agents>, name: String, project_id: String, export: bool, import: bool) -> Result<String, String> {
    main_only(&window)?;
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 60 {
        return Err("Escribe un nombre de hasta 60 caracteres.".into());
    }
    let project = agents.window.project.lock().unwrap().clone().ok_or("Abre el proyecto que quieres compartir.")?;
    // La interfaz dice qué copia acaba de crear; si a la vista hay otra cosa, no se da permiso sobre ella.
    if project.id != project_id {
        return Err("La copia para el agente no está a la vista. Vuelve a intentarlo.".into());
    }
    let folder = if export {
        let picked = app.dialog().file().set_parent(&window).set_title("Carpeta donde el agente puede exportar").blocking_pick_folder();
        let picked = picked.ok_or("No se eligió ninguna carpeta.")?.into_path().map_err(|e| e.to_string())?;
        Some(picked.display().to_string())
    } else {
        None
    };
    let imports = if import {
        let picked = app.dialog().file().set_parent(&window).set_title("Carpeta de donde el agente puede traer archivos").blocking_pick_folder();
        let picked = picked.ok_or("No se eligió ninguna carpeta.")?.into_path().map_err(|e| e.to_string())?;
        Some(picked.display().to_string())
    } else {
        None
    };
    let mut bytes = [0u8; 8];
    getrandom::getrandom(&mut bytes).map_err(|e| e.to_string())?;
    let id: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    let shared = shared(&app, &agents)?;
    let mut grants = shared.grants.lock().unwrap();
    let level = if folder.is_some() { Level::Export } else { Level::Edit };
    // Se escribe (en la copia o en la carpeta): el permiso dura lo máximo de su nivel, 8 horas.
    let token = grants.pair(&id, name, project, level, level.max_seconds(), now()).map_err(|e| e.to_string())?;
    if let Some(folder) = folder {
        grants.set_export_dir(&id, folder).map_err(|e| e.to_string())?;
    }
    if let Some(folder) = imports {
        grants.set_import_dir(&id, folder).map_err(|e| e.to_string())?;
    }
    let stored = secret::save(&id, &token);
    if let Err(e) = stored {
        let _ = grants.revoke(&id);
        return Err(format!("No se pudo guardar en el llavero del sistema: {e}"));
    }
    Ok(id)
}

fn forget(shared: &Shared, id: &str) -> Result<(), String> {
    shared.grants.lock().unwrap().revoke(id).map_err(|e| e.to_string())?;
    let _ = secret::delete(id);
    Ok(())
}

#[tauri::command]
pub fn agent_revoke(window: WebviewWindow, app: AppHandle, agents: State<'_, Agents>, id: String) -> Result<Status, String> {
    main_only(&window)?;
    forget(&*shared(&app, &agents)?, &id)?;
    status(&app, &agents)
}

#[tauri::command]
pub fn agent_pause(window: WebviewWindow, app: AppHandle, agents: State<'_, Agents>, id: String, paused: bool) -> Result<Status, String> {
    main_only(&window)?;
    shared(&app, &agents)?.grants.lock().unwrap().set_paused(&id, paused).map_err(|e| e.to_string())?;
    status(&app, &agents)
}

/// Qué proyecto está a la vista en la ventana principal (`None` en la pantalla de inicio).
#[tauri::command]
pub fn agent_project(window: WebviewWindow, agents: State<'_, Agents>, id: Option<String>) -> Result<(), String> {
    main_only(&window)?;
    *agents.window.project.lock().unwrap() = id.map(|id| ProjectRef { id, path: LIBRARY.into() });
    Ok(())
}

/// Se abrió un archivo con este id: quien tenía permiso sobre el anterior lo pierde.
#[tauri::command]
pub fn agent_forget_project(window: WebviewWindow, app: AppHandle, agents: State<'_, Agents>, id: String) -> Result<(), String> {
    main_only(&window)?;
    let shared = shared(&app, &agents)?;
    let stale: Vec<String> = shared.grants.lock().unwrap().list().iter().filter(|g| g.project.id == id).map(|g| g.agent_id.clone()).collect();
    stale.iter().try_for_each(|agent| forget(&shared, agent))
}

#[tauri::command]
pub fn agent_reply(window: WebviewWindow, agents: State<'_, Agents>, id: u64, ok: bool, value: Value) -> Result<(), String> {
    main_only(&window)?;
    if let Some(send) = agents.window.pending.lock().unwrap().remove(&id) {
        let _ = send.send(if ok { Ok(value) } else { Err(value.as_str().unwrap_or("La app no pudo responder.").into()) });
    }
    Ok(())
}
