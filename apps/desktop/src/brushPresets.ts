import type { ToolOptions } from "./store";

/** Preajustes de pincel: cambian tamaño, dureza, opacidad, espaciado y estabilizador de una vez. */
export interface BrushPreset { id: string; name: string; hint: string; group: "Básicos" | "Boceto" | "Tinta" | "Pintura" | "Efectos" | "Importados"; opts: Pick<ToolOptions, "brushSize" | "brushHardness" | "brushOpacity" | "brushSpacing" | "brushSmoothing" | "brushPressure" | "brushPressureOpacity" | "brushTip" | "brushAngle" | "brushScatter" | "brushTexture" | "brushWet" | "brushMix"> }

type Opts = BrushPreset["opts"];
export const BRUSH_BASE: Opts = { brushSize: 24, brushHardness: 70, brushOpacity: 100, brushSpacing: 12, brushSmoothing: 0, brushPressure: true, brushPressureOpacity: false, brushTip: "round", brushAngle: 0, brushScatter: 0, brushTexture: "none", brushWet: "none", brushMix: 50 };
const preset = (id: string, name: string, hint: string, group: BrushPreset["group"], opts: Partial<Opts>): BrushPreset => ({ id, name, hint, group, opts: { ...BRUSH_BASE, ...opts } });

export const BRUSH_PRESETS: BrushPreset[] = [
  preset("redondo", "Redondo suave", "Uso general", "Básicos", {}),
  preset("duro", "Redondo duro", "Bordes nítidos, pixel art y recortes", "Básicos", { brushSize: 12, brushHardness: 100, brushSpacing: 10 }),
  preset("aerografo", "Aerógrafo", "Pasadas suaves y sombras", "Básicos", { brushSize: 80, brushHardness: 0, brushOpacity: 35, brushSpacing: 8, brushSmoothing: 20 }),
  preset("marcador", "Marcador", "Trazo ancho y translúcido", "Básicos", { brushSize: 40, brushHardness: 90, brushOpacity: 60, brushSpacing: 10, brushSmoothing: 30, brushPressure: false }),
  preset("lapiz", "Lápiz", "Trazo fino", "Boceto", { brushSize: 4, brushHardness: 95, brushOpacity: 90, brushSpacing: 6, brushSmoothing: 10, brushPressureOpacity: true }),
  preset("grafito", "Grafito", "Grano de lápiz sobre papel", "Boceto", { brushSize: 14, brushHardness: 30, brushSpacing: 6, brushPressureOpacity: true, brushTexture: "paper" }),
  preset("carbon", "Carboncillo", "Manchas de boceto", "Boceto", { brushSize: 36, brushHardness: 10, brushOpacity: 92, brushSpacing: 6, brushPressureOpacity: true, brushTexture: "charcoal" }),
  preset("tinta", "Tinta (estabilizada)", "Líneas limpias a pulso", "Tinta", { brushSize: 8, brushHardness: 100, brushSpacing: 6, brushSmoothing: 70 }),
  preset("pluma", "Pluma plana", "Caligrafía con ángulo", "Tinta", { brushSize: 22, brushHardness: 100, brushSpacing: 4, brushSmoothing: 40, brushPressure: false, brushTip: "flat", brushAngle: -40 }),
  preset("tecnico", "Rotulador técnico", "Grosor constante", "Tinta", { brushSize: 5, brushHardness: 100, brushSpacing: 6, brushSmoothing: 50, brushPressure: false }),
  preset("oleo-vivo", "Óleo", "Arrastra y mezcla la pintura de la capa", "Pintura", { brushSize: 44, brushSmoothing: 20, brushWet: "oil", brushMix: 45 }),
  preset("acuarela-viva", "Acuarela", "Se extiende y se funde con lo húmedo", "Pintura", { brushSize: 56, brushOpacity: 85, brushSmoothing: 15, brushPressureOpacity: true, brushWet: "water", brushMix: 55 }),
  preset("oleo", "Óleo seco", "Cerdas que dejan vetas", "Pintura", { brushSize: 46, brushSpacing: 5, brushSmoothing: 20, brushTip: "bristle", brushTexture: "canvas" }),
  preset("acuarela", "Aguada", "Capas transparentes", "Pintura", { brushSize: 60, brushHardness: 80, brushOpacity: 45, brushSpacing: 6, brushTexture: "wash" }),
  preset("tiza", "Tiza", "Borde roto y polvoriento", "Pintura", { brushSize: 30, brushHardness: 75, brushSpacing: 7, brushPressureOpacity: true, brushTexture: "chalk", brushOpacity: 100 }),
  preset("salpicado", "Salpicado", "Gotas sueltas", "Efectos", { brushSize: 22, brushHardness: 100, brushSpacing: 30, brushScatter: 100, brushPressure: false, brushTip: "splat" }),
  preset("follaje", "Follaje", "Puntos para hojas y texturas", "Efectos", { brushSize: 34, brushSpacing: 75, brushScatter: 60, brushTip: "leaf" }),
  preset("cinta", "Cinta", "Trazo recto de canto", "Efectos", { brushSize: 30, brushHardness: 100, brushSpacing: 4, brushPressure: false, brushTip: "square" }),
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
export const stampAlpha = (alpha: number, spacing: number): number => 1 - Math.pow(1 - Math.min(0.985, Math.max(0, alpha)), Math.min(1, Math.max(0.01, spacing / 100)));
