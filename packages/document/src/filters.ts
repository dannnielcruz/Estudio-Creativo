import { edges, emboss, median, minMax, radialBlur, swirl, vignetteFilter, wave } from "./filters2";

/** Filtros de imagen puros sobre RGBA (Uint8ClampedArray). Operan en el lugar y devuelven el mismo arreglo. */

export type FilterId = "blur" | "motionBlur" | "sharpen" | "noise" | "pixelate" | "invert" | "grayscale" | "posterize" | "threshold"
  | "emboss" | "edges" | "swirl" | "wave" | "vignette" | "radialBlur" | "median" | "minmax";

export interface FilterParam { key: string; label: string; min: number; max: number; step: number; def: number; unit?: string }
export interface FilterInfo { id: FilterId; label: string; params: FilterParam[] }

export const FILTERS: FilterInfo[] = [
  { id: "blur", label: "Desenfoque gaussiano", params: [{ key: "radius", label: "Radio", min: 1, max: 100, step: 1, def: 8, unit: " px" }] },
  { id: "motionBlur", label: "Desenfoque de movimiento", params: [
    { key: "angle", label: "Ángulo", min: -90, max: 90, step: 1, def: 0, unit: "°" },
    { key: "distance", label: "Distancia", min: 1, max: 200, step: 1, def: 20, unit: " px" } ] },
  { id: "sharpen", label: "Enfocar (máscara de enfoque)", params: [
    { key: "amount", label: "Cantidad", min: 1, max: 300, step: 1, def: 100, unit: "%" },
    { key: "radius", label: "Radio", min: 1, max: 20, step: 1, def: 2, unit: " px" } ] },
  { id: "noise", label: "Añadir ruido", params: [
    { key: "amount", label: "Cantidad", min: 1, max: 100, step: 1, def: 20, unit: "%" },
    { key: "mono", label: "Monocromo", min: 0, max: 1, step: 1, def: 0 } ] },
  { id: "pixelate", label: "Pixelar", params: [{ key: "size", label: "Tamaño de celda", min: 2, max: 200, step: 1, def: 12, unit: " px" }] },
  { id: "invert", label: "Invertir colores", params: [] },
  { id: "grayscale", label: "Blanco y negro", params: [] },
  { id: "posterize", label: "Posterizar", params: [{ key: "levels", label: "Niveles", min: 2, max: 32, step: 1, def: 4 }] },
  { id: "threshold", label: "Umbral", params: [{ key: "level", label: "Nivel", min: 0, max: 255, step: 1, def: 128 }] },
  { id: "emboss", label: "Relieve", params: [
    { key: "angle", label: "Ángulo de luz", min: 0, max: 360, step: 45, def: 135, unit: "°" },
    { key: "depth", label: "Profundidad", min: 1, max: 10, step: 1, def: 2 } ] },
  { id: "edges", label: "Detectar bordes", params: [
    { key: "strength", label: "Intensidad", min: 10, max: 400, step: 5, def: 100, unit: "%" },
    { key: "invert", label: "Líneas oscuras sobre blanco", min: 0, max: 1, step: 1, def: 0 } ] },
  { id: "swirl", label: "Remolino", params: [
    { key: "angle", label: "Giro", min: -720, max: 720, step: 5, def: 180, unit: "°" },
    { key: "radius", label: "Radio", min: 10, max: 150, step: 1, def: 100, unit: "%" } ] },
  { id: "wave", label: "Ondulación", params: [
    { key: "amplitude", label: "Amplitud", min: 1, max: 100, step: 1, def: 10, unit: " px" },
    { key: "wavelength", label: "Longitud de onda", min: 4, max: 400, step: 1, def: 60, unit: " px" },
    { key: "both", label: "Ambos ejes", min: 0, max: 1, step: 1, def: 0 } ] },
  { id: "vignette", label: "Viñeta", params: [
    { key: "amount", label: "Cantidad (− aclara)", min: -100, max: 100, step: 1, def: 60, unit: "%" },
    { key: "size", label: "Zona clara", min: 0, max: 95, step: 1, def: 40, unit: "%" } ] },
  { id: "radialBlur", label: "Desenfoque radial", params: [
    { key: "amount", label: "Intensidad", min: 1, max: 100, step: 1, def: 30, unit: "%" },
    { key: "spin", label: "Giro (si no, zoom)", min: 0, max: 1, step: 1, def: 0 } ] },
  { id: "minmax", label: "Mínimo / máximo", params: [
    { key: "radius", label: "Radio", min: 1, max: 20, step: 1, def: 2, unit: " px" },
    { key: "max", label: "Máximo (si no, mínimo)", min: 0, max: 1, step: 1, def: 0 } ] },
  { id: "median", label: "Mediana (quitar ruido)", params: [{ key: "radius", label: "Radio", min: 1, max: 4, step: 1, def: 1, unit: " px" }] },
];

