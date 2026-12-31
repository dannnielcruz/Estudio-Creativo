import { uid } from "./ids";
import { updateLayer } from "./document";
import { applyReplaceColor, applySelective, cleanReplace, cleanSelective, hasReplace, hasSelective } from "./colorops";
import type { Adjustments, ColorWheel, ColorWheels, WheelId, CurvePoint, Curves, HslBand, Levels, StudioDocument, RasterLayer } from "./types";

export const HSL_BANDS = [
  { id: "red", label: "Rojo", hue: 0, color: "#ef4444" },
  { id: "orange", label: "Naranja", hue: 30, color: "#f97316" },
  { id: "yellow", label: "Amarillo", hue: 60, color: "#eab308" },
  { id: "green", label: "Verde", hue: 120, color: "#22c55e" },
  { id: "aqua", label: "Aguamarina", hue: 180, color: "#14b8a6" },
  { id: "blue", label: "Azul", hue: 240, color: "#3b82f6" },
  { id: "purple", label: "Morado", hue: 270, color: "#8b5cf6" },
  { id: "magenta", label: "Magenta", hue: 300, color: "#ec4899" },
] as const;

export const BAND_HUES = HSL_BANDS.map((b) => b.hue);
export const BAND_WIDTH = 50;

export type CurveChannel = keyof Curves;
export const identityCurve = (): CurvePoint[] => [{ x: 0, y: 0 }, { x: 1, y: 1 }];

// ---------- Ruedas de color ----------

export const WHEELS: { id: WheelId; label: string; hint: string }[] = [
  { id: "lift", label: "Sombras", hint: "Elevación: tiñe y aclara lo oscuro" },
  { id: "gamma", label: "Medios", hint: "Gamma: actúa en los tonos intermedios" },
  { id: "gain", label: "Luces", hint: "Ganancia: tiñe y aclara lo claro" },
  { id: "offset", label: "Global", hint: "Desplazamiento: mueve toda la imagen por igual" },
];
export const NEUTRAL_WHEEL: ColorWheel = { x: 0, y: 0, l: 0 };

/** Posición y luz dentro de rango; el punto no sale del círculo. */
function cleanWheel(raw: unknown): ColorWheel | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  let x = n(o.x), y = n(o.y);
  const r = Math.hypot(x, y);
  if (r > 1) { x /= r; y /= r; }
  const round = (v: number) => Math.round(v * 1000) / 1000 || 0;
  const w = { x: round(x), y: round(y), l: clamp(Math.round(n(o.l)), -100, 100) || 0 };
  return w.x || w.y || w.l ? w : undefined;
}

/** Solo las ruedas que cambian algo; `undefined` si ninguna. */
export function cleanWheels(raw: ColorWheels | null | undefined): ColorWheels | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: ColorWheels = {};
  for (const { id } of WHEELS) { const w = cleanWheel(raw[id]); if (w) out[id] = w; }
  return Object.keys(out).length ? out : undefined;
}

export function setWheel(a: Adjustments, id: WheelId, wheel: ColorWheel): Adjustments {
  const wheels = cleanWheels({ ...a.wheels, [id]: wheel });
  const { wheels: _old, ...rest } = a;
  return wheels ? { ...rest, wheels } : rest;
}

/** Cuánto empuja la rueda cada canal (R, G, B); las tres suman cero, así el color no cambia la luz. */
export function wheelTint(w: ColorWheel | undefined): [number, number, number] {
  if (!w) return [0, 0, 0];
  const r = Math.min(1, Math.hypot(w.x, w.y)), a = Math.atan2(w.y, w.x);
  return [0, 1, 2].map((c) => r * Math.cos(a - (c * 2 * Math.PI) / 3)) as [number, number, number];
}

/** Valor (0..1) del canal `c` tras las cuatro ruedas. */
export function applyWheels(v: number, c: 0 | 1 | 2, wheels: ColorWheels): number {
  const k = (id: WheelId, color: number, light: number) => wheelTint(wheels[id])[c] * color + ((wheels[id]?.l ?? 0) / 100) * light;
  const gain = 1 + k("gain", 0.5, 0.5), lift = k("lift", 0.25, 0.25);
  let out = clamp(v * gain + lift * (1 - v), 0, 1);
  out = Math.pow(out, 1 / Math.pow(2, k("gamma", 0.7, 1)));
  return clamp(out + k("offset", 0.2, 0.25), 0, 1);
}

