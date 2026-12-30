/**
 * Reducción de ruido del audio (ADR 0086): puerta espectral local, sin IA. Mide el ruido de fondo constante
 * (zumbido, ventilador, siseo) en los tramos más callados y lo resta frecuencia por frecuencia. No quita
 * ruidos sueltos (golpes, voces de fondo).
 */
const N = 1024, HOP = 256, BINS = N / 2 + 1;

/** FFT radix-2 en el sitio; `inverse` sin dividir por N. */
function fft(re: Float64Array, im: Float64Array, inverse: boolean) {
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const a = re[i]; re[i] = re[j]; re[j] = a; const b = im[i]; im[i] = im[j]; im[j] = b; }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

const WINDOW = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));

/**
 * Limpia un canal. `amount` 0..1. Es un generador que cede cada cierto número de bloques (para no congelar la
 * interfaz con audios largos) y devuelve el resultado.
 */
export function* denoiseSteps(input: Float32Array, amount: number, every = 200): Generator<void, Float32Array, void> {
  const a = Math.min(1, Math.max(0, amount));
  const out = new Float32Array(input.length);
  if (!a || input.length < N) { out.set(input); return out; }
  // se rellena a los lados para que los bordes se reconstruyan enteros
  const frames = Math.ceil((input.length + N) / HOP);
  const at = (i: number) => (i < 0 || i >= input.length ? 0 : input[i]);
  const re = new Float64Array(N), im = new Float64Array(N);
  const load = (f: number) => { const start = f * HOP - (N - HOP); for (let i = 0; i < N; i++) { re[i] = at(start + i) * WINDOW[i]; im[i] = 0; } return start; };
  // 1) energía de cada bloque; el perfil de ruido sale de los más callados
  const energy = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    const s = f * HOP - (N - HOP); let e = 0;
    for (let i = 0; i < N; i++) { const v = at(s + i); e += v * v; }
    energy[f] = e;
  }
  const inside = Array.from({ length: frames }, (_, f) => f).filter((f) => f * HOP - (N - HOP) >= 0 && f * HOP + HOP <= input.length && energy[f] > 1e-10);
  inside.sort((x, y) => energy[x] - energy[y]);
  const quiet = inside.slice(0, Math.max(4, Math.min(400, Math.floor(inside.length * 0.1))));
  if (!quiet.length) { out.set(input); return out; }
  const noise = new Float64Array(BINS);
  for (const f of quiet) { load(f); fft(re, im, false); for (let k = 0; k < BINS; k++) noise[k] += Math.hypot(re[k], im[k]) / quiet.length; }
  // 2) restar el perfil, con un suelo y suavizando en el tiempo para que no «burbujee»
  const over = 1 + 2 * a, floor = 1 - 0.95 * a;
  const gain = new Float64Array(BINS).fill(1), raw = new Float64Array(BINS);
  const norm = new Float32Array(input.length);
  for (let f = 0; f < frames; f++) {
    const start = load(f);
    fft(re, im, false);
    for (let k = 0; k < BINS; k++) { const m = Math.hypot(re[k], im[k]); raw[k] = m > 1e-12 ? Math.max(floor, 1 - (over * noise[k]) / m) : floor; }
    for (let k = 0; k < BINS; k++) {
      const g = (raw[Math.max(0, k - 1)] + raw[k] * 2 + raw[Math.min(BINS - 1, k + 1)]) / 4;
      gain[k] = g > gain[k] ? g : gain[k] * 0.6 + g * 0.4; // abre enseguida, cierra despacio
      re[k] *= gain[k]; im[k] *= gain[k];
      if (k > 0 && k < N / 2) { re[N - k] *= gain[k]; im[N - k] *= gain[k]; }
    }
    fft(re, im, true);
    for (let i = 0; i < N; i++) {
      const j = start + i; if (j < 0 || j >= input.length) continue;
      out[j] += (re[i] / N) * WINDOW[i]; norm[j] += WINDOW[i] * WINDOW[i];
    }
    if (f % every === every - 1) yield;
  }
  for (let i = 0; i < out.length; i++) out[i] = norm[i] > 1e-9 ? out[i] / norm[i] : input[i];
  return out;
}

export function denoise(input: Float32Array, amount: number): Float32Array {
  const g = denoiseSteps(input, amount);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}
