import { extractLayers, getMotion, insertLayers, remapPackage, withComp, type LayerAnim, type LayerPackage, type StudioDocument } from "@estudio/document";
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
/** Animación (Motion) de las capas copiadas, por composición y por el id que tenían. */
let anims: Record<string, Record<string, LayerAnim>> = {};

export function animsOf(doc: StudioDocument, ids: string[]) {
  return Object.fromEntries(getMotion(doc).comps.map((c) => [c.id, Object.fromEntries(ids.filter((id) => c.anims[id]).map((id) => [id, c.anims[id]]))]));
}

/** Da a las copias la animación de sus originales; padres y mates que también se copiaron apuntan a la copia. */
export function withAnims(doc: StudioDocument, from: Record<string, Record<string, LayerAnim>>, ids: Map<string, string>): StudioDocument {
  const has = (id: string) => doc.layers.some((l) => l.id === id);
  const ref = (id: string | null) => (id ? ids.get(id) ?? (has(id) ? id : null) : null);
  return getMotion(doc).comps.reduce((acc, comp) => {
    // En otro proyecto las composiciones tienen otros ids: entonces la animación va a la activa.
    const source = from[comp.id] ?? (comp.id === getMotion(doc).activeId && !getMotion(doc).comps.some((c) => from[c.id]) ? Object.values(from)[0] : undefined);
    const entries = Object.entries(source ?? {}).filter(([id]) => ids.has(id));
    if (!entries.length) return acc;
    return withComp(acc, comp.id, (c) => ({ ...c, anims: { ...c.anims, ...Object.fromEntries(entries.map(([id, a]) => {
      const matte = a.matte && ref(a.matte.layerId);
      return [ids.get(id)!, { ...structuredClone(a), parentId: ref(a.parentId), pathLayerId: ref(a.pathLayerId), matte: a.matte && matte ? { ...a.matte, layerId: matte } : undefined }];
    })) } }));
  }, doc);
}

/** Marca que va al portapapeles del sistema para que ⌘V no confunda estas capas con una imagen copiada antes. */
export const LAYERS_MARK = "estudio:capas";

export const hasLayerClip = () => pending !== null;
export const clearLayerClip = () => { pending = null; };

export function copyLayers(ids: string[]): boolean {
  const st = useApp.getState(); const doc = st.doc;
  if (!doc || !ids.length) return false;
  dropClip();
  anims = animsOf(doc, ids);
  pending = materializeSources(doc).then(() => extractLayers(doc, ids));
  try { void navigator.clipboard?.writeText(LAYERS_MARK).catch(() => {}); } catch { /* el portapapeles del sistema es opcional */ }
  st.toast(ids.length === 1 ? "Capa copiada." : `${ids.length} capas copiadas.`);
  return true;
}

/** Pega las capas encima de la pila y las deja seleccionadas. */
export async function pasteLayers(): Promise<boolean> {
  if (!pending) return false;
  const source = await pending;
  const pkg = remapPackage(source);
  const renamed = new Map(source.layers.map((l, i) => [l.id, pkg.layers[i].id]));
  const st = useApp.getState();
  if (!st.doc || st.readOnly) return false;
  await ensureAssets(insertLayers(st.doc, pkg));
  st.commit("Pegar", (d) => withAnims(insertLayers(d, pkg), anims, renamed));
  const ids = pkg.layers.map((l) => l.id);
  if (useApp.getState().workspace === "vector") selectIds(ids); else useApp.getState().setLayerSel(ids);
  return true;
}

export const copySelectedLayers = () => copyLayers(selectedLayerIds(useApp.getState()));
