import { create } from "zustand";
import { addAsset, updateLayer, type RasterLayer } from "@estudio/document";
import { commitFull } from "./raster";
import { createCanvas, getBitmap, renderLayers } from "./render";
import { maskInto } from "./selectionOps";
import { blockSmart } from "./smartOps";
import { useApp } from "./store";

/** Patrones de Foto (mosaicos que se repiten). Se guardan en este equipo, como los preajustes. */
export interface Pattern { id: string; name: string; url?: string }
export const MAX_PATTERN = 512;
const KEY = "estudio.patterns";

const BUILTIN: (Pattern & { size: number; draw(c: CanvasRenderingContext2D, n: number): void })[] = [
  { id: "cuadros", name: "Cuadros", size: 32, draw: (c, n) => { c.fillStyle = "#fff"; c.fillRect(0, 0, n, n); c.fillStyle = "#222"; c.fillRect(0, 0, n / 2, n / 2); c.fillRect(n / 2, n / 2, n / 2, n / 2); } },
  { id: "puntos", name: "Puntos", size: 24, draw: (c, n) => { c.fillStyle = "#222"; c.beginPath(); c.arc(n / 2, n / 2, n / 5, 0, Math.PI * 2); c.fill(); } },
  { id: "diagonal", name: "Rayas diagonales", size: 24, draw: (c, n) => { c.strokeStyle = "#222"; c.lineWidth = n / 6; c.beginPath(); for (const o of [-n, 0, n]) { c.moveTo(o, n); c.lineTo(o + n, 0); } c.stroke(); } },
];

const saved = (): Pattern[] => {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((p) => p && typeof p.id === "string" && typeof p.url === "string" && p.url.startsWith("data:image/")) : [];
  } catch { return []; }
};

export const usePatterns = create<{ own: Pattern[]; current: string; pick(id: string): void }>((set) => ({
  own: saved(), current: "cuadros", pick: (current) => set({ current }),
}));
export const allPatterns = (own: Pattern[]): Pattern[] => [...BUILTIN, ...own];

const tiles = new Map<string, HTMLCanvasElement | HTMLImageElement>();
function tileOf(id: string): HTMLCanvasElement | HTMLImageElement | null {
  const hit = tiles.get(id);
  if (hit) return hit;
  const b = BUILTIN.find((p) => p.id === id);
  if (b) { const c = createCanvas(b.size, b.size); b.draw(c.getContext("2d")!, b.size); tiles.set(id, c); return c; }
  const p = usePatterns.getState().own.find((x) => x.id === id);
  if (!p?.url) return null;
  const img = new Image(); img.src = p.url; tiles.set(id, img);
  return img.complete && img.width ? img : null;
}
// Los patrones guardados se descodifican al arrancar para que estén listos al pintar.
if (typeof Image !== "undefined") for (const p of saved()) tileOf(p.id);

/** Lienzo del tamaño de la capa cubierto por el patrón elegido, anclado a la esquina del documento. */
export function patternSheet(layer: RasterLayer): HTMLCanvasElement | null {
  const tile = tileOf(usePatterns.getState().current);
  if (!tile) { useApp.getState().toast("Elige un patrón.", "info"); return null; }
  const out = createCanvas(layer.width, layer.height); const ctx = out.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = ctx.createPattern(tile, "repeat")!;
  ctx.translate(-layer.x, -layer.y);
  ctx.fillRect(layer.x, layer.y, layer.width, layer.height);
  return out;
}

/** Guarda como patrón lo que se ve dentro de la selección (o todo el lienzo), a un máximo de 512 px. */
export function definePattern() {
  const st = useApp.getState(); const doc = st.doc; if (!doc) return;
  const full = createCanvas(doc.width, doc.height);
  renderLayers(full.getContext("2d")!, doc);
  const sel = st.selection ?? { x: 0, y: 0, width: doc.width, height: doc.height };
  const x = Math.max(0, Math.floor(sel.x)), y = Math.max(0, Math.floor(sel.y));
  const w = Math.min(doc.width, Math.ceil(sel.x + sel.width)) - x, h = Math.min(doc.height, Math.ceil(sel.y + sel.height)) - y;
  if (w < 2 || h < 2) { st.toast("Selecciona una zona más grande.", "info"); return; }
  const k = Math.min(1, MAX_PATTERN / Math.max(w, h));
  const tile = createCanvas(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k)));
  tile.getContext("2d")!.drawImage(full, x, y, w, h, 0, 0, tile.width, tile.height);
  const own = usePatterns.getState().own;
  const p: Pattern = { id: "p" + Date.now().toString(36), name: `Patrón ${own.length + 1}`, url: tile.toDataURL("image/png") };
  try { localStorage.setItem(KEY, JSON.stringify([...own, p])); }
  catch { st.toast("No queda espacio para guardar más patrones en este equipo.", "error"); return; }
  tiles.set(p.id, tile);
  usePatterns.setState({ own: [...own, p], current: p.id });
  st.toast(`${p.name} guardado.`, "info");
}

/** Rellena la capa de pintura activa (o la selección) con el patrón elegido. */
export function fillWithPattern() {
  const st = useApp.getState();
  const layer = st.doc?.layers.find((l) => l.id === st.activeLayerId);
  if (layer?.kind !== "raster" || layer.adjustsBelow) { st.toast("Elige una capa de pintura.", "info"); return; }
  if (layer.locked) { st.toast("La capa está bloqueada.", "error"); return; }
  if (blockSmart(layer)) return;
  const sheet = patternSheet(layer); if (!sheet) return;
  const sctx = sheet.getContext("2d")!;
  sctx.setTransform(1, 0, 0, 1, 0, 0);
  if (st.selMask) maskInto(sctx, st.selMask, layer.x, layer.y);
  else if (st.selection) {
    sctx.globalCompositeOperation = "destination-in";
    sctx.fillRect(st.selection.x - layer.x, st.selection.y - layer.y, st.selection.width, st.selection.height);
  }
  const work = createCanvas(layer.width, layer.height); const ctx = work.getContext("2d")!;
  const base = getBitmap(layer.assetId);
  if (base) ctx.drawImage(base, 0, 0, layer.width, layer.height);
  if (layer.alphaLock) ctx.globalCompositeOperation = "source-atop";
  ctx.drawImage(sheet, 0, 0);
  const asset = commitFull(layer.assetId, work);
  st.commit("Rellenar con patrón", (d) => updateLayer(addAsset(d, asset), layer.id, { assetId: asset.id } as Partial<RasterLayer>));
}
