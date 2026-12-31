/**
 * Rotoscopía automática (ADR 0102): convierte la máscara de una persona en el mismo polígono con fotogramas clave que
 * se dibuja a mano (ADR 0096), para poder corregirlo vértice por vértice.
 */
import type { ClipRoto, RotoKey } from "./roto";
import { ROTO_MAX_KEYS } from "./roto";

/** Contorno (fracciones 0..1) de la mancha más grande de la máscara, o null si no hay ninguna apreciable. */
export function maskOutline(data: Uint8ClampedArray, w: number, h: number, threshold = 128): number[] | null {
  const label = new Int32Array(w * h), stack: number[] = [];
  let best = 0, bestArea = 0, bestStart = 0, id = 0;
  for (let s = 0; s < w * h; s++) {
    if (data[s] < threshold || label[s]) continue;
    id++; let area = 0; label[s] = id; stack.push(s);
    while (stack.length) {
      const p = stack.pop()!; area++;
      const x = p % w, y = (p - x) / w;
      const visit = (q: number) => { if (data[q] >= threshold && !label[q]) { label[q] = id; stack.push(q); } };
      if (x > 0) visit(p - 1); if (x < w - 1) visit(p + 1); if (y > 0) visit(p - w); if (y < h - 1) visit(p + w);
    }
    if (area > bestArea) { bestArea = area; best = id; bestStart = s; }
  }
  if (bestArea < w * h * 0.002) return null;
  // Seguimiento del borde (Moore): el primer píxel en orden de lectura no tiene vecino arriba ni a la izquierda.
  const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const is = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && label[y * w + x] === best;
  const sx = bestStart % w, sy = (bestStart - sx) / w;
  const out: number[] = [];
  let x = sx, y = sy, from = 6, firstDir = -1;
  for (let guard = 0; guard < w * h * 4; guard++) {
    let dir = -1;
    for (let k = 0; k < 8; k++) { const d = (from + k) % 8; if (is(x + dirs[d][0], y + dirs[d][1])) { dir = d; break; } }
    if (dir < 0) break;
    if (x === sx && y === sy) { if (firstDir < 0) firstDir = dir; else if (dir === firstDir) break; }
    out.push((x + 0.5) / w, (y + 0.5) / h);
    x += dirs[dir][0]; y += dirs[dir][1];
    from = (dir + 6) % 8;
  }
  return out.length >= 6 ? out : null;
}

/** El contorno cerrado repartido en `n` vértices a distancias iguales, empezando por el más alto. */
export function resampleOutline(p: number[], n: number): number[] {
  const count = p.length / 2;
  const len: number[] = [0];
  for (let i = 0; i < count; i++) { const j = (i + 1) % count; len.push(len[i] + Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1])); }
  const total = len[count];
  let top = 0; for (let i = 1; i < count; i++) if (p[i * 2 + 1] < p[top * 2 + 1]) top = i;
  const out: number[] = [];
  let seg = 0;
  for (let k = 0; k < n; k++) {
    const at = (len[top] + (total * k) / n) % total;
    if (at < len[seg]) seg = 0;
    while (seg < count - 1 && len[seg + 1] < at) seg++;
    const j = (seg + 1) % count, u = (at - len[seg]) / Math.max(1e-12, len[seg + 1] - len[seg]);
    out.push(p[seg * 2] + (p[j * 2] - p[seg * 2]) * u, p[seg * 2 + 1] + (p[j * 2 + 1] - p[seg * 2 + 1]) * u);
  }
  return out;
}

/** Gira la lista de vértices de `next` para que cada uno quede lo más cerca posible del mismo de `prev`. */
export function alignOutline(prev: number[], next: number[]): number[] {
  const n = next.length / 2;
  let best = 0, cost = Infinity;
  for (let shift = 0; shift < n; shift++) {
    let s = 0;
    for (let i = 0; i < n && s < cost; i++) { const j = (i + shift) % n; s += (next[j * 2] - prev[i * 2]) ** 2 + (next[j * 2 + 1] - prev[i * 2 + 1]) ** 2; }
    if (s < cost) { cost = s; best = shift; }
  }
  return [...next.slice(best * 2), ...next.slice(0, best * 2)];
}

/** Quita las claves que la interpolación entre sus vecinas ya reproduce (menos cosas que corregir a mano). */
export function thinKeys(keys: RotoKey[], tolerance = 0.006): RotoKey[] {
  if (keys.length <= 2) return keys;
  const fits = (a: number, b: number) => {
    for (let m = a + 1; m < b; m++) {
      const u = (keys[m].t - keys[a].t) / Math.max(1e-9, keys[b].t - keys[a].t);
      for (let i = 0; i < keys[m].p.length; i++) if (Math.abs(keys[m].p[i] - (keys[a].p[i] + (keys[b].p[i] - keys[a].p[i]) * u)) > tolerance) return false;
    }
    return true;
  };
  const out = [keys[0]];
  let a = 0;
  for (let b = 2; b < keys.length; b++) if (!fits(a, b)) { a = b - 1; out.push(keys[a]); }
  out.push(keys[keys.length - 1]);
  return out;
}

/** Persona perdida durante más de este tiempo: la máscara se cierra (no se recorta fondo donde no hay nadie). */
export const ROTO_HOLD = 1;

/**
 * Máscara del clip a partir de los contornos medidos (`t` en segundos del medio, `p` = null si no se vio a nadie).
 * Devuelve null si no se vio a nadie en ningún fotograma.
 */
export function buildRoto(frames: { t: number; p: number[] | null }[], vertices = 48): ClipRoto | null {
  const sorted = frames.slice().sort((a, b) => a.t - b.t);
  const shapes = sorted.map((f) => (f.p ? resampleOutline(f.p, vertices) : null));
  const first = shapes.find((s) => s);
  if (!first) return null;
  let prev = first, lastSeen = sorted[0].t;
  const keys: RotoKey[] = sorted.map((f, i) => {
    const s = shapes[i];
    if (s) { prev = alignOutline(prev, s); lastSeen = f.t; return { t: f.t, p: prev }; }
    if (f.t - lastSeen <= ROTO_HOLD) return { t: f.t, p: prev };
    const cx = prev.filter((_, k) => k % 2 === 0).reduce((a, b) => a + b, 0) / vertices, cy = prev.filter((_, k) => k % 2 === 1).reduce((a, b) => a + b, 0) / vertices;
    return { t: f.t, p: prev.map((_, k) => (k % 2 ? cy : cx)) };
  });
  let tol = 0.006, out = thinKeys(keys, tol);
  while (out.length > ROTO_MAX_KEYS) out = thinKeys(keys, (tol *= 1.5));
  const r = (n: number) => Math.round(n * 1e5) / 1e5;
  return { keys: out.map((k) => ({ t: r(k.t), p: k.p.map(r) })), feather: 0.003, invert: false };
}
