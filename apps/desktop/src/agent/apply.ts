/**
 * Une los comandos de agentes (ADR 0075) con el documento activo y su historial. Todavía nada externo lo llama:
 * el puente y los permisos llegan después.
 */
import { CommandSession, type CommandError, type CommandResponse } from "@estudio/commands";
import type { History, HistoryAuthor, StudioDocument } from "@estudio/document";

/** Una sesión por proyecto, aunque se cierre y se vuelva a abrir. */
const sessions = new Map<string, CommandSession>();

function sessionFor(doc: StudioDocument): CommandSession {
  let session = sessions.get(doc.id);
  if (!session) sessions.set(doc.id, (session = new CommandSession(Date.now())));
  return session;
}

export const agentRevision = (doc: StudioDocument): number => sessionFor(doc).observe(doc);

export interface AgentApply {
  response: CommandResponse;
  /** Solo si hubo cambios: el documento que la app tiene que mostrar (ya está en el historial). */
  doc?: StudioDocument;
  label?: string;
}

export function applyAgentRequest(o: {
  doc: StudioDocument | null;
  history: History<StudioDocument> | null;
  /** Gesto abierto, proyecto de solo lectura o ventana espejo. */
  busy: boolean;
  input: unknown;
  author: HistoryAuthor;
}): AgentApply {
  const { doc, history } = o;
  const refuse = (error: CommandError): AgentApply => ({ response: { status: "error", error } });
  if (!doc || !history) return refuse({ code: "project_not_found", message: "No hay ningún proyecto abierto." });
  // Con un cambio a medias (arrastrando, escribiendo) el del agente se mezclaría con él en el historial.
  if (o.busy || history.current !== doc) {
    return refuse({ code: "not_available", message: "La app está a mitad de un cambio o el proyecto no admite edición. Vuelve a intentarlo." });
  }
  const { response, commit } = sessionFor(doc).run(doc, o.input, o.author);
  if (!commit) return { response };
  history.push(commit.doc, commit.label, commit.author);
  return { response, doc: commit.doc, label: commit.label };
}
