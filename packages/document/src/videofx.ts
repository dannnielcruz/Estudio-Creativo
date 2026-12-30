/** Efectos de clip de Video: modo de mezcla, recorte, croma y marcadores de la línea de tiempo. */
import { BLEND_MODES, type BlendMode } from "./types";
import { uid } from "./ids";

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);

// ---------- Mezcla ----------

/** Modo de mezcla del clip sobre lo que hay debajo; ausente = normal. */
export const sanitizeBlend = (v: unknown): BlendMode | undefined => (typeof v === "string" && v !== "normal" && (BLEND_MODES as string[]).includes(v) ? (v as BlendMode) : undefined);

// ---------- Recorte ----------

/** Fracción recortada de cada lado (0..0.9); los lados opuestos suman como mucho 0.95. */
export interface ClipCrop { l: number; t: number; r: number; b: number }
export function sanitizeCrop(v: unknown): ClipCrop | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  let l = clamp(num(o.l), 0, 0.9), r = clamp(num(o.r), 0, 0.9), t = clamp(num(o.t), 0, 0.9), b = clamp(num(o.b), 0, 0.9);
  if (l + r > 0.95) { const k = 0.95 / (l + r); l *= k; r *= k; }
  if (t + b > 0.95) { const k = 0.95 / (t + b); t *= k; b *= k; }
  return l || r || t || b ? { l, t, r, b } : undefined;
}

// ---------- Croma ----------

export interface ClipChroma { color: string; tolerance: number; softness: number }
export const DEFAULT_CHROMA: ClipChroma = { color: "#00b140", tolerance: 0.35, softness: 0.15 };
export function sanitizeChroma(v: unknown): ClipChroma | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const color = typeof o.color === "string" && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color.toLowerCase() : null;
  if (!color) return undefined;
  return { color, tolerance: clamp(num(o.tolerance, 0.35), 0, 1), softness: clamp(num(o.softness, 0.15), 0, 1) };
}

const hexRgb = (h: string): [number, number, number] => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const cbcr = (r: number, g: number, b: number): [number, number] => [-0.168736 * r - 0.331264 * g + 0.5 * b, 0.5 * r - 0.418688 * g - 0.081312 * b];

/**
 * Quita el color clave: la transparencia depende de la distancia en el plano de crominancia (no de la luz),
 * con una transición suave, y el derrame del color clave se atenúa en lo que queda.
 */
export function applyChroma(d: Uint8ClampedArray, chroma: ClipChroma) {
  const [kr, kg, kb] = hexRgb(chroma.color), [kcb, kcr] = cbcr(kr, kg, kb);
  const maxDist = 180; // distancia máxima en el plano Cb/Cr (0..~180)
  const t0 = chroma.tolerance * maxDist, t1 = t0 + Math.max(1, chroma.softness * maxDist);
  const keyIsGreen = kg >= kr && kg >= kb, keyIsBlue = kb >= kr && kb >= kg;
  for (let i = 0; i < d.length; i += 4) {
    const [cb, cr] = cbcr(d[i], d[i + 1], d[i + 2]);
    const dist = Math.hypot(cb - kcb, cr - kcr);
    const a = dist <= t0 ? 0 : dist >= t1 ? 1 : (dist - t0) / (t1 - t0);
    d[i + 3] = Math.round(d[i + 3] * a);
    if (a > 0 && a < 1 || (a === 1 && dist < t1 * 1.6)) { // derrame: limita el canal dominante del color clave
      if (keyIsGreen) d[i + 1] = Math.min(d[i + 1], Math.max(d[i], d[i + 2]));
      else if (keyIsBlue) d[i + 2] = Math.min(d[i + 2], Math.max(d[i], d[i + 1]));
    }
  }
  return d;
}

// ---------- Audio (EQ y balance) ----------

/** Ecualizador de tres bandas (dB, −12..12), compresor y balance (−1 izquierda .. 1 derecha) de un clip. Ausente = sin efecto. */
export interface ClipAudioFx { low: number; mid: number; high: number; pan: number; /** Compresor 0..1: 0 apagado; más alto = más compresión y más ganancia de compensación. */ comp: number; /** Reducción de ruido de fondo 0..1 (ADR 0086). */ denoise?: number }
export const NEUTRAL_AUDIOFX: ClipAudioFx = { low: 0, mid: 0, high: 0, pan: 0, comp: 0 };
/** Parámetros del compresor (dinámica) para una cantidad 0..1; compartido por la vista previa y la exportación. */
export function compressorParams(amount: number) {
  const a = clamp(amount, 0, 1);
  return { threshold: -6 - 30 * a, ratio: 1 + 11 * a, knee: 12, attack: 0.008, release: 0.22, makeupDb: 8 * a };
}
export function sanitizeAudioFx(v: unknown): ClipAudioFx | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const fx = { low: clamp(num(o.low), -12, 12), mid: clamp(num(o.mid), -12, 12), high: clamp(num(o.high), -12, 12), pan: clamp(num(o.pan), -1, 1), comp: clamp(num(o.comp), 0, 1), ...(clamp(num(o.denoise), 0, 1) ? { denoise: clamp(num(o.denoise), 0, 1) } : {}) };
  return fx.low || fx.mid || fx.high || fx.pan || fx.comp || fx.denoise ? fx : undefined;
}

// ---------- Marcadores ----------

export interface TimelineMarker { id: string; t: number; name: string; color: string }
export const MARKER_COLORS = ["#f59e0b", "#ef4444", "#22c55e", "#3b82f6", "#a855f7"];
export function sanitizeMarkers(v: unknown): TimelineMarker[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: TimelineMarker[] = [];
  for (const m of v.slice(0, 500)) {
    if (!m || typeof m !== "object") continue;
    const o = m as Record<string, unknown>;
    out.push({ id: typeof o.id === "string" ? o.id.slice(0, 100) : uid("mk"), t: clamp(num(o.t), 0, 86400), name: typeof o.name === "string" ? o.name.slice(0, 120) : "", color: typeof o.color === "string" && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : MARKER_COLORS[0] });
  }
  out.sort((a, b) => a.t - b.t);
  return out.length ? out : undefined;
}
export function addMarker(list: TimelineMarker[] | undefined, t: number, name = ""): TimelineMarker[] {
  const m: TimelineMarker = { id: uid("mk"), t: Math.max(0, Math.round(t * 1000) / 1000), name, color: MARKER_COLORS[(list?.length ?? 0) % MARKER_COLORS.length] };
  return [...(list ?? []), m].sort((a, b) => a.t - b.t);
}
export const removeMarker = (list: TimelineMarker[] | undefined, id: string): TimelineMarker[] | undefined => {
  const next = (list ?? []).filter((m) => m.id !== id);
  return next.length ? next : undefined;
};
/** Marcador siguiente o anterior al instante `t` (para saltar con atajos). */
export const nextMarker = (list: TimelineMarker[] | undefined, t: number, dir: 1 | -1): TimelineMarker | null =>
  (dir === 1 ? (list ?? []).find((m) => m.t > t + 1e-3) : [...(list ?? [])].reverse().find((m) => m.t < t - 1e-3)) ?? null;
