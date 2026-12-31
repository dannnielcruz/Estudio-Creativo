/**
 * Llamadas a los comandos de agentes de Rust. Solo existen en la app de escritorio: en la tablet y en el
 * navegador no hay canal local ni programa puente.
 */
import { androidApp, runningInTauri } from "../platform";

export const agentsSupported = () => runningInTauri() && !androidApp();

export interface AgentInfo { id: string; name: string; projectId: string; expiresAt: number; paused: boolean; exportDir: string | null; importDir: string | null }
export interface AgentStatus { enabled: boolean; agents: AgentInfo[]; dir: string; bridge: string | null; log: string[] }

export async function agentInvoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(command, args);
}

/** Se abrió un archivo: un permiso dado sobre otro proyecto con el mismo identificador no se hereda. */
export async function forgetAgentAccess(projectId: string): Promise<void> {
  if (!agentsSupported()) return;
  await agentInvoke("agent_forget_project", { id: projectId }).catch(() => undefined);
}
