/**
 * Vertical automático (ADR 0101): con la posición del sujeto en el tiempo, el clip llena el lienzo vertical y sus
 * fotogramas clave de «Posición X» lo siguen. Son fotogramas clave normales, así que se corrigen a mano.
 */
import { uid } from "./ids";
import type { Keyframe } from "./keyframes";
import type { MediaItem, VClip } from "./video";

export interface SubjectBox { x: number; y: number; w: number; h: number }
/** `t` = segundos desde el inicio del clip; `x` = centro del sujeto (fracción del ancho) o null si no se vio. */
export interface SubjectSample { t: number; x: number | null }

/** De las personas de un fotograma, a cuál seguir: la que ya se seguía; si no, la más grande. */
export function pickSubject(boxes: SubjectBox[], previous: number | null): SubjectBox | null {
  if (!boxes.length) return null;
  const area = (b: SubjectBox) => b.w * b.h;
  const big = Math.max(...boxes.map(area));
  const main = boxes.filter((b) => area(b) >= big * 0.3);
  if (previous === null) return main.reduce((a, b) => (area(b) > area(a) ? b : a));
  const cx = (b: SubjectBox) => b.x + b.w / 2;
  return main.reduce((a, b) => (Math.abs(cx(b) - previous) < Math.abs(cx(a) - previous) ? b : a));
}

/**
 * Recorrido de cámara a partir de las posiciones medidas: ignora movimientos pequeños (zona muerta) y suaviza en los
 * dos sentidos para no ir retrasado.
 */
export function smoothSubject(samples: SubjectSample[], deadZone = 0.04, tau = 0.35): { t: number; x: number }[] {
  const first = samples.find((s) => s.x !== null)?.x ?? 0.5;
  let held = first;
  const filled = samples.map((s) => { if (s.x !== null) held = s.x; return held; });
  let cam = filled[0] ?? 0.5;
  const followed = filled.map((x) => {
    if (x - cam > deadZone) cam = x - deadZone; else if (cam - x > deadZone) cam = x + deadZone;
    return cam;
  });
  const pass = (list: number[], order: number[]) => {
    const out = list.slice();
    for (let k = 1; k < order.length; k++) {
      const i = order[k], p = order[k - 1];
      const a = 1 - Math.exp(-Math.abs(samples[i].t - samples[p].t) / tau);
      out[i] = out[p] + (list[i] - out[p]) * a;
    }
    return out;
  };
  const idx = samples.map((_, i) => i), back = idx.slice().reverse();
  const f = pass(followed, idx), b = pass(followed, back);
  return samples.map((s, i) => ({ t: s.t, x: (f[i] + b[i]) / 2 }));
}

/** Deja solo los puntos necesarios para reproducir el recorrido con un error menor que `tolerance`. */
export function simplifyPath<T extends { t: number; x: number }>(points: T[], tolerance: number): T[] {
  if (points.length <= 2) return points.slice();
  const keep = new Set([0, points.length - 1]);
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let worst = -1, err = tolerance;
    for (let i = a + 1; i < b; i++) {
      const u = (points[i].t - points[a].t) / Math.max(1e-9, points[b].t - points[a].t);
      const d = Math.abs(points[i].x - (points[a].x + (points[b].x - points[a].x) * u));
      if (d > err) { err = d; worst = i; }
    }
    if (worst >= 0) { keep.add(worst); stack.push([a, worst], [worst, b]); }
  }
  return points.filter((_, i) => keep.has(i));
}

/** Cómo llena el clip un lienzo de `width`×`height`: escala y cuánto se puede desplazar a los lados. */
export function coverFrame(clip: VClip, media: MediaItem, width: number, height: number) {
  const cr = clip.crop ?? { l: 0, t: 0, r: 0, b: 0 };
  const sw = Math.max(1, media.width), sh = Math.max(1, media.height);
  const cw = sw * (1 - cr.l - cr.r), ch = sh * (1 - cr.t - cr.b);
  const fit = Math.min(width / cw, height / ch);
  const scale = Math.max(width / cw, height / ch) / fit;
  const shownW = cw * fit * scale;
  return { scale, maxX: Math.max(0, (shownW - width) / 2), pxPerFrame: sw * fit * scale, center: cr.l + (1 - cr.l - cr.r) / 2 };
}

const linear = [0, 0, 1, 1] as const;
const key = (t: number, v: number): Keyframe => ({ id: uid("kf"), t: Math.round(t * 1000) / 1000, v: Math.round(v * 10) / 10, ease: [...linear] });

/** El clip reencuadrado: llena el lienzo y sigue el recorrido `path` (tiempos locales del clip). */
export function reframeClip(clip: VClip, media: MediaItem, width: number, height: number, path: { t: number; x: number }[]): VClip {
  const c = coverFrame(clip, media, width, height);
  const toPx = (x: number) => Math.min(c.maxX, Math.max(-c.maxX, (c.center - x) * c.pxPerFrame));
  const points = simplifyPath(path.map((p) => ({ t: p.t, x: toPx(p.x) })), width * 0.008);
  const { x: _x, y: _y, scale: _s, ...others } = clip.keys ?? {}; void _x; void _y; void _s;
  const moves = points.some((p) => Math.abs(p.x - points[0].x) > 1);
  const keys = { ...others, ...(moves ? { x: points.map((p) => key(p.t, p.x)) } : {}) };
  const { keys: _k, ...base } = clip; void _k;
  return { ...base, scale: Math.round(c.scale * 10000) / 10000, x: Math.round((points[0]?.x ?? 0) * 10) / 10, y: 0, rotation: 0, ...(Object.keys(keys).length ? { keys } : {}) };
}

/** Corre todo el encuadre `dx` px (corrección a mano), sin salirse de la imagen. */
export function nudgeFrame(clip: VClip, media: MediaItem, width: number, height: number, dx: number): VClip {
  const c = coverFrame(clip, media, width, height);
  const shownW = (c.maxX * 2 + width) * (clip.scale / c.scale);
  const limit = Math.max(0, (shownW - width) / 2);
  const move = (v: number) => Math.round(Math.min(limit, Math.max(-limit, v + dx)) * 10) / 10;
  const x = clip.keys?.x;
  return { ...clip, x: move(clip.x), ...(x ? { keys: { ...clip.keys, x: x.map((k) => ({ ...k, v: move(Number(k.v)) })) } } : {}) };
}
