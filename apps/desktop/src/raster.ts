/**
 * Versiones de capas de pintura con parches.
 *
 * Antes cada trazo guardaba un canvas completo nuevo (≈92 MB a 6000×4000) y un PNG completo; nada se liberaba.
 * Ahora cada trazo crea una *versión* inmutable = versión anterior + parche del rectángulo tocado:
 *  - el parche (pequeño) siempre se conserva mientras la versión esté en el historial;
 *  - el canvas completo es una caché con tope de memoria (LRU): si se expulsa, se reconstruye desde el
 *    ancestro más cercano que lo tenga, aplicando parches;
 *  - el PNG (`asset.src`) se genera de forma perezosa solo para lo que va a guardarse (`materializeSources`).
 */
import type { Asset, StudioDocument } from "@estudio/document";
import { layerAssetIds, newAsset } from "@estudio/document";
import { perfApi, record } from "./perf";

export interface Rect { x: number; y: number; width: number; height: number }

interface Version {
  id: string;
  w: number;
  h: number;
  /** Versión de la que parte; null = raíz (transparente, o decodificada desde `src`). */
  parent: Version | null;
  /** Si la raíz es una imagen ya decodificada (importada), su assetId para pedirla a render.ts. */
  parentBitmapId: string | null;
  rect: Rect | null;
  patch: HTMLCanvasElement | null;
  canvas: HTMLCanvasElement | null;
  asset: Asset;
}

const versions = new Map<string, Version>();
const lru = new Set<Version>(); // orden de inserción = antigüedad de uso
let pinned = new Set<string>();
let budgetBytes = 1024 * 1024 * 1024;

/** Resuelve el bitmap de una imagen decodificada (importada). La inyecta render.ts para evitar import circular. */
let decodedLookup: (id: string) => HTMLCanvasElement | undefined = () => undefined;
export function setDecodedLookup(fn: (id: string) => HTMLCanvasElement | undefined) { decodedLookup = fn; }

const bytes = (c: HTMLCanvasElement | { width: number; height: number }) => c.width * c.height * 4;

function mk(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

export function isVersion(assetId: string | null | undefined): boolean { return !!assetId && versions.has(assetId); }

function touch(v: Version) { lru.delete(v); lru.add(v); }

function cachedBytes() { let b = 0; for (const v of lru) if (v.canvas) b += bytes(v.canvas); return b; }

function evict() {
  let total = cachedBytes();
  if (total <= budgetBytes) return;
  const t0 = performance.now(); let freed = 0;
  for (const v of lru) {
    if (total <= budgetBytes) break;
    if (pinned.has(v.id) || !v.canvas) continue;
    // Solo se puede expulsar si es reconstruible (tiene parche, o es una versión ya codificada con src).
    if (!v.patch && !v.asset.src) continue;
    total -= bytes(v.canvas); freed++;
    v.canvas.width = 0; v.canvas.height = 0; // libera el backing store de inmediato
    v.canvas = null; lru.delete(v);
  }
  if (freed) record("raster:evict", performance.now() - t0, { freed });
}

/** Devuelve el canvas completo de una versión (reconstruyéndolo si fue expulsado). */
export function getVersionBitmap(assetId: string): HTMLCanvasElement | undefined {
  const v = versions.get(assetId);
  if (!v) return undefined;
  return materialize(v);
}

function materialize(v: Version): HTMLCanvasElement {
  if (v.canvas) { touch(v); return v.canvas; }
  const t0 = performance.now();
  // Subir hasta un ancestro con canvas (o una raíz) acumulando los parches a aplicar.
  const chain: Version[] = [];
  let cur: Version | null = v; let base: HTMLCanvasElement | undefined;
  while (cur) {
    if (cur.canvas) { base = cur.canvas; touch(cur); break; }
    chain.push(cur);
    if (!cur.parent) {
      base = cur.parentBitmapId ? decodedLookup(cur.parentBitmapId) : undefined;
      if (!cur.parentBitmapId && cur.asset.src) return restoreFromSource(v);
      break;
    }
    cur = cur.parent;
  }
  // Raíz codificada (colapsada): decodificar de forma síncrona no es posible; se devuelve lo que haya.
  const out = mk(v.w, v.h);
  const ctx = out.getContext("2d")!;
  if (base) ctx.drawImage(base, 0, 0, v.w, v.h);
  for (let i = chain.length - 1; i >= 0; i--) {
    const p = chain[i];
    if (p.patch && p.rect) { ctx.clearRect(p.rect.x, p.rect.y, p.rect.width, p.rect.height); ctx.drawImage(p.patch, p.rect.x, p.rect.y); }
  }
  v.canvas = out; touch(v); evict();
  record("raster:rebuild", performance.now() - t0, { patches: chain.length });
  return out;
}

const restoring = new Map<string, Promise<void>>();
let onRestored: () => void = () => {};
export function setOnRestored(fn: () => void) { onRestored = fn; }

/** Versión ya codificada y expulsada: se vuelve a decodificar desde su PNG (asíncrono). Mientras tanto, lienzo vacío. */
function restoreFromSource(v: Version): HTMLCanvasElement {
  if (!restoring.has(v.id)) {
    const img = new Image();
    restoring.set(v.id, new Promise<void>((resolve) => {
      img.onload = () => {
        const c = mk(v.w, v.h); c.getContext("2d")!.drawImage(img, 0, 0, v.w, v.h);
        v.canvas = c; touch(v); evict(); restoring.delete(v.id); resolve(); onRestored();
      };
      img.onerror = () => { restoring.delete(v.id); resolve(); };
      img.src = v.asset.src;
    }));
  }
  return mk(v.w, v.h);
}

/**
 * Registra el resultado de un trazo/edición. `result` es el canvas completo ya compuesto (pasa a ser propiedad de la
 * versión); `rect` es la zona modificada (coordenadas del canvas). Devuelve el Asset a poner en la capa (src vacío: perezoso).
 */
export function commitVersion(parentAssetId: string | null, result: HTMLCanvasElement, rect: Rect): Asset {
  const t0 = performance.now();
  const r: Rect = {
    x: Math.max(0, Math.floor(rect.x)), y: Math.max(0, Math.floor(rect.y)),
    width: 0, height: 0,
  };
  r.width = Math.max(1, Math.min(result.width, Math.ceil(rect.x + rect.width)) - r.x);
  r.height = Math.max(1, Math.min(result.height, Math.ceil(rect.y + rect.height)) - r.y);
  const patch = mk(r.width, r.height);
  patch.getContext("2d")!.drawImage(result, r.x, r.y, r.width, r.height, 0, 0, r.width, r.height);
  const asset = newAsset("", result.width, result.height);
  const parent = parentAssetId ? versions.get(parentAssetId) ?? null : null;
  const v: Version = {
    id: asset.id, w: result.width, h: result.height, parent,
    parentBitmapId: parent || !parentAssetId ? null : parentAssetId,
    rect: r, patch, canvas: result, asset,
  };
  versions.set(asset.id, v);
  touch(v); evict();
  record("raster:commit", performance.now() - t0);
  return asset;
}

/** Versión nueva con el canvas completo sin parche (p. ej. una edición que afecta todo): se codifica al guardar. */
export function commitFull(parentAssetId: string | null, result: HTMLCanvasElement): Asset {
  return commitVersion(parentAssetId, result, { x: 0, y: 0, width: result.width, height: result.height });
}

/** Ids de assets que no deben expulsarse de la caché (los que muestra el documento actual). */
export function setPinned(ids: Iterable<string>) { pinned = new Set(ids); }

export function setBudgetMB(mb: number) { budgetBytes = mb * 1024 * 1024; evict(); }

/** Libera versiones que ningún estado del historial usa. `referenced` = assetIds de capas en todos los estados. */
export function collect(referenced: Set<string>): { versions: number; neededDecoded: Set<string> } {
  let dropped = 0;
  for (const [id, v] of versions) {
    if (referenced.has(id)) continue;
    versions.delete(id); dropped++;
    // Un ancestro de una versión viva se reconstruye por referencia de objeto; su canvas puede liberarse ya.
    if (v.canvas && !pinned.has(id)) { v.canvas.width = 0; v.canvas.height = 0; v.canvas = null; }
    lru.delete(v);
  }
  // Imágenes decodificadas que siguen haciendo falta como raíz de alguna versión viva.
  const neededDecoded = new Set<string>();
  for (const v of versions.values()) {
    let c: Version | null = v;
    while (c) { if (c.parentBitmapId) neededDecoded.add(c.parentBitmapId); c = c.parent; }
  }
  return { versions: dropped, neededDecoded };
}

function canvasToDataURL(c: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve, reject) => {
    c.toBlob((b) => {
      if (!b) return reject(new Error("No se pudo codificar la capa"));
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result as string);
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(b);
    }, "image/png");
  });
}

