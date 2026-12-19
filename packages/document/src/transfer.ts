/**
 * Copiar capas entre proyectos distintos (ADR 0056, bloque B). Es copiar elementos, no unir proyectos:
 * la capa llega con sus medios, su grupo y su símbolo, con ids nuevos para no chocar con los del destino.
 */
import { uid } from "./ids";
import type { Asset, Layer, LayerGroup, StudioDocument } from "./types";
import type { SymbolDef } from "./symbols";

export interface LayerPackage {
  layers: Layer[];
  assets: Record<string, Asset>;
  groups: LayerGroup[];
  symbols: SymbolDef[];
  from: { docId: string; name: string; width: number; height: number };
}

/** Reúne las capas indicadas (en el orden de la pila) con todo lo que necesitan. Los medios deben tener `src` (materializar antes). */
export function extractLayers(doc: StudioDocument, ids: string[]): LayerPackage {
  const want = new Set(ids);
  const layers = doc.layers.filter((l) => want.has(l.id));
  const assets: Record<string, Asset> = {};
  for (const l of layers) {
    const a: (string | null | undefined)[] = [l.kind === "raster" ? l.assetId : undefined, l.mask?.assetId];
    for (const id of a) if (id && doc.assets[id]) assets[id] = doc.assets[id];
  }
  const gids = new Set(layers.map((l) => l.groupId).filter((g): g is string => !!g));
  const groups = (doc.groups ?? []).filter((g) => gids.has(g.id));
  const sids = new Set(layers.map((l) => (l as { symbol?: { id: string } }).symbol?.id).filter((s): s is string => !!s));
  const symbols = (doc.symbols ?? []).filter((s) => sids.has(s.id));
  return { layers, assets, groups, symbols, from: { docId: doc.id, name: doc.name, width: doc.width, height: doc.height } };
}

/** Da ids nuevos a capas, medios y grupos (se hace una sola vez, antes de decodificar e insertar). */
export function remapPackage(pkg: LayerPackage): LayerPackage {
  const aMap = new Map<string, string>(), gMap = new Map<string, string>();
  const assets: Record<string, Asset> = {};
  for (const [id, a] of Object.entries(pkg.assets)) { const nid = uid("asset"); aMap.set(id, nid); assets[nid] = { ...a, id: nid }; }
  const groups = pkg.groups.map((g) => { const nid = uid("group"); gMap.set(g.id, nid); return { ...g, id: nid }; });
  const layers = pkg.layers.map((l) => {
    const c = { ...l, id: uid("layer") } as Layer;
    if (c.kind === "raster" && c.assetId && aMap.has(c.assetId)) c.assetId = aMap.get(c.assetId)!;
    if (c.mask && aMap.has(c.mask.assetId)) c.mask = { ...c.mask, assetId: aMap.get(c.mask.assetId)! };
    if (c.groupId) c.groupId = gMap.get(c.groupId);
    return c;
  });
  return { ...pkg, layers, assets, groups };
}

/** Añade un paquete ya remapeado encima de la pila. */
export function insertLayers(doc: StudioDocument, pkg: LayerPackage): StudioDocument {
  const symbols = [...(doc.symbols ?? [])];
  for (const s of pkg.symbols) if (!symbols.some((x) => x.id === s.id)) symbols.push(s);
  const out: StudioDocument = {
    ...doc,
    layers: [...doc.layers, ...pkg.layers],
    assets: { ...doc.assets, ...pkg.assets },
    updatedAt: Date.now(),
  };
  if (pkg.groups.length) out.groups = [...(doc.groups ?? []), ...pkg.groups];
  if (symbols.length) out.symbols = symbols;
  return out;
}
