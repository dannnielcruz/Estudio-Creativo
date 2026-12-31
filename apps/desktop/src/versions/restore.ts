import { uid } from "@estudio/document";
import { useApp, isMirror } from "../store";
import { ensureAssets } from "../render";
import { ensureFonts } from "../projectFonts";
import { hydrateMedia } from "../video/mediaStore";
import { createVersion, loadVersion, type VersionInfo } from "./store";

export const versionName = (v: Pick<VersionInfo, "kind" | "label">) =>
  v.label || { auto: "Automática", manual: "Guardada por ti", save: "Al guardar", open: "Al abrir", restore: "Antes de restaurar" }[v.kind];

/**
 * Vuelve el proyecto abierto a como estaba. Primero guarda lo actual como versión (si no se puede, no hace nada)
 * y el cambio entra en el historial de deshacer.
 */
export async function restoreVersion(id: string): Promise<void> {
  const st = useApp.getState(); const cur = st.doc;
  if (!cur) return;
  if (st.readOnly || isMirror()) throw new Error("Este proyecto está abierto solo para ver: usa «Abrir como copia».");
  const old = await loadVersion(id);
  if (old.id !== cur.id) throw new Error("Esa versión es de otro proyecto.");
  try { await createVersion(cur, "restore"); }
  catch { throw new Error("No hay espacio para guardar la versión actual, así que no se restauró nada. Usa «Abrir como copia» o libera espacio."); }
  await ensureAssets(old);
  await ensureFonts(old);
  await hydrateMedia(old.timeline.media);
  if (useApp.getState().doc?.id !== cur.id) throw new Error("Cambiaste de proyecto: no se restauró nada.");
  useApp.setState({ selection: null, selMask: null, cropRect: null, layerSel: [], editTarget: "layer" });
  // Los comentarios y la organización son de ahora: restaurar el diseño no los rebobina.
  useApp.getState().commit("Restaurar versión", (d) => ({ ...old, name: d.name, review: d.review, info: d.info }));
}

/** Abre la versión como un proyecto aparte; el actual no se toca. */
export async function openVersionCopy(id: string, at: number): Promise<void> {
  const old = await loadVersion(id);
  await hydrateMedia(old.timeline.media);
  const when = new Date(at).toLocaleDateString("es-MX", { day: "numeric", month: "short" });
  await useApp.getState().openDocument({ ...old, id: uid("doc"), name: `${old.name} (versión del ${when})` });
}
