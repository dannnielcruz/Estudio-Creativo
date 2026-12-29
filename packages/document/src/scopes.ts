/** Instrumentos de video (scopes): cálculo puro sobre píxeles RGBA. */

export interface ScopeData {
  /** forma de onda de luma: `cols` columnas × 256 niveles (fila 0 = negro), conteos normalizados 0..1 */
  waveform: Float32Array;
  cols: number;
  /** parada RGB: una forma de onda por canal, con el mismo tamaño que `waveform` */
  parade: { r: Float32Array; g: Float32Array; b: Float32Array };
  /** histograma R, G, B y luma de 256 casillas, normalizados al máximo */
  hist: { r: Float32Array; g: Float32Array; b: Float32Array; y: Float32Array };
  /** vectorscopio Cb×Cr de `size`×`size`, normalizado 0..1 */
  vector: Float32Array;
  size: number;
  /** luma mínimo, medio y máximo 0..255 y % de píxeles fuera de rango (<16 o >235) */
  stats: { min: number; max: number; mean: number; clipped: number };
}

export const SCOPE_COLS = 160;
export const VECTOR_SIZE = 128;

export function computeScopes(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, cols = SCOPE_COLS, size = VECTOR_SIZE): ScopeData {
  const wave = new Float32Array(cols * 256);
  const hr = new Float32Array(256), hg = new Float32Array(256), hb = new Float32Array(256), hy = new Float32Array(256);
  const vec = new Float32Array(size * size);
  const pr = new Float32Array(cols * 256), pg = new Float32Array(cols * 256), pb = new Float32Array(cols * 256);
  let min = 255, max = 0, sum = 0, clipped = 0;
  const n = width * height;
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    const y = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const x = i % width;
    const col = Math.min(cols - 1, Math.floor((x / width) * cols)) * 256;
    wave[col + y]++; pr[col + r]++; pg[col + g]++; pb[col + b]++;
    hr[r]++; hg[g]++; hb[b]++; hy[y]++;
    // Cb/Cr (BT.709) en -0.5..0.5 → casilla
    const cb = (b - y) / 1.8556, cr = (r - y) / 1.5748;
    const vx = Math.min(size - 1, Math.max(0, Math.floor((cb / 255 + 0.5) * size)));
    const vy = Math.min(size - 1, Math.max(0, Math.floor((0.5 - cr / 255) * size)));
    vec[vy * size + vx]++;
    if (y < min) min = y; if (y > max) max = y; sum += y;
    if (y < 16 || y > 235) clipped++;
  }
  const norm = (a: Float32Array) => { let m = 0; for (const v of a) if (v > m) m = v; if (m > 0) for (let i = 0; i < a.length; i++) a[i] /= m; return a; };
  // La forma de onda y el vectorscopio se ven mejor con curva suave (raíz) para que las zonas poco pobladas se noten.
  const soft = (a: Float32Array) => { norm(a); for (let i = 0; i < a.length; i++) a[i] = Math.sqrt(a[i]); return a; };
  return {
    waveform: soft(wave), cols, parade: { r: soft(pr), g: soft(pg), b: soft(pb) }, hist: { r: norm(hr), g: norm(hg), b: norm(hb), y: norm(hy) }, vector: soft(vec), size,
    stats: n ? { min, max, mean: sum / n, clipped: (clipped / n) * 100 } : { min: 0, max: 0, mean: 0, clipped: 0 },
  };
}