export const filterInfo = (id: FilterId) => FILTERS.find((f) => f.id === id)!;
export const defaultParams = (id: FilterId): Record<string, number> => Object.fromEntries(filterInfo(id).params.map((p) => [p.key, p.def]));

/** Desenfoque de caja separable sobre `ch` canales (float), radio entero, con bordes repetidos. */
function boxBlur(src: Float32Array, w: number, h: number, r: number, horizontal: boolean): Float32Array {
  const out = new Float32Array(src.length);
  const n = r * 2 + 1;
  const len = horizontal ? w : h, lines = horizontal ? h : w;
  for (let line = 0; line < lines; line++) {
    for (let c = 0; c < 4; c++) {
      const at = (i: number) => {
        const k = Math.min(len - 1, Math.max(0, i));
        return src[((horizontal ? line * w + k : k * w + line) << 2) + c];
      };
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < len; i++) {
        out[((horizontal ? line * w + i : i * w + line) << 2) + c] = sum / n;
        sum += at(i + r + 1) - at(i - r);
      }
    }
  }
  return out;
}

function toPremult(d: Uint8ClampedArray): Float32Array {
  const f = new Float32Array(d.length);
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; f[i] = d[i] * a; f[i + 1] = d[i + 1] * a; f[i + 2] = d[i + 2] * a; f[i + 3] = d[i + 3]; }
  return f;
}
function fromPremult(f: Float32Array, d: Uint8ClampedArray) {
  for (let i = 0; i < d.length; i += 4) {
    const a = f[i + 3] / 255;
    if (a <= 0.0001) { d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0; continue; }
    d[i] = f[i] / a; d[i + 1] = f[i + 1] / a; d[i + 2] = f[i + 2] / a; d[i + 3] = f[i + 3];
  }
}

/** Gaussiano aproximado con tres pasadas de caja (radio total ≈ `radius`). */
function gaussianFloat(f: Float32Array, w: number, h: number, radius: number): Float32Array {
  const r = Math.max(1, Math.round(radius / 1.7));
  let cur = f;
  for (let i = 0; i < 3; i++) cur = boxBlur(boxBlur(cur, w, h, r, true), w, h, r, false);
  return cur;
}

export function gaussianBlur(d: Uint8ClampedArray, w: number, h: number, radius: number) {
  fromPremult(gaussianFloat(toPremult(d), w, h, radius), d);
  return d;
}

export function motionBlur(d: Uint8ClampedArray, w: number, h: number, angleDeg: number, distance: number) {
  const f = toPremult(d); const out = new Float32Array(f.length);
  const a = (angleDeg * Math.PI) / 180, dx = Math.cos(a), dy = -Math.sin(a);
  const n = Math.max(1, Math.round(distance));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, al = 0;
    for (let k = 0; k < n; k++) {
      const t = k - (n - 1) / 2;
      const sx = Math.min(w - 1, Math.max(0, Math.round(x + dx * t))), sy = Math.min(h - 1, Math.max(0, Math.round(y + dy * t)));
      const i = (sy * w + sx) * 4; r += f[i]; g += f[i + 1]; b += f[i + 2]; al += f[i + 3];
    }
    const o = (y * w + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = al / n;
  }
  fromPremult(out, d);
  return d;
}

