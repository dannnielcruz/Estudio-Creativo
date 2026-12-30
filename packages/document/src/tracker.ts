/**
 * Seguimiento de un punto en video (ADR 0083). Se elige un punto en un fotograma y se busca el mismo dibujo
 * (una plantilla pequeña) en los fotogramas siguientes y anteriores. Todo es local y sin IA. No sigue giros
 * ni cambios grandes de tamaño; si el dibujo se pierde, el punto se queda donde estaba.
 */

/** Recorrido del punto, en fracciones del fotograma fuente completo, indexado por tiempo del medio. */
export interface PointTrack {
  t0: number;
  step: number;
  x: number[];
  y: number[];
  /** muestras en las que el punto no se encontró con seguridad */
  lost: number;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Diferencia media (0–255) a partir de la cual se considera que el punto se perdió. */
export const LOST_DIFF = 28;

interface Patch { d: Float32Array; size: number }

function patchAt(f: ArrayLike<number>, w: number, h: number, cx: number, cy: number, r: number): Patch {
  const size = r * 2 + 1, d = new Float32Array(size * size);
  let mean = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = f[clamp(cy + y - r, 0, h - 1) * w + clamp(cx + x - r, 0, w - 1)];
    d[y * size + x] = v; mean += v;
  }
  mean /= d.length;
  for (let i = 0; i < d.length; i++) d[i] -= mean; // sin la media: aguanta cambios de luz
  return { d, size };
}

const diff = (a: Patch, b: Patch) => { let s = 0; for (let i = 0; i < a.d.length; i++) s += Math.abs(a.d[i] - b.d[i]); return s / a.d.length; };

export interface PointTracker {
  /** Busca el punto en el siguiente fotograma (grises w×h). */
  next(frame: ArrayLike<number>): { x: number; y: number; lost: boolean };
}

/** Seguidor a partir del primer fotograma; `px`, `py` en píxeles del fotograma reducido. */
export function createPointTracker(first: ArrayLike<number>, w: number, h: number, px: number, py: number, radius = 8, range = 14): PointTracker {
  let x = clamp(px, 0, w - 1), y = clamp(py, 0, h - 1), vx = 0, vy = 0;
  const tpl = patchAt(first, w, h, Math.round(x), Math.round(y), radius);
  return {
    next(frame) {
      // se busca alrededor de donde apunta el movimiento anterior
      const gx = Math.round(x + vx), gy = Math.round(y + vy);
      const span = range * 2 + 1, cost = new Float32Array(span * span);
      let best = Infinity, bx = 0, by = 0;
      for (let dy = -range; dy <= range; dy++) for (let dx = -range; dx <= range; dx++) {
        const cx = gx + dx, cy = gy + dy;
        const c = cx < 0 || cy < 0 || cx >= w || cy >= h ? 1e9 : diff(tpl, patchAt(frame, w, h, cx, cy, radius));
        cost[(dy + range) * span + dx + range] = c;
        if (c < best) { best = c; bx = dx; by = dy; }
      }
      if (best > LOST_DIFF) { vx = 0; vy = 0; return { x, y, lost: true }; }
      const at = (dx: number, dy: number) => cost[(dy + range) * span + dx + range];
      const par = (l: number, c: number, r: number) => { const d = l - 2 * c + r; return d > 1e-6 && l < 1e8 && r < 1e8 ? clamp((l - r) / (2 * d), -0.5, 0.5) : 0; };
      const nx = gx + bx + (Math.abs(bx) < range ? par(at(bx - 1, by), best, at(bx + 1, by)) : 0);
      const ny = gy + by + (Math.abs(by) < range ? par(at(bx, by - 1), best, at(bx, by + 1)) : 0);
      vx = nx - x; vy = ny - y; x = nx; y = ny;
      // la plantilla se adapta despacio, solo cuando la coincidencia es buena (evita que se vaya corriendo)
      if (best < LOST_DIFF / 3) { const p = patchAt(frame, w, h, Math.round(x), Math.round(y), radius); for (let i = 0; i < tpl.d.length; i++) tpl.d[i] = tpl.d[i] * 0.9 + p.d[i] * 0.1; }
      return { x, y, lost: false };
    },
  };
}

/** Posición (fracciones) del punto en `sourceTime`. */
export function trackAt(t: PointTrack, sourceTime: number): { x: number; y: number } {
  const n = t.x.length;
  const f = clamp((sourceTime - t.t0) / t.step, 0, n - 1), i = Math.floor(f), j = Math.min(n - 1, i + 1), u = f - i;
  return { x: t.x[i] + (t.x[j] - t.x[i]) * u, y: t.y[i] + (t.y[j] - t.y[i]) * u };
}

export function sanitizeTracker(v: unknown): PointTrack | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.x) || !Array.isArray(o.y)) return undefined;
  const n = Math.min(o.x.length, o.y.length, 200_000);
  const x = o.x.slice(0, n) as unknown[], y = o.y.slice(0, n) as unknown[];
  const fin = (a: unknown[]) => a.every((q) => typeof q === "number" && Number.isFinite(q));
  const step = typeof o.step === "number" && o.step > 0.001 && o.step < 10 ? o.step : 0;
  if (n < 2 || !step || !fin(x) || !fin(y)) return undefined;
  return {
    t0: typeof o.t0 === "number" && Number.isFinite(o.t0) ? Math.max(0, o.t0) : 0, step,
    x: (x as number[]).map((q) => clamp(q, -1, 2)), y: (y as number[]).map((q) => clamp(q, -1, 2)),
    lost: typeof o.lost === "number" && o.lost > 0 ? Math.min(n, Math.round(o.lost)) : 0,
  };
}
