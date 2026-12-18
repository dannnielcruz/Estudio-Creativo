/** Medición ligera de rendimiento. Siempre activa (costo ~0); la prueba de estrés (perf/stress.mjs) la lee de `window.__perf`. */
export interface PerfSample { name: string; ms: number; at: number; extra?: Record<string, number> }

const samples: PerfSample[] = [];
const MAX = 5000;

export function record(name: string, ms: number, extra?: Record<string, number>) {
  samples.push({ name, ms, at: performance.now(), extra });
  if (samples.length > MAX) samples.splice(0, samples.length - MAX);
}

/** Ejecuta `fn` midiendo su duración (sincrónica o asíncrona). */
export function measure<T>(name: string, fn: () => T): T {
  const t0 = performance.now();
  const r = fn();
  if (r instanceof Promise) return r.finally(() => record(name, performance.now() - t0)) as T;
  record(name, performance.now() - t0);
  return r;
}

export const perfApi = {
  samples: () => samples.slice(),
  clear: () => { samples.length = 0; },
  /** Se completa con las estadísticas de bitmaps (render.ts). */
  bitmapStats: (() => ({ count: 0, bytes: 0 })) as () => { count: number; bytes: number },
  /** Estadísticas de versiones de pintura (raster.ts). */
  rasterStats: (() => ({ versions: 0, cached: 0, cachedBytes: 0, patchBytes: 0 })) as () => { versions: number; cached: number; cachedBytes: number; patchBytes: number },
  setBudgetMB: ((_mb: number) => {}) as (mb: number) => void,
};

if (typeof window !== "undefined") (window as unknown as Record<string, unknown>).__perf = perfApi;
