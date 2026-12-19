/**
 * Estabilización de video (ADR 0049). Solo traslación: se mide cuánto se mueve la imagen entre fotogramas,
 * se acumula el recorrido de la cámara, se suaviza y cada fotograma se desplaza lo que le falta para seguir
 * el recorrido suave. No corrige giro, perspectiva ni efecto de obturador rodante.
 */

/** Recorrido medido de la cámara. Fracciones del ancho/alto del fotograma, acumuladas, indexadas por tiempo del medio fuente. */
export interface StabTrack {
  /** tiempo fuente (s) de la primera muestra */
  t0: number;
  /** segundos entre muestras */
  step: number;
  x: number[];
  y: number[];
}

/** Ajuste de estabilización de un clip. */
export interface ClipStabilize {
  track: StabTrack;
  /** suavizado 0–100: ventana de ~0 a ~2 s */
  smooth: number;
  /** ampliar lo justo para ocultar los bordes que deja el movimiento */
  crop: boolean;
}

export const DEFAULT_STAB_SMOOTH = 60;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * Desplazamiento (dx, dy) en píxeles tal que `b(x + dx, y + dy) ≈ a(x, y)`: cuánto se movió el contenido
 * entre `a` y `b` (grises w×h). Búsqueda por bloques con suma de diferencias y afinado subpíxel.
 */
export function estimateShift(a: ArrayLike<number>, b: ArrayLike<number>, w: number, h: number, range = 8): { dx: number; dy: number; cost: number } {
  const m = range + 1;
  const sad = (dx: number, dy: number) => {
    let s = 0, n = 0;
    for (let y = m; y < h - m; y += 1) for (let x = m; x < w - m; x += 1) { s += Math.abs(a[y * w + x] - b[(y + dy) * w + x + dx]); n++; }
    return n ? s / n : 0;
  };
  let best = Infinity, bx = 0, by = 0;
  const grid: Record<string, number> = {};
  for (let dy = -range; dy <= range; dy++) for (let dx = -range; dx <= range; dx++) {
    const c = sad(dx, dy); grid[dx + "," + dy] = c;
    if (c < best || (c === best && Math.abs(dx) + Math.abs(dy) < Math.abs(bx) + Math.abs(by))) { best = c; bx = dx; by = dy; }
  }
  const par = (l: number, c: number, r: number) => { const d = l - 2 * c + r; return d > 1e-9 ? clamp((l - r) / (2 * d), -0.5, 0.5) : 0; };
  const gx = (dx: number, dy: number) => grid[dx + "," + dy];
  let fx = 0, fy = 0;
  if (Math.abs(bx) < range) fx = par(gx(bx - 1, by), best, gx(bx + 1, by));
  if (Math.abs(by) < range) fy = par(gx(bx, by - 1), best, gx(bx, by + 1));
  return { dx: bx + fx, dy: by + fy, cost: best };
}

/** Recorrido acumulado a partir del movimiento de cada fotograma respecto al anterior (fracciones). */
export function buildTrack(motions: { dx: number; dy: number }[], t0: number, step: number): StabTrack {
  const x = [0], y = [0];
  for (const m of motions) { x.push(x[x.length - 1] + m.dx); y.push(y[y.length - 1] + m.dy); }
  return { t0, step, x: x.map((v) => Math.round(v * 1e5) / 1e5), y: y.map((v) => Math.round(v * 1e5) / 1e5) };
}

/** Ventana de suavizado en muestras (0 = sin suavizar). */
export const smoothWindow = (smooth: number, step: number) => (smooth <= 0 ? 0 : (clamp(smooth, 0, 100) / 100) * 2 / Math.max(1e-3, step));

function gaussian(src: number[], sigma: number): number[] {
  if (sigma < 0.3) return src.slice();
  const r = Math.ceil(sigma * 3), k: number[] = [];
  for (let i = -r; i <= r; i++) k.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  const n = src.length, out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let s = 0, w = 0;
    for (let j = -r; j <= r; j++) { const q = i + j; if (q < 0 || q >= n) continue; const kk = k[j + r]; s += src[q] * kk; w += kk; }
    out[i] = s / w;
  }
  return out;
}

