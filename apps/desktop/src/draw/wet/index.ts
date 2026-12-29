/** Pinceles húmedos: elige el motor y baja a la versión ligera si el equipo no alcanza. */
import { OilStroke } from "./oil";
import { WaterStroke } from "./watercolor";
import type { ReadPixels, WetStroke } from "./surface";

export type WetKind = "none" | "water" | "oil";
export const WET_NAMES: Record<WetKind, string> = { none: "Normal", water: "Acuarela", oil: "Óleo" };
export const MIX_NAMES: Record<Exclude<WetKind, "none">, string> = { water: "Agua", oil: "Mezcla" };

/** Si el trazo anterior pasó de este coste por evento (ms), el siguiente va en versión ligera. */
export const SLOW_MS = 12;
let costs: number[] = [];
let light = false;
export const isLight = () => light;
export const noteCost = (ms: number) => { costs.push(ms); };
/** Al soltar: decide con la mediana del trazo. Basta con uno lento; no vuelve sola para no ir cambiando de aspecto. */
export function endCost() {
  if (costs.length >= 8) {
    const sorted = [...costs].sort((a, b) => a - b);
    if (sorted[sorted.length >> 1] > SLOW_MS) light = true;
  }
  costs = [];
}

export function hexRgb(color: string): [number, number, number] {
  const h = color.replace("#", "");
  const full = h.length < 6 ? [...h.slice(0, 3)].map((c) => c + c).join("") : h.slice(0, 6);
  const n = parseInt(full, 16);
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [0, 0, 0];
}

export function createWetStroke(kind: Exclude<WetKind, "none">, o: { width: number; height: number; read: ReadPixels; color: string; opacity: number; mix: number; layer: string }): WetStroke {
  const base = { color: hexRgb(o.color), opacity: o.opacity / 100, mix: o.mix / 100 };
  return kind === "oil"
    ? new OilStroke(o.width, o.height, o.read, { ...base, maxHairs: light ? 28 : 48 })
    : new WaterStroke(o.width, o.height, o.read, { ...base, layer: o.layer, light });
}