export function defaultAdjustments(): Adjustments {
  return {
    exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0,
    temperature: 0, tint: 0, vibrance: 0, saturation: 0, clarity: 0, sharpen: 0, vignette: 0,
    dehaze: 0, texture: 0, grain: 0, denoise: 0, lensDistortion: 0, lensVignette: 0, lensCa: 0, toneShadowHue: 0, toneShadowSat: 0, toneHighHue: 0, toneHighSat: 0,
    curves: { rgb: identityCurve(), r: identityCurve(), g: identityCurve(), b: identityCurve() },
    hsl: HSL_BANDS.map(() => ({ h: 0, s: 0, l: 0 })),
  };
}

const NUMERIC_KEYS = ["exposure", "contrast", "highlights", "shadows", "whites", "blacks", "temperature", "tint", "vibrance", "saturation", "clarity", "sharpen", "vignette",
  "dehaze", "texture", "grain", "denoise", "lensDistortion", "lensVignette", "lensCa", "toneShadowHue", "toneShadowSat", "toneHighHue", "toneHighSat"] as const;
export type NumericAdjustment = (typeof NUMERIC_KEYS)[number];
export const RANGES: Record<NumericAdjustment, [number, number]> = {
  exposure: [-5, 5], contrast: [-100, 100], highlights: [-100, 100], shadows: [-100, 100], whites: [-100, 100], blacks: [-100, 100],
  temperature: [-100, 100], tint: [-100, 100], vibrance: [-100, 100], saturation: [-100, 100], clarity: [-100, 100], sharpen: [0, 100], vignette: [-100, 100],
  dehaze: [-100, 100], texture: [-100, 100], grain: [0, 100], denoise: [0, 100],
  lensDistortion: [-100, 100], lensVignette: [0, 100], lensCa: [-100, 100],
  toneShadowHue: [0, 360], toneShadowSat: [0, 100], toneHighHue: [0, 360], toneHighSat: [0, 100],
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function cleanCurve(pts: unknown): CurvePoint[] {
  if (!Array.isArray(pts)) return identityCurve();
  const p = pts.filter((q) => q && Number.isFinite(q.x) && Number.isFinite(q.y)).map((q) => ({ x: clamp(q.x, 0, 1), y: clamp(q.y, 0, 1) }))
    .sort((a, b) => a.x - b.x);
  if (p.length < 2) return identityCurve();
  p[0] = { x: 0, y: p[0].y }; p[p.length - 1] = { x: 1, y: p[p.length - 1].y };
  return p;
}

/** Completa y limita cualquier dato (archivos antiguos o editados a mano). */
export function normalizeAdjustments(raw: Partial<Adjustments> | null | undefined): Adjustments {
  const base = defaultAdjustments();
  if (!raw || typeof raw !== "object") return base;
  for (const k of NUMERIC_KEYS) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === "number" && Number.isFinite(v)) base[k] = clamp(v, RANGES[k][0], RANGES[k][1]);
  }
  const c = (raw.curves ?? {}) as Partial<Curves>;
  base.curves = { rgb: cleanCurve(c.rgb), r: cleanCurve(c.r), g: cleanCurve(c.g), b: cleanCurve(c.b) };
  if (Array.isArray(raw.hsl)) base.hsl = base.hsl.map((d, i) => {
    const b = raw.hsl![i] as Partial<HslBand> | undefined;
    return { h: clamp(Number(b?.h) || 0, -100, 100), s: clamp(Number(b?.s) || 0, -100, 100), l: clamp(Number(b?.l) || 0, -100, 100) };
  });
  const lv = cleanLevels(raw.levels);
  if (lv) base.levels = lv;
  const wh = cleanWheels(raw.wheels);
  if (wh) base.wheels = wh;
  const sel = cleanSelective(raw.selective);
  if (sel) base.selective = sel;
  const rep = cleanReplace(raw.replaceColor);
  if (rep) base.replaceColor = rep;
  const gm = raw.gradientMap;
  if (gm && HEX.test(gm.from) && HEX.test(gm.to)) base.gradientMap = { from: gm.from, to: gm.to };
  return base;
}

