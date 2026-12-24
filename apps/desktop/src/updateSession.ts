/** Lo que había abierto al instalar una actualización, para volver a abrirlo al arrancar (recovery/session.ts). */
import type { FileRef } from "./fileStore";
import type { WorkspaceId } from "./workspaces";

const KEY = "estudio.actualizando";
/** Pasado este plazo ya no se considera «volver de la actualización». */
const FRESH_MS = 15 * 60_000;

export interface UpdateSession { at: number; id: string; workspace: WorkspaceId; tabs: string[]; ref: FileRef | null }

export function rememberForUpdate(s: Omit<UpdateSession, "at">) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...s, at: Date.now() } satisfies UpdateSession)); } catch { /* noop */ }
}
export function forgetUpdate() {
  try { localStorage.removeItem(KEY); } catch { /* noop */ }
}
/** Lee y borra: solo sirve una vez. */
export function takeUpdateSession(now = Date.now()): UpdateSession | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as UpdateSession | null;
    localStorage.removeItem(KEY);
    return s && now - s.at < FRESH_MS ? s : null;
  } catch { return null; }
}
