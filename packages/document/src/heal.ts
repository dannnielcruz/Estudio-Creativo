/** Curación: corrector (textura de un origen con el tono del destino), curación puntual (relleno por difusión) y ojos rojos. */
import { falloff, type Cover, type Region } from "./retouch";

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Pincel corrector: copia el detalle del origen (píxel menos su paso bajo) sobre el paso bajo del destino.
 * `lp` es la instantánea desenfocada (mismo tamaño que `src`), así que luz y color se adaptan al entorno.
 */
export function stampHeal(dst: Region, src: Region, lp: Uint8ClampedArray, cx: number, cy: number, ox: number, oy: number, radius: number, hardness: number, strength: number, cover?: Cover) {
  const x0 = Math.max(dst.x, Math.floor(cx - radius)), x1 = Math.min(dst.x + dst.width, Math.ceil(cx + radius));
  const y0 = Math.max(dst.y, Math.floor(cy - radius)), y1 = Math.min(dst.y + dst.height, Math.ceil(cy + radius));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const w = falloff(Math.hypot(x + 0.5 - cx, y + 0.5 - cy), radius, hardness) * (cover ? cover(x, y) : 1);
    if (w <= 0) continue;
    const sx = Math.round(x + ox), sy = Math.round(y + oy);
    if (sx < src.x || sy < src.y || sx >= src.x + src.width || sy >= src.y + src.height) continue;
    const i = ((y - dst.y) * dst.width + (x - dst.x)) * 4, j = ((sy - src.y) * src.width + (sx - src.x)) * 4;
    const k = ((y - dst.y) * dst.width + (x - dst.x)) * 4; // el paso bajo comparte la geometría del destino
    const t = w * strength;
    for (let c = 0; c < 3; c++) {
      const v = lp[k + c] + (src.data[j + c] - lp[j + c]);
      dst.data[i + c] = lerp(dst.data[i + c], Math.max(0, Math.min(255, v)), t);
    }
    dst.data[i + 3] = lerp(dst.data[i + 3], src.data[j + 3], t);
  }
}

/**
 * Curación puntual: rellena el círculo (cx, cy, radius) con el entorno por difusión (Jacobi), sin elegir origen.
 * Quita manchas, granos y polvo. Trabaja sobre `dst` directamente.
 */
export function stampSpot(dst: Region, cx: number, cy: number, radius: number, hardness: number, strength: number, cover?: Cover) {
  const R = Math.max(1, radius);
  const bx0 = Math.max(dst.x, Math.floor(cx - R) - 1), bx1 = Math.min(dst.x + dst.width, Math.ceil(cx + R) + 1);
  const by0 = Math.max(dst.y, Math.floor(cy - R) - 1), by1 = Math.min(dst.y + dst.height, Math.ceil(cy + R) + 1);
  const bw = bx1 - bx0, bh = by1 - by0;
  if (bw < 3 || bh < 3) return;
  const idx = (x: number, y: number) => ((y - dst.y) * dst.width + (x - dst.x)) * 4;
  const inside = new Uint8Array(bw * bh);
  const buf = new Float32Array(bw * bh * 4);
  const sum = [0, 0, 0, 0]; let n = 0;
  for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) {
    const l = (y - by0) * bw + (x - bx0), isIn = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < R;
    inside[l] = isIn ? 1 : 0;
    for (let c = 0; c < 4; c++) buf[l * 4 + c] = dst.data[idx(x, y) + c];
    if (!isIn) { for (let c = 0; c < 4; c++) sum[c] += buf[l * 4 + c]; n++; }
  }
  if (!n) return;
  for (let l = 0; l < bw * bh; l++) if (inside[l]) for (let c = 0; c < 4; c++) buf[l * 4 + c] = sum[c] / n;
  const iters = Math.min(160, Math.max(20, Math.round(R * 3)));
  const next = new Float32Array(buf);
  for (let it = 0; it < iters; it++) {
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const l = y * bw + x;
      if (!inside[l]) continue;
      const xl = Math.max(0, x - 1), xr = Math.min(bw - 1, x + 1), yu = Math.max(0, y - 1), yd = Math.min(bh - 1, y + 1);
      for (let c = 0; c < 4; c++) next[l * 4 + c] = (buf[(y * bw + xl) * 4 + c] + buf[(y * bw + xr) * 4 + c] + buf[(yu * bw + x) * 4 + c] + buf[(yd * bw + x) * 4 + c]) / 4;
    }
    buf.set(next);
  }
  for (let y = by0; y < by1; y++) for (let x = bx0; x < bx1; x++) {
    const l = (y - by0) * bw + (x - bx0);
    if (!inside[l]) continue;
    const w = falloff(Math.hypot(x + 0.5 - cx, y + 0.5 - cy), R, hardness) * (cover ? cover(x, y) : 1) * strength;
    if (w <= 0) continue;
    const i = idx(x, y);
    for (let c = 0; c < 4; c++) dst.data[i + c] = lerp(dst.data[i + c], buf[l * 4 + c], w);
  }
}

/** Ojos rojos: donde el rojo domina claramente al resto, lo baja al nivel del mayor de verde/azul y oscurece un poco. */
export function stampRedEye(dst: Region, cx: number, cy: number, radius: number, hardness: number, strength: number, cover?: Cover) {
  const x0 = Math.max(dst.x, Math.floor(cx - radius)), x1 = Math.min(dst.x + dst.width, Math.ceil(cx + radius));
  const y0 = Math.max(dst.y, Math.floor(cy - radius)), y1 = Math.min(dst.y + dst.height, Math.ceil(cy + radius));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const w = falloff(Math.hypot(x + 0.5 - cx, y + 0.5 - cy), radius, hardness) * (cover ? cover(x, y) : 1);
    if (w <= 0) continue;
    const i = ((y - dst.y) * dst.width + (x - dst.x)) * 4;
    if (dst.data[i + 3] === 0) continue;
    const r = dst.data[i], m = Math.max(dst.data[i + 1], dst.data[i + 2]);
    const red = r - m;
    if (red < 25 || r < m * 1.4) continue;
    const target = m * 0.85;
    const k = Math.min(1, red / 90) * w * strength;
    dst.data[i] = lerp(r, target, k);
    dst.data[i + 1] = lerp(dst.data[i + 1], dst.data[i + 1] * 0.85, k);
    dst.data[i + 2] = lerp(dst.data[i + 2], dst.data[i + 2] * 0.85, k);
  }
}