/**
 * Llena `asset.src` (PNG) de los assets de capas de pintura que aún no lo tienen. Idempotente y barato si no hay
 * nada nuevo: solo se codifican las capas que cambiaron desde el último guardado.
 * Debe llamarse antes de serializar el documento (autoguardado, Guardar, exportar `.estudio`).
 */
export async function materializeSources(doc: StudioDocument): Promise<void> {
  const todo: Version[] = [];
  const seen = new Set<string>();
  for (const id of [...doc.layers.flatMap(layerAssetIds), ...(doc.channels ?? []).map((c) => c.assetId)]) {
    if (seen.has(id)) continue;
    seen.add(id);
    const v = versions.get(id);
    if (v && !v.asset.src) todo.push(v);
  }
  for (const v of todo) {
    const t0 = performance.now();
    const canvas = materialize(v);
    v.asset.src = await canvasToDataURL(canvas);
    // Ya es autosuficiente: se corta la cadena (libera parches y ancestros) y puede expulsarse sin riesgo.
    v.parent = null; v.parentBitmapId = null; v.patch = null; v.rect = null;
    record("raster:encode", performance.now() - t0);
  }
}

/** Asset sin src pendiente de codificar (para pruebas). */
export function pendingEncodes(doc: StudioDocument): number {
  let n = 0;
  for (const id of [...doc.layers.flatMap(layerAssetIds), ...(doc.channels ?? []).map((c) => c.assetId)]) if (versions.get(id) && !versions.get(id)!.asset.src) n++;
  return n;
}

perfApi.rasterStats = () => {
  let patchBytes = 0, cached = 0, cachedBytesN = 0;
  for (const v of versions.values()) if (v.patch) patchBytes += bytes(v.patch);
  for (const v of lru) if (v.canvas) { cached++; cachedBytesN += bytes(v.canvas); }
  return { versions: versions.size, cached, cachedBytes: cachedBytesN, patchBytes };
};
perfApi.setBudgetMB = setBudgetMB;

/** Mientras se pinta un trazo no se autoguarda (el guardado codificaría capas a medio editar y competiría por la CPU). */
export const paintState = { active: false };
