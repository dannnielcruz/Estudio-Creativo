import { extractLayers, insertLayers, remapPackage, type LayerPackage } from "@estudio/document";
import { selectedLayerIds, useApp } from "../store";
import { ensureAssets } from "../render";
import { materializeSources } from "../raster";
import { selectIds } from "../vectorActions";
import { dropClip } from "../clipboardOps";

/**
 * Portapapeles de capas (objetos completos, no píxeles). Foto y Vector comparten las capas del documento, así que
 * lo copiado en uno se pega en el otro y también en otra pestaña de proyecto.
 */
let pending: Promise<LayerPackage> | null = null;

/** Marca que va al portapapeles del sistema para que ⌘V no confunda estas capas con una imagen copiada antes. */
export const LAYERS_MARK = "estudio:capas";

export const hasLayerClip = () => pending !== null;
export const clearLayerClip = () => { pending = null; };

export function copyLayers(ids: string[]): boolean {
  const st = useApp.getState(); const doc = st.doc;
  if (!doc || !ids.length) return false;
  dropClip();
  pending = materializeSources(doc).then(() => extractLayers(doc, ids));
  try { void navigator.clipboard?.writeText(LAYERS_MARK).catch(() => {}); } catch { /* el portapapeles del sistema es opcional */ }
  st.toast(ids.length === 1 ? "Capa copiada." : `${ids.length} capas copiadas.`);
  return true;
}

/** Pega las capas encima de la pila y las deja seleccionadas. */
export async function pasteLayers(): Promise<boolean> {
  if (!pending) return false;
  const pkg = remapPackage(await pending);
  const st = useApp.getState();
  if (!st.doc || st.readOnly) return false;
  await ensureAssets(insertLayers(st.doc, pkg));
  st.commit("Pegar", (d) => insertLayers(d, pkg));
  const ids = pkg.layers.map((l) => l.id);
  if (useApp.getState().workspace === "vector") selectIds(ids); else useApp.getState().setLayerSel(ids);
  return true;
}

export const copySelectedLayers = () => copyLayers(selectedLayerIds(useApp.getState()));
