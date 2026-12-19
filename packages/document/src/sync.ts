/**
 * Sincronía de documento entre ventanas (ADR 0056).
 *
 * El documento es inmutable: lo que no cambió conserva su referencia, así que la diferencia entre dos
 * estados se calcula comparando referencias (barato) y viaja como un parche pequeño:
 *  - `layers`: orden completo por id + solo las capas nuevas o cambiadas (fusión por capa);
 *  - `assets`: solo los medios nuevos o cambiados, y los quitados;
 *  - `set` / `unset`: el resto de campos de primer nivel (ui, timeline, guides…) se reemplazan enteros.
 * Dos ventanas que editan capas o rebanadas distintas no se pisan; si tocan la misma, gana la última.
 */
import type { Asset, Layer, StudioDocument } from "./types";

export interface DocPatch {
  layers?: { order: string[]; upsert: Layer[] };
  assets?: { upsert: Record<string, Asset>; remove: string[] };
  set?: Record<string, unknown>;
  unset?: string[];
}

const SPECIAL = new Set(["layers", "assets"]);

export function isEmptyPatch(p: DocPatch): boolean {
  return !p.layers && !p.assets && !p.set && !p.unset;
}

/** Diferencia `prev` → `next`. Devuelve `{}` si no hay cambios. */
export function diffDocs(prev: StudioDocument, next: StudioDocument): DocPatch {
  const patch: DocPatch = {};
  if (prev === next) return patch;
  // capas
  const prevById = new Map(prev.layers.map((l) => [l.id, l]));
  const sameOrder = prev.layers.length === next.layers.length && prev.layers.every((l, i) => l.id === next.layers[i].id);
  const upsert = next.layers.filter((l) => prevById.get(l.id) !== l);
  if (!sameOrder || upsert.length) patch.layers = { order: next.layers.map((l) => l.id), upsert };
  // medios
  const aUp: Record<string, Asset> = {}; const aRm: string[] = [];
  for (const [id, a] of Object.entries(next.assets)) if (prev.assets[id] !== a) aUp[id] = a;
  for (const id of Object.keys(prev.assets)) if (!(id in next.assets)) aRm.push(id);
  if (Object.keys(aUp).length || aRm.length) patch.assets = { upsert: aUp, remove: aRm };
  // resto de campos
  const set: Record<string, unknown> = {}; const unset: string[] = [];
  const p = prev as unknown as Record<string, unknown>, n = next as unknown as Record<string, unknown>;
  for (const k of Object.keys(n)) if (!SPECIAL.has(k) && p[k] !== n[k]) { if (n[k] === undefined) unset.push(k); else set[k] = n[k]; }
  for (const k of Object.keys(p)) if (!SPECIAL.has(k) && !(k in n)) unset.push(k);
  if (Object.keys(set).length) patch.set = set;
  if (unset.length) patch.unset = unset;
  return patch;
}

/** Aplica un parche sobre el documento actual (que puede haber cambiado en otras capas desde la base del parche). */
export function applyPatch(doc: StudioDocument, patch: DocPatch): StudioDocument {
  if (isEmptyPatch(patch)) return doc;
  const out: Record<string, unknown> = { ...(doc as unknown as Record<string, unknown>) };
  if (patch.layers) {
    const byId = new Map(doc.layers.map((l) => [l.id, l]));
    for (const l of patch.layers.upsert) byId.set(l.id, l);
    out.layers = patch.layers.order.filter((id) => byId.has(id)).map((id) => byId.get(id)!);
  }
  if (patch.assets) {
    const assets = { ...doc.assets, ...patch.assets.upsert };
    for (const id of patch.assets.remove) delete assets[id];
    out.assets = assets;
  }
  if (patch.set) Object.assign(out, patch.set);
  if (patch.unset) for (const k of patch.unset) delete out[k];
  return out as unknown as StudioDocument;
}

/** Ids de medios que el parche trae y cuya fuente (`src`) aún no está codificada. */
export function patchAssetIds(patch: DocPatch): string[] { return patch.assets ? Object.keys(patch.assets.upsert) : []; }