const HEX = /^#[0-9a-f]{6}$/i;
export const identityLevels = (): Levels => ({ black: 0, white: 255, gamma: 1, outBlack: 0, outWhite: 255 });

/** Niveles dentro de rango; `undefined` si no cambian nada. */
export function cleanLevels(raw: Partial<Levels> | null | undefined): Levels | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const d = identityLevels(), num = (v: unknown, def: number) => (typeof v === "number" && Number.isFinite(v) ? v : def);
  const black = clamp(Math.round(num(raw.black, d.black)), 0, 253);
  const l: Levels = {
    black, white: clamp(Math.round(num(raw.white, d.white)), black + 2, 255), gamma: clamp(num(raw.gamma, d.gamma), 0.1, 9.99),
    outBlack: clamp(Math.round(num(raw.outBlack, d.outBlack)), 0, 255), outWhite: clamp(Math.round(num(raw.outWhite, d.outWhite)), 0, 255),
  };
  return (Object.keys(d) as (keyof Levels)[]).some((k) => l[k] !== d[k]) ? l : undefined;
}

/** Valor de entrada (0..1) tras los niveles. */
export function applyLevels(v: number, l: Levels): number {
  const t = clamp((v * 255 - l.black) / (l.white - l.black), 0, 1);
  return (l.outBlack + Math.pow(t, 1 / l.gamma) * (l.outWhite - l.outBlack)) / 255;
}

/** «Automático»: negro y blanco donde empieza y acaba de verdad el histograma de luz (recorta un 0,5 %). */
export function autoLevels(h: { l: Uint32Array; count: number }): Levels {
  const cut = h.count * 0.005;
  let black = 0, white = 255;
  for (let sum = 0; black < 253 && (sum += h.l[black]) <= cut; black++);
  for (let sum = 0; white > black + 2 && (sum += h.l[white]) <= cut; white--);
  return { ...identityLevels(), black, white };
}

/** Sustituye en sitio cada color por el del degradado según su luz. */
export function applyGradientMap(data: Uint8ClampedArray | Uint16Array, map: { from: string; to: string }, max = 255, stride = 4): void {
  const rgb = (h: string) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) * max) / 255);
  const a = rgb(map.from), b = rgb(map.to);
  for (let i = 0; i < data.length; i += stride) {
    if (stride === 4 && data[i + 3] === 0) continue;
    const t = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / max;
    data[i] = a[0] + (b[0] - a[0]) * t; data[i + 1] = a[1] + (b[1] - a[1]) * t; data[i + 2] = a[2] + (b[2] - a[2]) * t;
  }
}

export const hasColorOps = (a: Adjustments) => hasReplace(a) || hasSelective(a) || !!a.gradientMap;

/** Pasos de color que se aplican al final, igual con o sin WebGL. */
export function applyColorOps(data: Uint8ClampedArray | Uint16Array, adj: Adjustments, max = 255, stride = 4): void {
  if (hasReplace(adj)) applyReplaceColor(data, adj.replaceColor!, max, stride);
  if (hasSelective(adj)) applySelective(data, adj.selective!, max, stride);
  if (adj.gradientMap) applyGradientMap(data, adj.gradientMap, max, stride);
}

export const makeAdjustments = (p: Partial<Adjustments>): Adjustments => normalizeAdjustments({ ...defaultAdjustments(), ...p });

const isIdentityCurve = (p: CurvePoint[]) => p.length === 2 && p[0].y === 0 && p[1].y === 1 && p[0].x === 0 && p[1].x === 1;

export function isNeutral(a: Adjustments | undefined | null): boolean {
  if (!a) return true;
  if (NUMERIC_KEYS.some((k) => a[k] !== 0)) return false;
  if (cleanLevels(a.levels) || cleanWheels(a.wheels) || a.replaceColor || hasColorOps(a)) return false;
  if (!isIdentityCurve(a.curves.rgb) || !isIdentityCurve(a.curves.r) || !isIdentityCurve(a.curves.g) || !isIdentityCurve(a.curves.b)) return false;
  return a.hsl.every((b) => !b.h && !b.s && !b.l);
}

export const adjustmentsKey = (a: Adjustments): string => JSON.stringify(a);

