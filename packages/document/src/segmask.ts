/**
 * Máscaras de selección automática (cielo, persona): puro y sin modelo. El modelo da una probabilidad gruesa;
 * aquí se ajusta a los bordes de la foto (filtro guiado) y se guarda compacta dentro del ajuste local.
 */
import { base64ToBytes, bytesToBase64 } from "./project/base64";

export interface PackedMask { w: number; h: number; rle: string }
export const MAX_MASK_SIDE = 1024;

/** Pares (valor, repeticiones en varint) en base64. */
export function packMask(data: Uint8Array | Uint8ClampedArray, w: number, h: number): PackedMask {
  const out: number[] = [];
  for (let i = 0; i < w * h;) {
    const v = data[i]; let n = 1;
    while (i + n < w * h && data[i + n] === v) n++;
    i += n; out.push(v);
    do { out.push(n > 127 ? (n & 127) | 128 : n); n >>>= 7; } while (n);
  }
  return { w, h, rle: bytesToBase64(Uint8Array.from(out)) };
}

/** `null` si los datos no cuadran con el tamaño. */
export function unpackMask(m: PackedMask): Uint8ClampedArray | null {
  if (!m || !Number.isInteger(m.w) || !Number.isInteger(m.h) || m.w < 1 || m.h < 1 || m.w > MAX_MASK_SIDE || m.h > MAX_MASK_SIDE || typeof m.rle !== "string" || m.rle.length > m.w * m.h * 3) return null;
  let bytes: Uint8Array;
  try { bytes = base64ToBytes(m.rle); } catch { return null; }
  const out = new Uint8ClampedArray(m.w * m.h); let o = 0;
  for (let i = 0; i < bytes.length;) {
    const v = bytes[i++]; let n = 0, s = 0, b = 128;
    while (b & 128) { if (i >= bytes.length || s > 21) return null; b = bytes[i++]; n |= (b & 127) << s; s += 7; }
    if (!n || o + n > out.length) return null;
    out.fill(v, o, o + n); o += n;
  }
  return o === out.length ? out : null;
}

export function resizeMask(src: Uint8ClampedArray | Uint8Array, sw: number, sh: number, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(sh - 1, Math.max(0, ((y + 0.5) * sh) / h - 0.5)), y0 = Math.floor(fy), y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(sw - 1, Math.max(0, ((x + 0.5) * sw) / w - 0.5)), x0 = Math.floor(fx), x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
      const a = src[y0 * sw + x0] * (1 - tx) + src[y0 * sw + x1] * tx, b = src[y1 * sw + x0] * (1 - tx) + src[y1 * sw + x1] * tx;
      out[y * w + x] = a * (1 - ty) + b * ty;
    }
  }
  return out;
}

/** Media en ventana (2r+1)² con imagen integral. */
function boxMean(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += src[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; } }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const ya = Math.max(0, y - r), yb = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const xa = Math.max(0, x - r), xb = Math.min(w, x + r + 1);
      out[y * w + x] = (sum[yb * (w + 1) + xb] - sum[ya * (w + 1) + xb] - sum[yb * (w + 1) + xa] + sum[ya * (w + 1) + xa]) / ((xb - xa) * (yb - ya));
    }
  }
  return out;
}

/**
 * Filtro guiado (He et al.): pega el borde de la máscara a los bordes de la foto. `rgba` y `mask` miden w×h.
 * Endurece un poco el resultado para que el interior quede en 0 o 255.
 */
export function snapMaskToEdges(mask: Uint8ClampedArray | Uint8Array, rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, radius = Math.max(2, Math.round(Math.max(w, h) / 100)), eps = 1e-3): Uint8ClampedArray {
  const n = w * h; const I = new Float32Array(n), p = new Float32Array(n), Ip = new Float32Array(n), II = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    I[i] = (0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2]) / 255; p[i] = mask[i] / 255;
    Ip[i] = I[i] * p[i]; II[i] = I[i] * I[i];
  }
  const mI = boxMean(I, w, h, radius), mp = boxMean(p, w, h, radius), mIp = boxMean(Ip, w, h, radius), mII = boxMean(II, w, h, radius);
  const a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { a[i] = (mIp[i] - mI[i] * mp[i]) / (mII[i] - mI[i] * mI[i] + eps); b[i] = mp[i] - a[i] * mI[i]; }
  const ma = boxMean(a, w, h, radius), mb = boxMean(b, w, h, radius);
  const out = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) out[i] = Math.round(((ma[i] * I[i] + mb[i] - 0.5) * 1.6 + 0.5) * 255);
  return out;
}

/** Fracción de la imagen cubierta (0..1). */
export function maskCoverage(mask: Uint8ClampedArray | Uint8Array): number {
  let n = 0; for (let i = 0; i < mask.length; i++) if (mask[i] >= 128) n++;
  return mask.length ? n / mask.length : 0;
}
