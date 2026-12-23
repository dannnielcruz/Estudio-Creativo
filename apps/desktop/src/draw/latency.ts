/** Retraso del trazo: desde que el sistema entrega el punto hasta el fotograma que lo pinta. No incluye la pantalla. */
const samples: number[] = [];
let pending = false;

export function trackStroke(eventTime: number) {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    const ms = performance.now() - eventTime;
    if (ms >= 0 && ms < 1000) samples.push(ms);
    if (samples.length > 120) samples.shift();
  });
}

/** Mediana y percentil 95 de los últimos trazos, o null si todavía no hay bastantes. */
export function strokeLatency(list: readonly number[] = samples): { median: number; p95: number } | null {
  if (list.length < 5) return null;
  const s = [...list].sort((a, b) => a - b);
  const at = (q: number) => Math.round(s[Math.min(s.length - 1, Math.floor(s.length * q))]);
  return { median: at(0.5), p95: at(0.95) };
}