export function setAdjustment(a: Adjustments, key: NumericAdjustment, value: number): Adjustments {
  return { ...a, [key]: clamp(value, RANGES[key][0], RANGES[key][1]) };
}
export function setHsl(a: Adjustments, band: number, patch: Partial<HslBand>): Adjustments {
  return { ...a, hsl: a.hsl.map((b, i) => (i === band ? { ...b, ...patch } : b)) };
}

// ---------- Curvas ----------

/** Interpolación monótona (Fritsch–Carlson): la curva nunca se "pasa" entre puntos. */
export function buildCurveLut(points: CurvePoint[], size = 256): Float32Array {
  const pts = cleanCurve(points);
  const n = pts.length;
  const dx: number[] = [], m: number[] = [], tg: number[] = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1].x - pts[i].x || 1e-6; m[i] = (pts[i + 1].y - pts[i].y) / dx[i]; }
  tg[0] = m[0]; tg[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) tg[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { tg[i] = 0; tg[i + 1] = 0; continue; }
    const a = tg[i] / m[i], b = tg[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); tg[i] = t * a * m[i]; tg[i + 1] = t * b * m[i]; }
  }
  const lut = new Float32Array(size);
  let seg = 0;
  for (let k = 0; k < size; k++) {
    const x = k / (size - 1);
    while (seg < n - 2 && x > pts[seg + 1].x) seg++;
    const h = dx[seg], t = clamp((x - pts[seg].x) / h, 0, 1);
    const t2 = t * t, t3 = t2 * t;
    lut[k] = clamp((2 * t3 - 3 * t2 + 1) * pts[seg].y + (t3 - 2 * t2 + t) * h * tg[seg] + (-2 * t3 + 3 * t2) * pts[seg + 1].y + (t3 - t2) * h * tg[seg + 1], 0, 1);
  }
  return lut;
}

const sampleLut = (lut: Float32Array, v: number): number => {
  const f = clamp(v, 0, 1) * (lut.length - 1), i = Math.floor(f), j = Math.min(lut.length - 1, i + 1);
  return lut[i] + (lut[j] - lut[i]) * (f - i);
};

// ---------- Corrección de lente ----------

export const hasLens = (a: Adjustments) => !!(a.lensDistortion || a.lensCa);
const LENS_K = 0.3, LENS_CA = 0.004;

/**
 * De dónde leer cada canal de la imagen de origen para el píxel (u, v) del resultado (0..1).
 * Distorsión: radio 1 en las esquinas se queda fijo y el centro se acerca o aleja; aberración cromática:
 * el rojo y el azul se escalan en sentidos opuestos desde el centro.
 */
export function lensSource(a: Pick<Adjustments, "lensDistortion" | "lensCa">, u: number, v: number): { r: [number, number]; g: [number, number]; b: [number, number] } {
  const dx = u - 0.5, dy = v - 0.5, r2 = (dx * dx + dy * dy) / 0.5;
  const k = (a.lensDistortion / 100) * LENS_K;
  const f = (1 + k * r2) / (1 + k);
  const at = (s: number): [number, number] => [0.5 + dx * f * s, 0.5 + dy * f * s];
  const ca = (a.lensCa / 100) * LENS_CA * Math.sqrt(r2) ;
  return { g: at(1), r: at(1 + ca * 4), b: at(1 - ca * 4) };
}

/** Factor de luz que devuelve el viñeteo de lente en (u, v): 1 en el centro, hasta 1 + 1.2·fuerza en las esquinas. */
export function lensVignetteGain(strength: number, u: number, v: number): number {
  const r2 = ((u - 0.5) * (u - 0.5) + (v - 0.5) * (v - 0.5)) / 0.5;
  return 1 + (strength / 100) * 1.2 * r2 * r2;
}

