import type { ToolOptions } from "./store";

/** Preajustes de pincel: cambian tamaño, dureza, opacidad, espaciado y estabilizador de una vez. */
export interface BrushPreset { id: string; name: string; hint: string; opts: Pick<ToolOptions, "brushSize" | "brushHardness" | "brushOpacity" | "brushSpacing" | "brushSmoothing" | "brushPressure" | "brushPressureOpacity"> }

export const BRUSH_PRESETS: BrushPreset[] = [
  { id: "redondo", name: "Redondo suave", hint: "Uso general", opts: { brushSize: 24, brushHardness: 70, brushOpacity: 100, brushSpacing: 12, brushSmoothing: 0, brushPressure: true, brushPressureOpacity: false } },
  { id: "duro", name: "Redondo duro", hint: "Bordes nítidos, pixel art y recortes", opts: { brushSize: 12, brushHardness: 100, brushOpacity: 100, brushSpacing: 10, brushSmoothing: 0, brushPressure: true, brushPressureOpacity: false } },
  { id: "aerografo", name: "Aerógrafo", hint: "Pasadas suaves y sombras", opts: { brushSize: 80, brushHardness: 0, brushOpacity: 35, brushSpacing: 8, brushSmoothing: 20, brushPressure: true, brushPressureOpacity: false } },
  { id: "lapiz", name: "Lápiz", hint: "Trazo fino", opts: { brushSize: 4, brushHardness: 95, brushOpacity: 90, brushSpacing: 6, brushSmoothing: 10, brushPressure: true, brushPressureOpacity: true } },
  { id: "tinta", name: "Tinta (estabilizada)", hint: "Líneas limpias a pulso", opts: { brushSize: 8, brushHardness: 100, brushOpacity: 100, brushSpacing: 6, brushSmoothing: 70, brushPressure: true, brushPressureOpacity: false } },
  { id: "marcador", name: "Marcador", hint: "Trazo ancho y translúcido", opts: { brushSize: 40, brushHardness: 90, brushOpacity: 60, brushSpacing: 10, brushSmoothing: 30, brushPressure: false, brushPressureOpacity: false } },
];

/** Radio efectivo según la presión (0..1): del 25 % al 100 % del tamaño. */
export const pressureSize = (size: number, pressure: number, on: boolean): number => (on ? Math.max(1, size * (0.25 + 0.75 * Math.min(1, Math.max(0, pressure)))) : size);

/** Avanza el punto suavizado hacia el objetivo; `smoothing` 0..95 (a más, más retraso). */
export function smoothStep(prev: { x: number; y: number }, target: { x: number; y: number }, smoothing: number, parts = 1): { x: number; y: number } {
  // Con varios puntos por evento, cada uno avanza menos para que el retraso total sea el mismo.
  const k = 1 - Math.pow(Math.min(0.95, Math.max(0, smoothing / 100)) * 0.95, 1 / Math.max(1, parts));
  return { x: prev.x + (target.x - prev.x) * k, y: prev.y + (target.y - prev.y) * k };
}

/** Curva de presión: `curve` -100..100. Negativo = firme (hay que apretar más), positivo = suave. */
export const pressureCurve = (pressure: number, curve: number): number => Math.pow(Math.min(1, Math.max(0, pressure)), Math.pow(2, -Math.max(-100, Math.min(100, curve)) / 50));

/** Alfa de cada sello para que, sumados los que se solapan, el trazo llegue a `alpha`. */
export const stampAlpha = (alpha: number, spacing: number): number => (alpha >= 1 ? 1 : 1 - Math.pow(1 - Math.max(0, alpha), Math.min(1, Math.max(0.01, spacing / 100))));
