/** Volumen percibido (ITU-R BS.1770) y normalización para exportar. */

export const TARGET_LUFS = -14; // el nivel al que suelen reproducir las redes
const CEILING = 10 ** (-1 / 20); // pico máximo: -1 dBFS

/** Filtro de segundo orden sobre una copia de la señal. */
function biquad(x: Float32Array, b0: number, b1: number, b2: number, a1: number, a2: number): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
/** Ponderación K: realce de agudos y corte de graves. */
function kWeight(x: Float32Array, rate: number): Float32Array {
  let k = Math.tan((Math.PI * 1681.974450955533) / rate), q = 0.7071752369554196;
  const vh = 10 ** (3.999843853973347 / 20), vb = vh ** 0.4996667741545416;
  let a0 = 1 + k / q + k * k;
  const shelf = biquad(x, (vh + (vb * k) / q + k * k) / a0, (2 * (k * k - vh)) / a0, (vh - (vb * k) / q + k * k) / a0, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0);
  k = Math.tan((Math.PI * 38.13547087602444) / rate); q = 0.5003270373238773; a0 = 1 + k / q + k * k;
  return biquad(shelf, 1, -2, 1, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0);
}

/** Volumen integrado en LUFS; `null` si todo es silencio. */
export function loudness(channels: Float32Array[], rate: number): number | null {
  const len = channels[0]?.length ?? 0;
  if (!len) return null;
  const size = Math.min(len, Math.round(rate * 0.4)), hop = Math.max(1, Math.round(rate * 0.1));
  const power = new Float64Array(Math.floor((len - size) / hop) + 1);
  for (const ch of channels) {
    const w = kWeight(ch, rate);
    for (let b = 0; b < power.length; b++) {
      let sum = 0;
      for (let i = b * hop; i < b * hop + size; i++) sum += w[i] * w[i];
      power[b] += sum / size;
    }
  }
  const lufs = (p: number) => -0.691 + 10 * Math.log10(p);
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  // Dos compuertas: fuera el silencio y luego lo muy por debajo del promedio (así las pausas no cuentan).
  const heard = [...power].filter((p) => p > 0 && lufs(p) > -70);
  if (!heard.length) return null;
  const gate = lufs(mean(heard)) - 10;
  return lufs(mean(heard.filter((p) => lufs(p) > gate)));
}

/**
 * Lleva el audio a `target` LUFS, en el mismo búfer. Un limitador baja solo los picos que pasarían
 * de -1 dBFS, con 5 ms de anticipo y 120 ms de recuperación.
 */
export function normalizeLoudness(channels: Float32Array[], rate: number, target = TARGET_LUFS): void {
  const now = loudness(channels, rate);
  if (now === null) return;
  const gain = 10 ** (Math.min(30, target - now) / 20); // no más de +30 dB: eso ya es subir ruido
  const len = channels[0].length, need = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    let peak = 0;
    for (const ch of channels) peak = Math.max(peak, Math.abs(ch[i] * gain));
    need[i] = peak > CEILING ? CEILING / peak : 1;
  }
  // Hacia atrás: la ganancia baja poco a poco antes del pico. Hacia delante: se recupera después.
  const attack = 1 / Math.max(1, rate * 0.005), release = 1 / Math.max(1, rate * 0.12);
  for (let i = len - 2; i >= 0; i--) need[i] = Math.min(need[i], need[i + 1] + attack);
  for (let i = 1; i < len; i++) need[i] = Math.min(need[i], need[i - 1] + release);
  for (const ch of channels) for (let i = 0; i < len; i++) ch[i] *= gain * need[i];
}