/** LUTs finales por canal: maestra primero y luego la curva de cada canal. */
export function buildChannelLuts(c: Curves, size = 256, levels?: Levels, wheels?: ColorWheels): { r: Float32Array; g: Float32Array; b: Float32Array } {
  let m = buildCurveLut(c.rgb, size);
  const master = m;
  if (levels) m = Float32Array.from({ length: size }, (_, i) => sampleLut(master, applyLevels(i / (size - 1), levels)));
  const r = buildCurveLut(c.r, size), g = buildCurveLut(c.g, size), b = buildCurveLut(c.b, size);
  const out = { r: new Float32Array(size), g: new Float32Array(size), b: new Float32Array(size) };
  // Las ruedas son corrección primaria: van antes de las curvas por canal y de la curva general.
  const w = cleanWheels(wheels);
  for (let i = 0; i < size; i++) {
    if (!w) { out.r[i] = sampleLut(r, m[i]); out.g[i] = sampleLut(g, m[i]); out.b[i] = sampleLut(b, m[i]); continue; }
    let v = i / (size - 1);
    if (levels) v = applyLevels(v, levels);
    out.r[i] = sampleLut(r, sampleLut(master, applyWheels(v, 0, w)));
    out.g[i] = sampleLut(g, sampleLut(master, applyWheels(v, 1, w)));
    out.b[i] = sampleLut(b, sampleLut(master, applyWheels(v, 2, w)));
  }
  return out;
}

export function addCurvePoint(pts: CurvePoint[], x: number, y: number): { points: CurvePoint[]; index: number } {
  const p = [...pts, { x: clamp(x, 0, 1), y: clamp(y, 0, 1) }].sort((a, b) => a.x - b.x);
  return { points: p, index: p.findIndex((q) => q.x === clamp(x, 0, 1) && q.y === clamp(y, 0, 1)) };
}
/** Mueve un punto sin cruzar a sus vecinos; los extremos solo se mueven en vertical. */
export function moveCurvePoint(pts: CurvePoint[], index: number, x: number, y: number): CurvePoint[] {
  const p = pts.map((q) => ({ ...q }));
  const last = p.length - 1;
  if (index === 0 || index === last) p[index].y = clamp(y, 0, 1);
  else { p[index].x = clamp(x, p[index - 1].x + 0.01, p[index + 1].x - 0.01); p[index].y = clamp(y, 0, 1); }
  return p;
}
export function removeCurvePoint(pts: CurvePoint[], index: number): CurvePoint[] {
  return index <= 0 || index >= pts.length - 1 ? pts : pts.filter((_, i) => i !== index);
}

// ---------- Presets ----------

export interface DevelopPreset { id: string; name: string; adjustments: Adjustments; builtin?: boolean;
  /** Si está, el preajuste solo cambia estos ajustes y deja los demás como están (preajustes de Lightroom). */
  keys?: (keyof Adjustments)[] }

const S = (pts: [number, number][]): CurvePoint[] => pts.map(([x, y]) => ({ x, y }));
const preset = (id: string, name: string, p: Partial<Adjustments> & { rgbCurve?: [number, number][] }): DevelopPreset => {
  const { rgbCurve, ...rest } = p;
  const a = makeAdjustments(rest);
  if (rgbCurve) a.curves = { ...a.curves, rgb: S(rgbCurve) };
  return { id, name, adjustments: a, builtin: true };
};

export const BUILTIN_PRESETS: DevelopPreset[] = [
  preset("vivid", "Vívido", { contrast: 18, vibrance: 35, saturation: 12, clarity: 18, sharpen: 25 }),
  preset("warm", "Cálido", { temperature: 28, tint: 6, exposure: 0.1, vibrance: 14, highlights: -12 }),
  preset("cool", "Frío", { temperature: -28, tint: -4, contrast: 8, vibrance: 8 }),
  preset("bw", "Blanco y negro", { saturation: -100, contrast: 22, clarity: 20, vignette: -18 }),
  preset("matte", "Mate", { contrast: -14, blacks: 30, saturation: -10, rgbCurve: [[0, 0.07], [1, 0.95]] }),
  preset("cinema", "Cine", { contrast: 16, temperature: 6, saturation: -8, shadows: 12, vignette: -28, rgbCurve: [[0, 0.03], [0.28, 0.22], [0.75, 0.82], [1, 0.98]] }),
  preset("punch", "Alto contraste", { contrast: 40, whites: 14, blacks: -22, clarity: 30, sharpen: 30 }),
  preset("soft", "Suave", { contrast: -12, clarity: -25, highlights: -18, shadows: 18, exposure: 0.15 }),
];

export function makeUserPreset(name: string, a: Adjustments): DevelopPreset {
  return { id: uid("preset"), name: name.trim() || "Preajuste", adjustments: normalizeAdjustments(a) };
}

