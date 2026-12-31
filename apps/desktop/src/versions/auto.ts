/**
 * Cuándo se crea una versión sola: al abrir un proyecto, al autoguardar si pasaron 10 minutos desde la anterior
 * y cada vez que la persona pulsa Guardar.
 */
import type { StudioDocument } from "@estudio/document";
import { useApp, isMirror } from "../store";
import { createVersion, listVersions, type VersionKind } from "./store";

export const AUTO_EVERY = 10 * 60_000;
const lastAt = new Map<string, number>();
let warned = false;

/** Guarda una versión sin molestar: si falla, avisa una sola vez y el proyecto sigue igual. */
export async function snapshot(doc: StudioDocument, kind: VersionKind) {
  lastAt.set(doc.id, Date.now());
  try { await createVersion(doc, kind); }
  catch {
    if (warned) return;
    warned = true;
    useApp.getState().toast("No se pudo guardar el historial de versiones: revisa el espacio libre.", "error");
  }
}

/** Tras un Guardar correcto. */
export function versionOnSave() {
  const { doc, readOnly } = useApp.getState();
  if (doc && !readOnly && !isMirror()) void snapshot(doc, "save");
}

let started = false;
export function startVersions() {
  if (started) return;
  started = true;
  useApp.subscribe((s, prev) => {
    const { doc, readOnly } = s;
    if (!doc || readOnly || isMirror()) return;
    // Recién abierto (no es un proyecto nuevo, que aún no tiene nada que recordar).
    if (doc.id !== prev.doc?.id) { if (!s.dirty) void snapshot(doc, "open"); return; }
    if (s.saveStatus !== "saved" || prev.saveStatus === "saved") return;
    const last = lastAt.get(doc.id);
    if (last !== undefined) { if (Date.now() - last >= AUTO_EVERY) void snapshot(doc, "auto"); return; }
    lastAt.set(doc.id, Date.now());
    void listVersions(doc.id).then((list) => {
      if (!list.length || Date.now() - list[0].at >= AUTO_EVERY) void snapshot(doc, "auto");
      else lastAt.set(doc.id, list[0].at);
    }).catch(() => undefined);
  });
}
