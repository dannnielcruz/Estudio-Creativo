import { useCallback, useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { agentInvoke, agentsSupported, type AgentInfo, type AgentStatus } from "../agent/access";
import { agentCopy, isAgentCopy } from "../agent/copies";
import { useApp } from "../store";
import { Icon } from "./Icon";
import "./agents.css";

export const useAgentsDialog = create<{ open: boolean; set(open: boolean): void }>((set) => ({ open: false, set: (open) => set({ open }) }));

const when = (seconds: number) => new Date(seconds * 1000).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });
const expired = (a: AgentInfo) => a.expiresAt * 1000 <= Date.now();
const clientConfig = (status: AgentStatus, id: string) =>
  JSON.stringify({ mcpServers: { "estudio-creativo": { command: status.bridge ?? "estudio-mcp", args: ["--agent", id, "--dir", status.dir] } } }, null, 2);

const COMMANDS: Record<string, string> = { "project.summary": "leer el resumen del proyecto", "project.preview": "ver una vista previa", "project.edit": "cambiar la copia", "project.export": "exportar una imagen" };

/** La copia para el agente, abierta en su pestaña; el proyecto original queda como estaba en la suya. */
async function openCopyFor(agent: string): Promise<string> {
  const { doc, readOnly, workspace, openDocument } = useApp.getState();
  if (!doc) throw new Error("Abre el proyecto que quieres compartir.");
  if (isAgentCopy(doc.id)) return doc.id;
  if (readOnly) throw new Error("Este proyecto es de una versión más nueva y no se puede copiar.");
  const copy = agentCopy(doc, agent);
  await openDocument(copy, workspace);
  return copy.id;
}

/** El registro se guarda como una línea JSON por acción; aquí se cuenta en palabras. */
export function logLine(line: string, agents: AgentInfo[]): string {
  try {
    const e = JSON.parse(line) as { at: number; agent: string; command: string; result: string };
    const who = agents.find((a) => a.id === e.agent)?.name ?? "Agente sin permiso ya";
    return `${when(e.at)} · ${who} · ${COMMANDS[e.command] ?? e.command} · ${e.result === "ok" ? "hecho" : "no se pudo"}`;
  } catch { return line; }
}