/** Aplica un preajuste conservando (opcionalmente) las curvas actuales. */
export function applyPreset(current: Adjustments, p: DevelopPreset, mode: "replace" | "add" = "replace"): Adjustments {
  if (mode === "replace") {
    if (!p.keys) return normalizeAdjustments(p.adjustments);
    const next: Record<string, unknown> = { ...current };
    for (const k of p.keys) next[k] = p.adjustments[k];
    return normalizeAdjustments(next as unknown as Adjustments);
  }
  const out = { ...current };
  for (const k of NUMERIC_KEYS) out[k] = clamp(current[k] + p.adjustments[k], RANGES[k][0], RANGES[k][1]);
  out.hsl = current.hsl.map((b, i) => ({ h: clamp(b.h + p.adjustments.hsl[i].h, -100, 100), s: clamp(b.s + p.adjustments.hsl[i].s, -100, 100), l: clamp(b.l + p.adjustments.hsl[i].l, -100, 100) }));
  if (!isIdentityCurve(p.adjustments.curves.rgb)) out.curves = { ...current.curves, rgb: p.adjustments.curves.rgb };
  return out;
}

// ---------- Documento ----------

export function setLayerAdjustments(doc: StudioDocument, id: string, adj: Adjustments | undefined): StudioDocument {
  return updateLayer<RasterLayer>(doc, id, { adjustments: adj && !isNeutral(adj) ? normalizeAdjustments(adj) : undefined });
}

// ---------- Histograma ----------

export interface Histogram { r: Uint32Array; g: Uint32Array; b: Uint32Array; l: Uint32Array; count: number }

/** Histograma de datos RGBA (omite píxeles transparentes). */
export function computeHistogram(data: Uint8ClampedArray | Uint8Array): Histogram {
  const h: Histogram = { r: new Uint32Array(256), g: new Uint32Array(256), b: new Uint32Array(256), l: new Uint32Array(256), count: 0 };
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    h.r[r]++; h.g[g]++; h.b[b]++;
    h.l[Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)]++;
    h.count++;
  }
  return h;
}

// ---------- Procesado en CPU (misma matemática que el sombreador) ----------

const srgbToLin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const linToSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const fract = (x: number) => x - Math.floor(x);
const smoothstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function rgb2hsl(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (d < 1e-6) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1) + 1e-6);
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; if (h < 0) h += 360;
  return [h, clamp(s, 0, 1), l];
}
function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s, hp = (((h % 360) + 360) % 360) / 60, x = c * (1 - Math.abs((hp % 2) - 1)), m = l - c / 2;
  const [r, g, b] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m];
}
export const hueDistance = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

export interface DevelopContext { adj: Adjustments; luts: { r: Float32Array; g: Float32Array; b: Float32Array }; hasHsl: boolean }
export const prepareDevelop = (adj: Adjustments): DevelopContext => ({
  adj, luts: buildChannelLuts(adj.curves, 256, adj.levels, adj.wheels), hasHsl: adj.hsl.some((b) => b.h || b.s || b.l),
});

