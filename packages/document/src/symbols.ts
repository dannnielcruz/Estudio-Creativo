import { uid } from "./ids";
import { boundsOf, transformSubpaths, type Box } from "./path";
import type { Layer, PathLayer, StudioDocument } from "./types";

/**
 * Símbolos de Vector (ADR 0052). Un símbolo guarda un dibujo maestro; cada instancia es un grupo de trazados
 * normales (se dibujan, exportan e imprimen sin código especial) marcados con `symbol`. Al redefinir el símbolo
 * desde una instancia, todas las demás se vuelven a generar conservando su posición y su escala.
 * Una instancia solo se puede mover y escalar: si se gira o se deforma, hay que separarla antes de redefinir.
 */
export interface SymbolDef {
  id: string;
  name: string;
  /** tamaño del dibujo maestro (caja de la geometría, sin grosor de trazo) */
  width: number;
  height: number;
  /** capas del maestro, con la esquina superior izquierda del conjunto en (0, 0) */
  layers: PathLayer[];
}

const isPath = (l: Layer): l is PathLayer => l.kind === "path";
export const symbolsOf = (doc: StudioDocument): SymbolDef[] => doc.symbols ?? [];
export const getSymbol = (doc: StudioDocument, id: string): SymbolDef | undefined => doc.symbols?.find((s) => s.id === id);