/** Conectar agentes de IA: encender el acceso, dar permiso sobre el proyecto abierto, pausar, revocar y ver el registro. */
export function AgentsDialog() {
  const open = useAgentsDialog((s) => s.open);
  const setOpen = useAgentsDialog((s) => s.set);
  const projectId = useApp((s) => (s.screen === "editor" ? s.doc?.id ?? null : null));
  const projectName = useApp((s) => s.doc?.name ?? "");
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [name, setName] = useState("");
  const [canExport, setCanExport] = useState(false);
  const [canImport, setCanImport] = useState(false);
  const [paired, setPaired] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const refresh = useCallback(() => agentInvoke<AgentStatus>("agent_status").then(setStatus), []);

  useEffect(() => {
    if (!open || !agentsSupported()) return;
    setError(""); setPaired(null); box.current?.focus();
    void refresh().catch((e) => setError(String(e)));
    // El registro crece mientras un agente trabaja.
    const timer = window.setInterval(() => void refresh().catch(() => undefined), 3000);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { window.clearInterval(timer); window.removeEventListener("keydown", onKey); };
  }, [open, refresh, setOpen]);

  const run = async (work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError("");
    try { await work(); await refresh(); } catch (e) { setError(String(e)); }
    setBusy(false);
  };

  const sharing = !!status?.enabled && status.agents.some((a) => !a.paused && !expired(a));

  return (
    <>
      {status?.enabled && !open && (
        <button className="agents-indicator" data-testid="agents-indicator" data-sharing={sharing} onClick={() => setOpen(true)}>
          <span className="agents-dot" /> {sharing ? "Un agente puede editar la copia" : "Acceso de agentes encendido"}
        </button>
      )}
      {open && (
        <div className="modal-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="modal agents-dialog" role="dialog" aria-modal="true" aria-label="Agentes de IA" tabIndex={-1} ref={box} data-testid="agents-dialog">
            <div className="modal-head">
              <h2>Agentes de IA</h2>
              <button className="icon-btn sm" aria-label="Cerrar" onClick={() => setOpen(false)}><Icon name="x" size={16} /></button>
            </div>
            <div className="agents-body">
              <p className="agents-note">El agente nunca toca tu proyecto: al darle permiso se crea una copia, se abre y solo ahí puede leer, cambiar y borrar. No ve otros proyectos; solo crea archivos si le das una carpeta, sin pisar los que haya. El permiso dura 8 horas. Nada se abre a internet. Lo que el agente lea lo recibe su proveedor.</p>
              <label className="agents-switch">
                <input type="checkbox" data-testid="agents-enabled" checked={!!status?.enabled} disabled={!status || busy}
                  onChange={(e) => { const enabled = e.target.checked; void run(() => agentInvoke("agent_enable", { enabled })); }} />
                <span>Permitir agentes mientras la app esté abierta</span>
              </label>
              {status?.enabled && (
                <section>
                  <h3>Dar permiso</h3>
                  {projectId ? (
                    <form className="agents-pair" onSubmit={(e) => {
                      e.preventDefault();
                      void run(async () => {
                        const projectId = await openCopyFor(name.trim());
                        setPaired(await agentInvoke<string>("agent_pair", { name, projectId, export: canExport, import: canImport }));
                        setName("");
                      });
                    }}>
                      <input aria-label="Nombre del agente" placeholder="Nombre del agente" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
                      <label className="agents-switch">
                        <input type="checkbox" data-testid="agents-export" checked={canExport} onChange={(e) => setCanExport(e.target.checked)} />
                        <span>También exportar a una carpeta que elijas</span>
                      </label>
                      <label className="agents-switch">
                        <input type="checkbox" data-testid="agents-import" checked={canImport} onChange={(e) => setCanImport(e.target.checked)} />
                        <span>También traer archivos desde una carpeta que elijas</span>
                      </label>
                      <button className="btn primary" type="submit" disabled={busy || !name.trim()}>{isAgentCopy(projectId) ? "Permitir en" : "Crear copia de"} «{projectName}»{canExport || canImport ? " y elegir carpeta" : ""}</button>
                    </form>
                  ) : <p className="agents-note">Abre el proyecto que quieres compartir.</p>}
                </section>
              )}
              {status && paired && (
                <section>
                  <h3>Configuración para el agente</h3>
                  <p className="agents-note">Pégala en la configuración MCP del agente. No lleva contraseñas: la clave queda en el llavero del sistema.{!status.bridge && " Esta instalación no incluye el programa estudio-mcp."}</p>
                  <pre data-testid="agents-config">{clientConfig(status, paired)}</pre>
                  <button className="btn" onClick={() => void navigator.clipboard.writeText(clientConfig(status, paired)).then(() => useApp.getState().toast("Configuración copiada")).catch(() => setError("No se pudo copiar."))}>Copiar</button>
                </section>
              )}
              {!!status?.agents.length && (
                <section>
                  <h3>Con permiso</h3>
                  <ul className="agents-list">
                    {status.agents.map((a) => (
                      <li key={a.id} data-testid="agent-row">
                        <span><b>{a.name}</b><small>{a.projectId === projectId ? "Este proyecto" : "Otro proyecto"} · {expired(a) ? "venció" : a.paused ? "en pausa" : `vence ${when(a.expiresAt)}`}{a.exportDir ? ` · exporta a ${a.exportDir}` : ""}{a.importDir ? ` · importa de ${a.importDir}` : ""}</small></span>
                        <button className="btn" disabled={busy} onClick={() => void run(() => agentInvoke("agent_pause", { id: a.id, paused: !a.paused }))}>{a.paused ? "Reanudar" : "Pausar"}</button>
                        <button className="btn danger" disabled={busy} onClick={() => { if (paired === a.id) setPaired(null); void run(() => agentInvoke("agent_revoke", { id: a.id })); }}>Revocar</button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {!!status?.log.length && (
                <section>
                  <h3>Registro</h3>
                  <pre className="agents-log" data-testid="agents-log">{status.log.map((line) => logLine(line, status.agents)).join("\n")}</pre>
                </section>
              )}
              {error && <p className="agents-error" role="alert">{error}</p>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