/** Procesa un píxel (0..1). u, v = posición normalizada (viñeta y grano). No incluye claridad, textura, nitidez ni reducción de ruido (usan vecinos). */
export function developPixel(rgb: [number, number, number], ctx: DevelopContext, u = 0.5, v = 0.5,
  /** Detalle local (textura, nitidez, claridad): lo pone quien tiene los píxeles vecinos, en el mismo punto que el sombreador. */
  detail?: (r: number, g: number, b: number) => [number, number, number]): [number, number, number] {
  const a = ctx.adj;
  const gain = Math.pow(2, a.exposure) * (a.lensVignette ? lensVignetteGain(a.lensVignette, u, v) : 1), tk = a.temperature / 100, nk = a.tint / 100;
  let r = srgbToLin(rgb[0]) * gain * (1 + 0.3 * tk), g = srgbToLin(rgb[1]) * gain * (1 - 0.2 * nk), b = srgbToLin(rgb[2]) * gain * (1 - 0.3 * tk);
  r = clamp(linToSrgb(clamp(r, 0, 16)), 0, 1); g = clamp(linToSrgb(clamp(g, 0, 16)), 0, 1); b = clamp(linToSrgb(clamp(b, 0, 16)), 0, 1);
  // niveles
  const b0 = (-a.blacks / 100) * 0.12, w0 = 1 - (a.whites / 100) * 0.12, span = Math.max(0.05, w0 - b0);
  r = clamp((r - b0) / span, 0, 1); g = clamp((g - b0) / span, 0, 1); b = clamp((b - b0) / span, 0, 1);
  // sombras / altas luces
  const L0 = clamp(lum(r, g, b), 0, 1);
  const d = (a.shadows / 100) * 0.25 * (1 - L0) * (1 - L0) + (a.highlights / 100) * 0.25 * L0 * L0;
  r = clamp(r + d, 0, 1); g = clamp(g + d, 0, 1); b = clamp(b + d, 0, 1);
  // contraste
  const k = a.contrast / 100, f = k >= 0 ? 1 + k : 1 + k * 0.9;
  r = clamp((r - 0.5) * f + 0.5, 0, 1); g = clamp((g - 0.5) * f + 0.5, 0, 1); b = clamp((b - 0.5) * f + 0.5, 0, 1);
  // neblina
  if (a.dehaze) {
    const dk = Math.min(r, g, b), A = 0.85;
    const t = a.dehaze > 0 ? Math.max(0.35, 1 - (a.dehaze / 100) * 0.55 * dk) : 1 + (a.dehaze / 100) * 0.4;
    if (a.dehaze > 0) { r = (r - A * (1 - t)) / t; g = (g - A * (1 - t)) / t; b = (b - A * (1 - t)) / t; }
    else { r = r * t + A * (1 - t); g = g * t + A * (1 - t); b = b * t + A * (1 - t); }
    r = clamp(r, 0, 1); g = clamp(g, 0, 1); b = clamp(b, 0, 1);
  }
  // curvas
  r = sampleLut(ctx.luts.r, r); g = sampleLut(ctx.luts.g, g); b = sampleLut(ctx.luts.b, b);
  // HSL por color
  if (ctx.hasHsl) {
    let [h, s, l] = rgb2hsl(r, g, b);
    let dh = 0, ds = 0, dl = 0;
    for (let i = 0; i < 8; i++) {
      const w = clamp(1 - hueDistance(h, BAND_HUES[i]) / BAND_WIDTH, 0, 1) * smoothstep(0, 0.12, s);
      dh += w * (a.hsl[i].h / 100) * 30; ds += w * (a.hsl[i].s / 100); dl += w * (a.hsl[i].l / 100) * 0.25;
    }
    h += dh; s = clamp(s * (1 + ds), 0, 1); l = clamp(l + dl, 0, 1);
    [r, g, b] = hsl2rgb(h, s, l);
  }
  // vibrance y saturación
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = (mx - mn) / (mx + 1e-5), gray = lum(r, g, b);
  const vf = 1 + (a.vibrance / 100) * (1 - sat);
  r = gray + (r - gray) * vf; g = gray + (g - gray) * vf; b = gray + (b - gray) * vf;
  const sf = 1 + a.saturation / 100, g2 = lum(r, g, b);
  r = clamp(g2 + (r - g2) * sf, 0, 1); g = clamp(g2 + (g - g2) * sf, 0, 1); b = clamp(g2 + (b - g2) * sf, 0, 1);
  if (detail) { [r, g, b] = detail(r, g, b); r = clamp(r, 0, 1); g = clamp(g, 0, 1); b = clamp(b, 0, 1); }
  // graduación de color (sombras / luces)
  if (a.toneShadowSat || a.toneHighSat) {
    const Ls = clamp(lum(r, g, b), 0, 1);
    const tint = (hue: number, sat: number, w: number) => {
      const [tr, tg, tb] = hsl2rgb(hue, 1, 0.5), tl = lum(tr, tg, tb), k = (sat / 100) * w * 0.5;
      r += (tr - tl) * k; g += (tg - tl) * k; b += (tb - tl) * k;
    };
    if (a.toneShadowSat) tint(a.toneShadowHue, a.toneShadowSat, (1 - Ls) * (1 - Ls));
    if (a.toneHighSat) tint(a.toneHighHue, a.toneHighSat, Ls * Ls);
    r = clamp(r, 0, 1); g = clamp(g, 0, 1); b = clamp(b, 0, 1);
  }
  // grano
  if (a.grain) {
    const n = (fract(Math.sin(u * 12.9898 + v * 78.233) * 43758.5453) - 0.5) * (a.grain / 100) * 0.35;
    r = clamp(r + n, 0, 1); g = clamp(g + n, 0, 1); b = clamp(b + n, 0, 1);
  }
  // viñeta
  if (a.vignette) {
    const du = (u - 0.5) * 2, dv = (v - 0.5) * 2, dd = Math.sqrt(du * du + dv * dv) / Math.SQRT2;
    const m = Math.pow(smoothstep(0.35, 1.0, dd), 1.5), vv = a.vignette / 100;
    if (vv < 0) { const q = 1 + vv * m; r *= q; g *= q; b *= q; }
    else { const q = vv * m * 0.7; r += (1 - r) * q; g += (1 - g) * q; b += (1 - b) * q; }
  }
  return [clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1)];
}