const cache = new WeakMap<StabTrack, Map<number, { cx: number[]; cy: number[]; zoom: number }>>();
function corrections(track: StabTrack, smooth: number) {
  let m = cache.get(track); if (!m) { m = new Map(); cache.set(track, m); }
  const key = Math.round(smooth);
  let c = m.get(key);
  if (!c) {
    const sigma = smoothWindow(key, track.step) / 2;
    const sx = gaussian(track.x, sigma), sy = gaussian(track.y, sigma);
    const cx = sx.map((v, i) => v - track.x[i]), cy = sy.map((v, i) => v - track.y[i]);
    const mx = Math.max(0, ...cx.map(Math.abs)), my = Math.max(0, ...cy.map(Math.abs));
    c = { cx, cy, zoom: 1 + 2 * Math.max(mx, my) };
    m.set(key, c);
  }
  return c;
}

/** Desplazamiento (fracciones del fotograma) que hay que aplicar al fotograma del medio en `sourceTime`. */
export function stabCorrection(s: ClipStabilize, sourceTime: number): { x: number; y: number; zoom: number } {
  const c = corrections(s.track, s.smooth), n = c.cx.length;
  if (n === 0) return { x: 0, y: 0, zoom: 1 };
  const f = clamp((sourceTime - s.track.t0) / s.track.step, 0, n - 1), i = Math.floor(f), j = Math.min(n - 1, i + 1), u = f - i;
  return { x: c.cx[i] + (c.cx[j] - c.cx[i]) * u, y: c.cy[i] + (c.cy[j] - c.cy[i]) * u, zoom: s.crop ? Math.min(1.6, c.zoom) : 1 };
}

/** Cuánto se amplía el clip para ocultar los bordes (1 = nada). */
export const stabZoom = (s: ClipStabilize) => (s.crop ? Math.min(1.6, corrections(s.track, s.smooth).zoom) : 1);

/** Cuánto tiembla la cámara: desviación media del recorrido respecto a su versión suavizada, en % del ancho. Sirve para mostrar «antes/después». */
export function shakeAmount(track: StabTrack, smooth: number): { before: number; after: number } {
  const c = corrections(track, 100);
  const before = c.cx.length ? Math.sqrt(c.cx.reduce((a, v, i) => a + v * v + c.cy[i] * c.cy[i], 0) / c.cx.length) * 100 : 0;
  const k = corrections(track, smooth);
  // tras estabilizar con `smooth`, queda la parte del recorrido que el suavizado no quitó
  const hi = k.cx.length ? Math.sqrt(k.cx.reduce((a, _v, i) => a + (c.cx[i] - k.cx[i]) ** 2 + (c.cy[i] - k.cy[i]) ** 2, 0) / k.cx.length) * 100 : 0;
  return { before, after: hi };
}

/** Escala de grises reducida (w×h) de un RGBA, para medir el movimiento. */
export function toGray(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Uint8Array {
  const g = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8;
  return g;
}

/** Valida lo que viene de un archivo: recorrido finito, limitado y con la misma cantidad de muestras en x e y. */
export function sanitizeStabilize(v: unknown): ClipStabilize | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>, t = o.track as Record<string, unknown> | undefined;
  if (!t || typeof t !== "object" || !Array.isArray(t.x) || !Array.isArray(t.y)) return undefined;
  const fin = (a: unknown[]) => a.every((n) => typeof n === "number" && Number.isFinite(n));
  const n = Math.min(t.x.length, t.y.length, 200_000);
  if (n < 2 || !fin(t.x.slice(0, n)) || !fin(t.y.slice(0, n))) return undefined;
  const step = typeof t.step === "number" && t.step > 0.001 && t.step < 10 ? t.step : 0;
  const t0 = typeof t.t0 === "number" && Number.isFinite(t.t0) ? Math.max(0, t.t0) : 0;
  if (!step) return undefined;
  return {
    track: { t0, step, x: (t.x as number[]).slice(0, n).map((q) => clamp(q, -1e3, 1e3)), y: (t.y as number[]).slice(0, n).map((q) => clamp(q, -1e3, 1e3)) },
    smooth: typeof o.smooth === "number" && Number.isFinite(o.smooth) ? clamp(Math.round(o.smooth), 0, 100) : DEFAULT_STAB_SMOOTH,
    crop: o.crop !== false,
  };
}
