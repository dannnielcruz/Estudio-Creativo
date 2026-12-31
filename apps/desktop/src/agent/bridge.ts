/**
 * Lado de la interfaz del canal de agentes: dice a Rust qué proyecto está a la vista y contesta las
 * peticiones que Rust ya autorizó. Solo la ventana principal.
 */
import { PROTOCOL_VERSION, readProject, summarizeProject, type Command, type Segment } from "@estudio/commands";
import { uid } from "@estudio/document";
import { useApp } from "../store";
import { agentInvoke, agentsSupported } from "./access";
import { catalog, runAction } from "./actions";
import { base64ToBytes } from "@estudio/document";
import { isAgentCopy, rememberAgentProject } from "./copies";
import { renderPreview } from "./preview";
import { exportFormat, renderExport } from "./exporting";

interface AgentParams {
  offset?: number;
  path?: Segment[];
  maxSize?: number;
  format?: string;
  commands?: Command[];
  dryRun?: boolean;
  action?: string;
  params?: Record<string, unknown>;
  /** Lo pone Rust al leer de la carpeta autorizada: nunca lo que mande el agente. */
  fileName?: string;
  fileData?: string;
  /** Lo pone Rust a partir del permiso: el agente no puede elegir con qué nombre queda en el historial. */
  agent?: { id: string; name: string };
}
interface AgentRequest { id: number; method: string; params: AgentParams; projectId: string }

/** Cambia la copia abierta, con las mismas validaciones y el mismo historial que cualquier comando. */
function edit(params: AgentParams, projectId: string) {
  const { runAgent, agentRevision } = useApp.getState();
  const commands = (Array.isArray(params.commands) ? params.commands : []).map((c) =>
    c?.type === "layer.addText" && !c.layerId ? { ...c, layerId: uid("texto") } : c,
  );
  const response = runAgent(
    { protocol: PROTOCOL_VERSION, projectId, expectedRevision: agentRevision() ?? 0, idempotencyKey: uid("agente"), dryRun: params.dryRun === true, commands },
    { kind: "agent", id: params.agent?.id ?? "agente", name: params.agent?.name ?? "Agente" },
  );
  if (response.status === "error") {
    const { message, commandIndex } = response.error;
    throw new Error(commandIndex === undefined ? message : `Comando ${commandIndex + 1}: ${message}`);
  }
  return response;
}

/** Ejecuta una función de la app sobre la copia. Sin «action», devuelve el catálogo. */
async function run(params: AgentParams) {
  if (!params.action) return { actions: catalog() };
  const author = { id: params.agent?.id ?? "agente", name: params.agent?.name ?? "Agente" };
  const file = params.fileData !== undefined ? new File([base64ToBytes(params.fileData) as BlobPart], params.fileName ?? "archivo") : undefined;
  const result = await runAction(params.action, params.params ?? {}, author, file);
  if (result.newProjectId) {
    rememberAgentProject(result.newProjectId);
    await agentInvoke("agent_project", { id: result.newProjectId });
  }
  return result;
}

export async function answerAgentRequest(request: AgentRequest): Promise<unknown> {
  const { doc, screen, agentRevision } = useApp.getState();
  if (screen !== "editor" || !doc || doc.id !== request.projectId) throw new Error("El proyecto compartido no está abierto.");
  // Aunque hubiera un permiso sobre otra cosa, aquí solo se atiende una copia hecha para agentes.
  if (!isAgentCopy(doc.id)) throw new Error("Los agentes solo trabajan sobre su copia.");
  const { params, method } = request;
  if (method === "project.summary") {
    return params.path?.length ? readProject(doc, params.path) : summarizeProject(doc, agentRevision() ?? 0, params.offset ?? 0);
  }
  if (method === "project.preview") return renderPreview(doc, agentRevision() ?? 0, params.maxSize);
  if (method === "project.edit") return edit(params, doc.id);
  if (method === "project.run") return run(params);
  if (method === "project.export") return renderExport(doc, exportFormat(params.format));
  throw new Error("Esta versión de la app no admite esa petición.");
}

const openProject = () => {
  const { doc, screen } = useApp.getState();
  return screen === "editor" && doc ? doc.id : null;
};

export function startAgentBridge(): () => void {
  if (!agentsSupported()) return () => {};
  let stopped = false;
  const offs: (() => void)[] = [];
  void (async () => {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    if (stopped || getCurrentWindow().label !== "main") return;
    const { listen } = await import("@tauri-apps/api/event");
    offs.push(await listen<AgentRequest>("agent-request", ({ payload }) => {
      void answerAgentRequest(payload)
        .then((value) => ({ ok: true, value }), (error: Error) => ({ ok: false, value: error.message }))
        .then((reply) => agentInvoke("agent_reply", { id: payload.id, ...reply }))
        .catch(() => undefined);
    }));
    let published: string | null | undefined;
    const publish = () => {
      const id = openProject();
      if (id === published) return;
      published = id;
      void agentInvoke("agent_project", { id }).catch(() => undefined);
    };
    offs.push(useApp.subscribe(publish));
    publish();
    if (stopped) offs.forEach((off) => off());
  })().catch(() => undefined);
  return () => { stopped = true; offs.splice(0).forEach((off) => off()); };
}