/** Caja de la geometría (sin trazo) de un conjunto de trazados. */
export function geomBox(layers: PathLayer[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of layers) {
    const b = boundsOf(l.subpaths);
    if (!l.subpaths.length || (!b.width && !b.height && !l.subpaths.some((s) => s.nodes.length))) continue;
    x0 = Math.min(x0, l.x + b.x); y0 = Math.min(y0, l.y + b.y); x1 = Math.max(x1, l.x + b.x + b.width); y1 = Math.max(y1, l.y + b.y + b.height);
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : { x: 0, y: 0, width: 0, height: 0 };
}

/** Capas de una instancia, en orden de pila. */
export const instanceLayers = (doc: StudioDocument, groupId: string): PathLayer[] => doc.layers.filter((l): l is PathLayer => isPath(l) && l.groupId === groupId && !!l.symbol);

/** Grupos de instancia de un símbolo. */
export function instanceGroups(doc: StudioDocument, symbolId: string): string[] {
  const out: string[] = [];
  for (const l of doc.layers) if (isPath(l) && l.symbol?.id === symbolId && l.groupId && !out.includes(l.groupId)) out.push(l.groupId);
  return out;
}

/** Grupo de instancia al que pertenece una capa (si es una instancia). */
export const instanceOf = (doc: StudioDocument, layerId: string): { groupId: string; symbolId: string } | null => {
  const l = doc.layers.find((x) => x.id === layerId);
  return l && isPath(l) && l.symbol && l.groupId ? { groupId: l.groupId, symbolId: l.symbol.id } : null;
};

/** Copias de las capas del maestro puestas en `box` (esquina) con la escala dada. */
function stamp(def: SymbolDef, x: number, y: number, sx: number, sy: number, groupId: string): PathLayer[] {
  return def.layers.map((m) => {
    const abs = transformSubpaths(m.subpaths, [1, 0, 0, 1, m.x, m.y]);
    const t = transformSubpaths(abs, [sx, 0, 0, sy, x, y]);
    const b = boundsOf(t);
    const det = Math.sqrt(Math.abs(sx * sy)) || 1;
    return { ...structuredClone(m), id: uid("layer"), x: b.x, y: b.y, subpaths: transformSubpaths(t, [1, 0, 0, 1, -b.x, -b.y]), strokeWidth: m.strokeWidth * det, groupId, symbol: { id: def.id, w: def.width, h: def.height } };
  });
}

/** Crea un símbolo con los trazados indicados; esos mismos trazados pasan a ser su primera instancia. */
export function createSymbol(doc: StudioDocument, ids: string[], name = "Símbolo"): { doc: StudioDocument; symbolId: string | null; groupId: string | null } {
  const set = new Set(ids);
  const members = doc.layers.filter((l): l is PathLayer => set.has(l.id) && isPath(l));
  if (!members.length) return { doc, symbolId: null, groupId: null };
  const box = geomBox(members), symbolId = uid("symbol"), groupId = uid("group");
  const layers = members.map((m) => ({ ...structuredClone(m), id: uid("layer"), x: m.x - box.x, y: m.y - box.y, groupId: null, symbol: undefined }));
  const def: SymbolDef = { id: symbolId, name: name.trim() || "Símbolo", width: box.width, height: box.height, layers: layers.map((l) => { const { symbol: _s, ...r } = l; return r as PathLayer; }) };
  const mset = new Set(members.map((m) => m.id));
  return {
    doc: { ...doc, symbols: [...symbolsOf(doc), def], layers: doc.layers.map((l) => (mset.has(l.id) ? { ...l, groupId, symbol: { id: symbolId, w: def.width, h: def.height } } as PathLayer : l)), updatedAt: Date.now() },
    symbolId, groupId,
  };
}

/** Pone una instancia nueva del símbolo con su esquina superior izquierda en (x, y), encima de `aboveId`. */
export function insertInstance(doc: StudioDocument, symbolId: string, x: number, y: number, aboveId?: string | null): { doc: StudioDocument; groupId: string | null; ids: string[] } {
  const def = getSymbol(doc, symbolId); if (!def) return { doc, groupId: null, ids: [] };
  const groupId = uid("group"), layers = stamp(def, x, y, 1, 1, groupId);
  const at = aboveId ? doc.layers.findIndex((l) => l.id === aboveId) : -1;
  const idx = at >= 0 ? at + 1 : doc.layers.length;
  const next = [...doc.layers]; next.splice(idx, 0, ...layers);
  return { doc: { ...doc, layers: next, updatedAt: Date.now() }, groupId, ids: layers.map((l) => l.id) };
}

/** Vuelve a generar una instancia desde el maestro actual, en su caja y con su escala. */
function regenerate(doc: StudioDocument, def: SymbolDef, groupId: string): StudioDocument {
  const old = instanceLayers(doc, groupId); if (!old.length) return doc;
  const basis = old[0].symbol!, box = geomBox(old);
  const sx = basis.w > 1e-6 ? box.width / basis.w : 1, sy = basis.h > 1e-6 ? box.height / basis.h : 1;
  const first = old[0];
  const fresh = stamp(def, box.x, box.y, sx || 1, sy || 1, groupId).map((l) => ({ ...l, visible: first.visible, locked: first.locked, opacity: first.opacity, blendMode: first.blendMode }));
  const at = doc.layers.findIndex((l) => l.id === first.id), drop = new Set(old.map((l) => l.id));
  const rest = doc.layers.filter((l) => !drop.has(l.id));
  const insertAt = Math.max(0, at - doc.layers.slice(0, at).filter((l) => drop.has(l.id)).length);
  rest.splice(insertAt, 0, ...fresh);
  return { ...doc, layers: rest };
}

/** El dibujo de la instancia pasa a ser el maestro, y las demás instancias se actualizan. */
export function redefineSymbol(doc: StudioDocument, groupId: string): { doc: StudioDocument; updated: number } {
  const members = instanceLayers(doc, groupId); if (!members.length) return { doc, updated: 0 };
  const symbolId = members[0].symbol!.id, old = getSymbol(doc, symbolId); if (!old) return { doc, updated: 0 };
  const box = geomBox(members);
  const layers = members.map((m) => { const { symbol: _s, ...r } = { ...structuredClone(m), id: uid("layer"), x: m.x - box.x, y: m.y - box.y, groupId: null } as PathLayer; return r as PathLayer; });
  const def: SymbolDef = { ...old, width: box.width, height: box.height, layers };
  // la instancia editada queda a escala 1 respecto al nuevo maestro
  let d: StudioDocument = { ...doc, symbols: symbolsOf(doc).map((s) => (s.id === symbolId ? def : s)), layers: doc.layers.map((l) => (isPath(l) && l.groupId === groupId && l.symbol ? { ...l, symbol: { id: symbolId, w: def.width, h: def.height } } : l)) };
  let updated = 0;
  for (const g of instanceGroups(d, symbolId)) { if (g === groupId) continue; d = regenerate(d, def, g); updated++; }
  return { doc: { ...d, updatedAt: Date.now() }, updated };
}

/** Quita la marca de instancia: los trazados siguen agrupados pero ya no dependen del símbolo. */
export function detachSymbolInstance(doc: StudioDocument, groupId: string): StudioDocument {
  return { ...doc, layers: doc.layers.map((l) => { if (isPath(l) && l.groupId === groupId && l.symbol) { const { symbol: _s, ...r } = l; return r as PathLayer; } return l; }), updatedAt: Date.now() };
}

/** Borra el símbolo; sus instancias se quedan como dibujo normal. */
export function deleteSymbol(doc: StudioDocument, symbolId: string): StudioDocument {
  const next: SymbolDef[] = symbolsOf(doc).filter((s) => s.id !== symbolId);
  const layers = doc.layers.map((l) => { if (isPath(l) && l.symbol?.id === symbolId) { const { symbol: _s, ...r } = l; return r as PathLayer; } return l; });
  const out: StudioDocument = { ...doc, layers, updatedAt: Date.now() };
  if (next.length) out.symbols = next; else delete out.symbols;
  return out;
}

export function renameSymbol(doc: StudioDocument, symbolId: string, name: string): StudioDocument {
  return { ...doc, symbols: symbolsOf(doc).map((s) => (s.id === symbolId ? { ...s, name: name.trim() || s.name } : s)), updatedAt: Date.now() };
}