/** Máscara de enfoque: original + cantidad × (original − desenfocado). El alfa no cambia. */
export function sharpen(d: Uint8ClampedArray, w: number, h: number, amountPct: number, radius: number) {
  const blurred = gaussianFloat(toPremult(d), w, h, radius);
  const k = amountPct / 100;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255; if (a <= 0) continue;
    for (let c = 0; c < 3; c++) { const orig = d[i + c]; const bl = blurred[i + c] / a; d[i + c] = orig + k * (orig - bl); }
  }
  return d;
}

/** Ruido determinista (misma semilla = mismo resultado). */
export function addNoise(d: Uint8ClampedArray, amountPct: number, mono: boolean, seed = 1) {
  let s = seed >>> 0 || 1;
  const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 - 0.5; };
  const amp = (amountPct / 100) * 255;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    if (mono) { const n = rnd() * amp; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    else { d[i] += rnd() * amp; d[i + 1] += rnd() * amp; d[i + 2] += rnd() * amp; }
  }
  return d;
}

export function pixelate(d: Uint8ClampedArray, w: number, h: number, size: number) {
  const s = Math.max(1, Math.round(size));
  for (let by = 0; by < h; by += s) for (let bx = 0; bx < w; bx += s) {
    const x1 = Math.min(w, bx + s), y1 = Math.min(h, by + s);
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) { const i = (y * w + x) * 4; const al = d[i + 3]; r += d[i] * al; g += d[i + 1] * al; b += d[i + 2] * al; a += al; n++; }
    const al = n ? a / n : 0;
    const cr = a ? r / a : 0, cg = a ? g / a : 0, cb = a ? b / a : 0;
    for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) { const i = (y * w + x) * 4; d[i] = cr; d[i + 1] = cg; d[i + 2] = cb; d[i + 3] = al; }
  }
  return d;
}

export function invert(d: Uint8ClampedArray) { for (let i = 0; i < d.length; i += 4) { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; } return d; }
export function grayscale(d: Uint8ClampedArray) {
  for (let i = 0; i < d.length; i += 4) { const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; d[i] = d[i + 1] = d[i + 2] = y; }
  return d;
}
export function posterize(d: Uint8ClampedArray, levels: number) {
  const n = Math.max(2, Math.round(levels)) - 1;
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) d[i + c] = Math.round(Math.round((d[i + c] / 255) * n) * (255 / n));
  return d;
}
export function threshold(d: Uint8ClampedArray, level: number) {
  for (let i = 0; i < d.length; i += 4) { const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; d[i] = d[i + 1] = d[i + 2] = y >= level ? 255 : 0; }
  return d;
}

/** Aplica un filtro por id con sus parámetros (los que falten toman su valor por defecto). */
export function applyFilter(id: FilterId, d: Uint8ClampedArray, w: number, h: number, params: Record<string, number> = {}): Uint8ClampedArray {
  const p = { ...defaultParams(id), ...params };
  switch (id) {
    case "blur": return gaussianBlur(d, w, h, p.radius);
    case "motionBlur": return motionBlur(d, w, h, p.angle, p.distance);
    case "sharpen": return sharpen(d, w, h, p.amount, p.radius);
    case "noise": return addNoise(d, p.amount, p.mono >= 1);
    case "pixelate": return pixelate(d, w, h, p.size);
    case "invert": return invert(d);
    case "grayscale": return grayscale(d);
    case "posterize": return posterize(d, p.levels);
    case "threshold": return threshold(d, p.level);
    case "emboss": return emboss(d, w, h, p.angle, p.depth);
    case "edges": return edges(d, w, h, p.strength, p.invert >= 1);
    case "swirl": return swirl(d, w, h, p.angle, p.radius);
    case "wave": return wave(d, w, h, p.amplitude, p.wavelength, p.both >= 1);
    case "vignette": return vignetteFilter(d, w, h, p.amount, p.size);
    case "radialBlur": return radialBlur(d, w, h, p.amount, p.spin >= 1);
    case "median": return median(d, w, h, p.radius);
    case "minmax": return minMax(d, w, h, p.radius, p.max >= 0.5);
  }
}
