// Motor de fotogramas clave compartido: lo usan Motion (capas) y Video (clips).
// Funciones puras sin dependencias del documento. Ver docs/adr/0001.
import { uid } from "./ids";

/** Curva de suavizado del tramo que sale de un fotograma: Bézier cúbica (x1,y1,x2,y2) o "hold" (retener). */
export type Ease = [number, number, number, number] | "hold";

export interface Keyframe { id: string; t: number; v: number | string; ease: Ease }


// ---------- Suavizados ----------

export const LINEAR: Ease = [0, 0, 1, 1];
export const EASE_PRESETS: { id: string; label: string; ease: Ease }[] = [
  { id: "linear", label: "Lineal", ease: LINEAR },
  { id: "soft", label: "Suave", ease: [0.42, 0, 0.58, 1] },
  { id: "in", label: "Entrada", ease: [0.42, 0, 1, 1] },
  { id: "out", label: "Salida", ease: [0, 0, 0.58, 1] },
  { id: "expo-out", label: "Frenado fuerte", ease: [0.16, 1, 0.3, 1] },
  { id: "expo-in", label: "Arranque fuerte", ease: [0.7, 0, 0.84, 0] },
  { id: "back-out", label: "Rebasar", ease: [0.34, 1.56, 0.64, 1] },
  { id: "back-in", label: "Tomar impulso", ease: [0.36, 0, 0.66, -0.56] },
  { id: "hold", label: "Retener", ease: "hold" },
];
export const DEFAULT_EASE: Ease = EASE_PRESETS[1].ease;

export const clampNum = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** y del Bézier cúbico de suavizado (extremos (0,0) y (1,1)) para el progreso `u` en x. */
export function bezierEase(x1: number, y1: number, x2: number, y2: number, u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (x1 === y1 && x2 === y2) return u;
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (s: number) => ((ax * s + bx) * s + cx) * s;
  let s = u;
  for (let i = 0; i < 6; i++) { // Newton
    const e = X(s) - u; if (Math.abs(e) < 1e-6) break;
    const d = (3 * ax * s + 2 * bx) * s + cx; if (Math.abs(d) < 1e-6) break;
    s -= e / d;
  }
  if (!(s >= 0 && s <= 1) || Math.abs(X(s) - u) > 1e-4) { // bisección
    let lo = 0, hi = 1; s = u;
    for (let i = 0; i < 40; i++) { const m = X(s); if (m < u) lo = s; else hi = s; s = (lo + hi) / 2; }
  }
  return ((ay * s + by) * s + cy) * s;
}

export function applyEase(e: Ease, u: number): number {
  if (e === "hold") return u >= 1 ? 1 : 0;
  return bezierEase(e[0], e[1], e[2], e[3], u);
}

// ---------- Color ----------

export function parseHexColor(c: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (!m) return null;
  let h = m[1]; if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
export const toHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((n) => clampNum(Math.round(n), 0, 255).toString(16).padStart(2, "0")).join("");

export function mixColor(a: string, b: string, k: number): string {
  const pa = parseHexColor(a), pb = parseHexColor(b);
  if (!pa || !pb) return k < 1 ? a : b;
  return toHex(pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k, pa[2] + (pb[2] - pa[2]) * k);
}


export const snapTime = (t: number, fps: number) => Math.round(t * fps) / fps;
export const frameOf = (t: number, fps: number) => Math.round(t * fps);


export function valueAtTrack(track: Keyframe[], t: number): number | string {
  if (t <= track[0].t) return track[0].v;
  const last = track[track.length - 1];
  if (t >= last.t) return last.v;
  let i = 0;
  while (i < track.length - 2 && t >= track[i + 1].t) i++;
  const a = track[i], b = track[i + 1];
  const k = applyEase(a.ease, (t - a.t) / (b.t - a.t));
  if (typeof a.v === "string" || typeof b.v === "string") return mixColor(String(a.v), String(b.v), clampNum(k, 0, 1));
  return a.v + (b.v - a.v) * k;
}


export const sortKeys = (tr: Keyframe[]) => tr.slice().sort((a, b) => a.t - b.t);

export function newKeyframe(t: number, v: number | string, ease: Ease = DEFAULT_EASE): Keyframe {
  return { id: uid("kf"), t, v, ease };
}

export function upsertKey(tr: Keyframe[], t: number, v: number | string, fps: number, ease?: Ease): Keyframe[] {
  const eps = 0.5 / fps;
  const i = tr.findIndex((k) => Math.abs(k.t - t) < eps);
  if (i >= 0) return tr.map((k, j) => (j === i ? { ...k, v, ...(ease ? { ease } : {}) } : k));
  // hereda el suavizado del fotograma anterior para que se sienta coherente
  const prev = [...tr].reverse().find((k) => k.t < t);
  return sortKeys([...tr, newKeyframe(t, v, ease ?? prev?.ease ?? DEFAULT_EASE)]);
}


/** Quita el fotograma de `t` (si existe). Devuelve [pista nueva, fotograma quitado | null]. */
export function removeKeyAt(tr: Keyframe[], t: number, fps: number): [Keyframe[], Keyframe | null] {
  const eps = 0.5 / fps;
  const hit = tr.find((k) => Math.abs(k.t - t) < eps) ?? null;
  return [hit ? tr.filter((k) => k !== hit) : tr, hit];
}
