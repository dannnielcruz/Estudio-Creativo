/** Dónde sigue húmeda cada capa. Vive solo mientras la app está abierta: la pintura «seca» en unos segundos. */
import type { Box } from "./surface";

export const DRY_MS = 30_000;
const CELL = 8;
const layers = new Map<string, Map<number, number>>();
const key = (cx: number, cy: number) => cy * 100_000 + cx;

/** Marca como recién mojada la celda que contiene (x, y). */
export function markWet(layer: string, x: number, y: number, now: number) {
  let m = layers.get(layer);
  if (!m) layers.set(layer, (m = new Map()));
  m.set(key(Math.floor(x / CELL), Math.floor(y / CELL)), now);
}

/** 1 = recién pintado, 0 = seco. */
export function wetness(layer: string, x: number, y: number, now: number): number {
  const at = layers.get(layer)?.get(key(Math.floor(x / CELL), Math.floor(y / CELL)));
  return at === undefined ? 0 : Math.max(0, 1 - (now - at) / DRY_MS);
}

export function markBox(layer: string, box: Box, wet: (x: number, y: number) => boolean, now: number) {
  for (let y = Math.floor(box.y0 / CELL); y <= box.y1 / CELL; y++)
    for (let x = Math.floor(box.x0 / CELL); x <= box.x1 / CELL; x++)
      if (wet((x + 0.5) * CELL, (y + 0.5) * CELL)) markWet(layer, (x + 0.5) * CELL, (y + 0.5) * CELL, now);
}

export function forgetWet(layer?: string) { if (layer) layers.delete(layer); else layers.clear(); }