/** Procesa un ImageData completo en CPU (respaldo cuando no hay WebGL; no incluye claridad ni nitidez). */
export function developImageData(data: Uint8ClampedArray, width: number, height: number, adj: Adjustments): void {
  if (hasLens(adj)) lensResample(data, width, height, adj);
  const ctx = prepareDevelop(adj);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    if (data[i + 3] === 0) continue;
    const [r, g, b] = developPixel([data[i] / 255, data[i + 1] / 255, data[i + 2] / 255], ctx, (x + 0.5) / width, (y + 0.5) / height);
    data[i] = Math.round(r * 255); data[i + 1] = Math.round(g * 255); data[i + 2] = Math.round(b * 255);
  }
  applyColorOps(data, adj);
}

const bilinear = (src: Uint8ClampedArray, w: number, h: number, u: number, v: number, c: number): number => {
  const x = clamp(u * w - 0.5, 0, w - 1), y = clamp(v * h - 0.5, 0, h - 1), x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0;
  const p = (xx: number, yy: number) => src[(yy * w + xx) * 4 + c];
  return (p(x0, y0) * (1 - fx) + p(x1, y0) * fx) * (1 - fy) + (p(x0, y1) * (1 - fx) + p(x1, y1) * fx) * fy;
};

/** Aplica distorsión y aberración cromática de lente a un ImageData, en el sitio. */
export function lensResample(data: Uint8ClampedArray, width: number, height: number, adj: Pick<Adjustments, "lensDistortion" | "lensCa">): void {
  const src = new Uint8ClampedArray(data);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, s = lensSource(adj, (x + 0.5) / width, (y + 0.5) / height);
    data[i] = Math.round(bilinear(src, width, height, s.r[0], s.r[1], 0));
    data[i + 1] = Math.round(bilinear(src, width, height, s.g[0], s.g[1], 1));
    data[i + 2] = Math.round(bilinear(src, width, height, s.b[0], s.b[1], 2));
  }
}

// ---------- Preajustes como archivo ----------

export function cleanKeys(raw: unknown): { keys?: (keyof Adjustments)[] } {
  if (!Array.isArray(raw)) return {};
  const all = [...Object.keys(defaultAdjustments()), "levels", "wheels", "gradientMap", "selective", "replaceColor"];
  return { keys: raw.filter((k): k is keyof Adjustments => typeof k === "string" && all.includes(k)) };
}

export const presetsToJson = (presets: DevelopPreset[]): string =>
  JSON.stringify({ type: "estudio-presets", version: 1, presets: presets.map(({ name, adjustments, keys }) => ({ name, adjustments, ...(keys ? { keys } : {}) })) }, null, 2);

/** Lee un archivo de preajustes; los valores fuera de rango se limitan. Lanza si el archivo no es de preajustes. */
export function presetsFromJson(text: string): DevelopPreset[] {
  const raw = JSON.parse(text) as { type?: unknown; presets?: unknown };
  if (raw?.type !== "estudio-presets" || !Array.isArray(raw.presets)) throw new Error("No es un archivo de preajustes");
  return raw.presets
    .filter((p) => p && typeof p.name === "string" && p.adjustments)
    .map((p) => ({ ...makeUserPreset(p.name, normalizeAdjustments(p.adjustments)), ...cleanKeys(p.keys) }));
}
