import type { MotionFx } from "./motion";

/** Ondas, tinte y ruido sobre píxeles RGBA (en sitio). `scale` pasa de px de documento a px del lienzo. */
export function applyMotionFx(data: Uint8ClampedArray, width: number, height: number, fx: MotionFx, scale = 1): void {
  if (fx.waveAmp > 0) wave(data, width, height, fx.waveAmp * scale, fx.waveLength * scale, fx.wavePhase);
  if (fx.tint > 0) tint(data, fx.tintHue, fx.tint);
  if (fx.grad > 0) gradient(data, width, height, fx);
  if (fx.noise > 0) noise(data, width, fx.noise, fx.seed);
}

/** Desplaza cada fila hacia los lados siguiendo una senoide. */
function wave(data: Uint8ClampedArray, width: number, height: number, amp: number, length: number, phase: number) {
  const row = new Uint8ClampedArray(width * 4);
  for (let y = 0; y < height; y++) {
    const shift = Math.round(amp * Math.sin((y / length) * Math.PI * 2 + phase));
    if (!shift) continue;
    const at = y * width * 4;
    row.set(data.subarray(at, at + width * 4));
    data.fill(0, at, at + width * 4);
    const from = Math.max(0, -shift), to = Math.min(width, width - shift);
    if (to > from) data.set(row.subarray(from * 4, to * 4), at + (from + shift) * 4);
  }
}

const rgbOfHue = (hue: number) => [0, 8, 4].map((n) => { const k = (n + hue / 30) % 12; return 0.5 - 0.5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); });

/** Degradado sobre la capa: va de un tono a otro a lo largo del ángulo, medido sobre lo que la capa ocupa. */
function gradient(data: Uint8ClampedArray, width: number, height: number, fx: MotionFx) {
  const a = (fx.gradAngle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < width * height; i++) {
    if (!data[i * 4 + 3]) continue;
    const d = (i % width) * dx + Math.floor(i / width) * dy;
    lo = Math.min(lo, d); hi = Math.max(hi, d);
  }
  const from = rgbOfHue(fx.gradHue), to = rgbOfHue(fx.gradHue2), span = hi - lo || 1;
  for (let i = 0; i < width * height; i++) {
    if (!data[i * 4 + 3]) continue;
    const t = ((i % width) * dx + Math.floor(i / width) * dy - lo) / span;
    for (let c = 0; c < 3; c++) data[i * 4 + c] += ((from[c] + (to[c] - from[c]) * t) * 255 - data[i * 4 + c]) * fx.grad;
  }
}

function tint(data: Uint8ClampedArray, hue: number, amount: number) {
  const color = rgbOfHue(hue);
  // Se conserva la luz del píxel y se cambia su color.
  const colorLuma = 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const luma = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
    for (let c = 0; c < 3; c++) {
      const to = luma <= colorLuma ? (color[c] * luma) / colorLuma : color[c] + (1 - color[c]) * ((luma - colorLuma) / (1 - colorLuma));
      data[i + c] = data[i + c] + (to * 255 - data[i + c]) * amount;
    }
  }
}

function noise(data: Uint8ClampedArray, width: number, amount: number, seed: number) {
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const p = i / 4, x = p % width, y = (p - x) / width;
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed + 1, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    const n = (((h ^ (h >>> 16)) >>> 0) / 4294967295 - 0.5) * amount * 255;
    data[i] += n; data[i + 1] += n; data[i + 2] += n;
  }
}
