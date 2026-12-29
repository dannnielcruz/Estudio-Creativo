/**
 * Lado de la interfaz del canal de agentes: dice a Rust qué proyecto está a la vista y contesta las
 * peticiones que Rust ya autorizó. Solo la ventana principal.
 */
import { summarizeProject } from "@estudio/commands";
import { useApp } from "../store";
import { agentInvoke, agentsSupported } from "./access";

interface AgentRequest { id: number; method: string; params: { offset?: number }; projectId: string }

export function answerAgentRequest(request: AgentRequest): unknown {
  const { doc, screen, agentRevision } = useApp.getState();
  if (screen !== "editor" || !doc || doc.id !== request.projectId) throw new Error("El proyecto compartido no está abierto.");
  if (request.method === "project.summary") return summarizeProject(doc, agentRevision() ?? 0, request.params.offset ?? 0);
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
      let ok = true;
      let value: unknown;
      try { value = answerAgentRequest(payload); } catch (error) { ok = false; value = (error as Error).message; }
      void agentInvoke("agent_reply", { id: payload.id, ok, value }).catch(() => undefined);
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
