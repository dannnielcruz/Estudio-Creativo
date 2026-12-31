/**
 * Rotoscopía (ADR 0096): una máscara poligonal por clip, dibujada en unos pocos fotogramas clave e interpolada entre
 * ellos. Los vértices van en fracciones del fotograma fuente completo y los tiempos en segundos del medio, así que la
 * máscara viaja con el clip (recortar, mover o cambiar la velocidad no la descoloca). Todo local y sin IA.
 */
import { trackAt, type PointTrack } from "./tracker";

/** Forma en un instante: `p` = [x0, y0, x1, y1, …]. Todas las claves tienen el mismo número de vértices. */
export interface RotoKey { t: number; p: number[] }
export interface ClipRoto {
  keys: RotoKey[];
  /** Borde suave, como fracción del ancho del fotograma. */
  feather: number;
  invert: boolean;
  /** Entre claves, la forma acompaña al punto seguido del clip. */
  follow?: boolean;
}

export const ROTO_MIN = 3, ROTO_MAX = 100, ROTO_MAX_KEYS = 600, ROTO_MAX_FEATHER = 0.1;
const SAME = 1 / 60;
const round = (n: number) => Math.round(n * 1e5) / 1e5;

/** Forma inicial: un óvalo de 8 vértices en el centro. */
export function newRoto(t: number): ClipRoto {
  const p: number[] = [];
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; p.push(round(0.5 + 0.25 * Math.cos(a)), round(0.5 + 0.3 * Math.sin(a))); }
  return { keys: [{ t: round(t), p }], feather: 0.004, invert: false };
}

/** La forma en `t` (tiempo del medio): lineal entre claves y quieta fuera de ellas. */
export function rotoAt(r: ClipRoto, t: number, tracker?: PointTrack): number[] {
  const keys = r.keys;
  if (!keys.length) return [];
  let j = keys.findIndex((k) => k.t > t);
  if (j < 0) j = keys.length;
  const a = keys[Math.max(0, j - 1)], b = keys[Math.min(keys.length - 1, j)];
  const u = a === b || b.t === a.t ? 0 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
  const out = a.p.map((v, i) => v + (b.p[i] - v) * u);
  if (r.follow && tracker) {
    const now = trackAt(tracker, t), pa = trackAt(tracker, a.t), pb = trackAt(tracker, b.t);
    const dx = now.x - (pa.x + (pb.x - pa.x) * u), dy = now.y - (pa.y + (pb.y - pa.y) * u);
    for (let i = 0; i < out.length; i += 2) { out[i] += dx; out[i + 1] += dy; }
  }
  return out;
}

export const rotoKeyAt = (r: ClipRoto, t: number) => r.keys.find((k) => Math.abs(k.t - t) < SAME);

/** Pone (o sustituye) la forma en `t`. */
export function setRotoKey(r: ClipRoto, t: number, p: number[]): ClipRoto {
  const key = { t: rotoKeyAt(r, t)?.t ?? round(t), p: p.map(round) };
  const keys = [...r.keys.filter((k) => Math.abs(k.t - t) >= SAME), key].sort((a, b) => a.t - b.t);
  return keys.length > ROTO_MAX_KEYS ? r : { ...r, keys };
}

/** Quita la clave de `t`; siempre queda al menos una. */
export function removeRotoKey(r: ClipRoto, t: number): ClipRoto {
  const keys = r.keys.filter((k) => Math.abs(k.t - t) >= SAME);
  return keys.length && keys.length < r.keys.length ? { ...r, keys } : r;
}

/** Añade un vértice a mitad del lado que sigue al vértice `i`, en todas las claves. */
export function addRotoPoint(r: ClipRoto, i: number): ClipRoto {
  const n = (r.keys[0]?.p.length ?? 0) / 2;
  if (n >= ROTO_MAX || i < 0 || i >= n) return r;
  const j = (i + 1) % n;
  return { ...r, keys: r.keys.map((k) => ({ t: k.t, p: [...k.p.slice(0, i * 2 + 2), round((k.p[i * 2] + k.p[j * 2]) / 2), round((k.p[i * 2 + 1] + k.p[j * 2 + 1]) / 2), ...k.p.slice(i * 2 + 2)] })) };
}

export function removeRotoPoint(r: ClipRoto, i: number): ClipRoto {
  const n = (r.keys[0]?.p.length ?? 0) / 2;
  if (n <= ROTO_MIN || i < 0 || i >= n) return r;
  return { ...r, keys: r.keys.map((k) => ({ t: k.t, p: [...k.p.slice(0, i * 2), ...k.p.slice(i * 2 + 2)] })) };
}

export function sanitizeRoto(v: unknown): ClipRoto | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.keys)) return undefined;
  const num = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
  let length = 0;
  const keys: RotoKey[] = [];
  for (const k of o.keys.slice(0, ROTO_MAX_KEYS) as { t?: unknown; p?: unknown }[]) {
    if (!k || !num(k.t) || !Array.isArray(k.p) || !k.p.every(num)) continue;
    if (!length && k.p.length % 2 === 0 && k.p.length >= ROTO_MIN * 2 && k.p.length <= ROTO_MAX * 2) length = k.p.length;
    if (k.p.length === length) keys.push({ t: k.t, p: k.p.map((n) => Math.min(2, Math.max(-1, n))) });
  }
  if (!keys.length) return undefined;
  keys.sort((a, b) => a.t - b.t);
  const feather = num(o.feather) ? Math.min(ROTO_MAX_FEATHER, Math.max(0, o.feather)) : 0;
  return { keys, feather, invert: o.invert === true, ...(o.follow === true ? { follow: true } : {}) };
}
