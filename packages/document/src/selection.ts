import { floodFill } from "./photo";

/** Máscara de selección recortada a su caja: `data[y * width + x]` es la cobertura 0..255 del píxel (x0 + x, y0 + y). */
export interface Mask { x: number; y: number; width: number; height: number; data: Uint8ClampedArray }
export interface MaskBox { x: number; y: number; width: number; height: number }
export type MaskMode = "replace" | "add" | "subtract" | "intersect";

const empty = (): Mask => ({ x: 0, y: 0, width: 0, height: 0, data: new Uint8ClampedArray(0) });
export const maskIsEmpty = (m: Mask | null | undefined) => !m || m.width === 0 || m.height === 0;

/** Cobertura (0..255) en un punto del documento. */
export function maskAt(m: Mask, px: number, py: number): number {
  const x = Math.floor(px) - m.x, y = Math.floor(py) - m.y;
  return x < 0 || y < 0 || x >= m.width || y >= m.height ? 0 : m.data[y * m.width + x];
}

/** Recorta la máscara a la caja de píxeles con cobertura > 0. */
export function trimMask(m: Mask): Mask {
  let x0 = m.width, y0 = m.height, x1 = -1, y1 = -1;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (m.data[y * m.width + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return empty();
  if (x0 === 0 && y0 === 0 && x1 === m.width - 1 && y1 === m.height - 1) return m;
  const w = x1 - x0 + 1, h = y1 - y0 + 1; const data = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) data.set(m.data.subarray((y + y0) * m.width + x0, (y + y0) * m.width + x0 + w), y * w);
  return { x: m.x + x0, y: m.y + y0, width: w, height: h, data };
}

const clipBox = (b: MaskBox, W: number, H: number): MaskBox => {
  const x0 = Math.max(0, Math.floor(b.x)), y0 = Math.max(0, Math.floor(b.y));
  const x1 = Math.min(W, Math.ceil(b.x + b.width)), y1 = Math.min(H, Math.ceil(b.y + b.height));
  return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
};

export function rectMask(b: MaskBox, W: number, H: number): Mask {
  const c = clipBox(b, W, H);
  return c.width ? { ...c, data: new Uint8ClampedArray(c.width * c.height).fill(255) } : empty();
}

export function ellipseMask(b: MaskBox, W: number, H: number): Mask {
  const c = clipBox(b, W, H); if (!c.width) return empty();
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2, rx = b.width / 2, ry = b.height / 2;
  const data = new Uint8ClampedArray(c.width * c.height);
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const dx = (c.x + x + 0.5 - cx) / rx, dy = (c.y + y + 0.5 - cy) / ry;
    if (dx * dx + dy * dy <= 1) data[y * c.width + x] = 255;
  }
  return trimMask({ ...c, data });
}

/** Lazo: relleno par-impar de un polígono (puntos en coordenadas del documento). */
export function polygonMask(pts: { x: number; y: number }[], W: number, H: number): Mask {
  if (pts.length < 3) return empty();
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const c = clipBox({ x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }, W, H);
  if (!c.width) return empty();
  const data = new Uint8ClampedArray(c.width * c.height);
  for (let y = 0; y < c.height; y++) {
    const yy = c.y + y + 0.5; const cross: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a.y <= yy && b.y > yy) || (b.y <= yy && a.y > yy)) cross.push(a.x + ((yy - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
    cross.sort((p, q) => p - q);
    for (let k = 0; k + 1 < cross.length; k += 2) {
      const xa = Math.max(c.x, Math.round(cross[k] - 0.5 + 0.5)), xb = Math.min(c.x + c.width, Math.round(cross[k + 1] - 0.5 + 0.5));
      for (let x = xa; x < xb; x++) data[y * c.width + (x - c.x)] = 255;
    }
  }
  return trimMask({ ...c, data });
}

/** Varita mágica: región contigua de color parecido en una imagen RGBA del tamaño del documento. */
export function wandMask(rgba: Uint8ClampedArray, W: number, H: number, x: number, y: number, tolerance: number, contiguous = true): Mask {
  const { mask, bounds } = contiguous ? floodFill(rgba, W, H, x, y, tolerance) : matchColor(rgba, W, H, x, y, tolerance);
  if (!bounds) return empty();
  const data = new Uint8ClampedArray(bounds.width * bounds.height);
  for (let yy = 0; yy < bounds.height; yy++) for (let xx = 0; xx < bounds.width; xx++) if (mask[(bounds.y + yy) * W + bounds.x + xx]) data[yy * bounds.width + xx] = 255;
  return { ...bounds, data };
}

/** «Gama de colores»: todos los píxeles parecidos al pulsado, estén o no conectados (misma medida que el bote). */
function matchColor(rgba: Uint8ClampedArray, W: number, H: number, x: number, y: number, tolerance: number) {
  const mask = new Uint8Array(W * H), at = (y * W + x) * 4;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < W * H; i++) {
    let diff = 0;
    for (let c = 0; c < 4; c++) diff = Math.max(diff, Math.abs(rgba[i * 4 + c] - rgba[at + c]));
    if (diff > tolerance) continue;
    mask[i] = 1;
    const px = i % W, py = (i - px) / W;
    x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py);
  }
  return { mask, bounds: x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 } };
}

/** Combina dos máscaras (reemplazar, añadir, restar, intersecar). */
export function combineMasks(a: Mask | null, b: Mask, mode: MaskMode): Mask {
  if (mode === "replace" || maskIsEmpty(a)) return mode === "subtract" || mode === "intersect" ? empty() : b;
  const A = a as Mask;
  if (maskIsEmpty(b)) return mode === "intersect" ? empty() : A;
  const x0 = Math.min(A.x, b.x), y0 = Math.min(A.y, b.y), x1 = Math.max(A.x + A.width, b.x + b.width), y1 = Math.max(A.y + A.height, b.y + b.height);
  const w = x1 - x0, h = y1 - y0; const data = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const va = maskAt(A, x0 + x, y0 + y), vb = maskAt(b, x0 + x, y0 + y);
    data[y * w + x] = mode === "add" ? Math.max(va, vb) : mode === "subtract" ? Math.round((va * (255 - vb)) / 255) : Math.min(va, vb);
  }
  return trimMask({ x: x0, y: y0, width: w, height: h, data });
}

export function invertMask(m: Mask | null, W: number, H: number): Mask {
  const data = new Uint8ClampedArray(W * H).fill(255);
  if (m) for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) { const X = m.x + x, Y = m.y + y; if (X >= 0 && Y >= 0 && X < W && Y < H) data[Y * W + X] = 255 - m.data[y * m.width + x]; }
  return trimMask({ x: 0, y: 0, width: W, height: H, data });
}

/** Ampliar (grow > 0) o contraer (grow < 0) con un cuadrado de radio |grow| (filtro máximo/mínimo separable). */
export function growMask(m: Mask, grow: number, W: number, H: number): Mask {
  const r = Math.round(Math.abs(grow)); if (!r || maskIsEmpty(m)) return m;
  const expand = grow > 0;
  const pad = expand ? r : 0;
  const x0 = Math.max(0, m.x - pad), y0 = Math.max(0, m.y - pad), x1 = Math.min(W, m.x + m.width + pad), y1 = Math.min(H, m.y + m.height + pad);
  const w = x1 - x0, h = y1 - y0;
  let src = new Uint8ClampedArray(w * h);
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) src[(m.y + y - y0) * w + (m.x + x - x0)] = m.data[y * m.width + x];
  const pass = (inp: Uint8ClampedArray, horizontal: boolean) => {
    const out = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = expand ? 0 : 255;
      for (let k = -r; k <= r; k++) {
        const xx = horizontal ? x + k : x, yy = horizontal ? y : y + k;
        // Fuera de la caja cuenta como 0 (también al contraer: el borde del documento no protege la selección).
        const s = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : inp[yy * w + xx];
        v = expand ? Math.max(v, s) : Math.min(v, s);
      }
      out[y * w + x] = v;
    }
    return out;
  };
  src = pass(pass(src, true), false);
  return trimMask({ x: x0, y: y0, width: w, height: h, data: src });
}

/** Pluma: suaviza el borde con un desenfoque de caja doble de radio `radius`. */
export function featherMask(m: Mask, radius: number, W: number, H: number): Mask {
  const r = Math.round(radius); if (r < 1 || maskIsEmpty(m)) return m;
  const x0 = Math.max(0, m.x - r * 2), y0 = Math.max(0, m.y - r * 2), x1 = Math.min(W, m.x + m.width + r * 2), y1 = Math.min(H, m.y + m.height + r * 2);
  const w = x1 - x0, h = y1 - y0;
  let src = new Float32Array(w * h);
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) src[(m.y + y - y0) * w + (m.x + x - x0)] = m.data[y * m.width + x];
  const blur = (inp: Float32Array, horizontal: boolean) => {
    const out = new Float32Array(w * h); const n = r * 2 + 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) { const xx = horizontal ? x + k : x, yy = horizontal ? y : y + k; if (xx >= 0 && yy >= 0 && xx < w && yy < h) s += inp[yy * w + xx]; }
      out[y * w + x] = s / n;
    }
    return out;
  };
  for (let i = 0; i < 2; i++) src = blur(blur(src, true), false);
  const data = new Uint8ClampedArray(w * h);
  for (let i = 0; i < data.length; i++) data[i] = Math.round(src[i]);
  return trimMask({ x: x0, y: y0, width: w, height: h, data });
}

/**
 * Selección rápida (una pincelada): toma los colores que hay bajo el pincel y se extiende por los píxeles vecinos
 * de esos mismos colores, hasta los bordes. Cada toque alcanza hasta un cuarto del documento: arrastrando se amplía.
 */
export function quickMask(rgba: Uint8ClampedArray, W: number, H: number, cx: number, cy: number, radius: number, tolerance: number): Mask {
  const r = Math.max(1, radius), reach = Math.round(Math.max(r * 10, Math.max(W, H) / 4));
  const wx0 = Math.max(0, Math.floor(cx - reach)), wy0 = Math.max(0, Math.floor(cy - reach));
  const wx1 = Math.min(W, Math.ceil(cx + reach)), wy1 = Math.min(H, Math.ceil(cy + reach));
  const w = wx1 - wx0, h = wy1 - wy0;
  if (w <= 0 || h <= 0) return empty();
  // Colores de la muestra en 16 niveles por canal (más la transparencia como color aparte).
  const key = (i: number) => (rgba[i + 3] < 8 ? 4096 : ((rgba[i] >> 4) << 8) | ((rgba[i + 1] >> 4) << 4) | (rgba[i + 2] >> 4));
  const counts = new Map<number, number>(); const seeds: number[] = [];
  for (let y = Math.max(wy0, Math.floor(cy - r)); y < Math.min(wy1, Math.ceil(cy + r)); y++)
    for (let x = Math.max(wx0, Math.floor(cx - r)); x < Math.min(wx1, Math.ceil(cx + r)); x++) {
      if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > r) continue;
      const k = key((y * W + x) * 4); counts.set(k, (counts.get(k) ?? 0) + 1); seeds.push((y - wy0) * w + (x - wx0));
    }
  if (!seeds.length) return empty();
  // Los colores casi ausentes en la muestra (un borde que apenas se rozó) no arrastran la selección.
  const min = Math.max(1, seeds.length * 0.04); const main = [...counts].filter(([, n]) => n >= min).map(([k]) => k);
  const allowed = new Uint8Array(4097); const d = Math.ceil(tolerance / 16);
  for (const k of main) {
    if (k === 4096) { allowed[k] = 1; continue; }
    const R = k >> 8, G = (k >> 4) & 15, B = k & 15;
    for (let a = Math.max(0, R - d); a <= Math.min(15, R + d); a++)
      for (let b = Math.max(0, G - d); b <= Math.min(15, G + d); b++)
        for (let c = Math.max(0, B - d); c <= Math.min(15, B + d); c++) allowed[(a << 8) | (b << 4) | c] = 1;
  }
  const data = new Uint8ClampedArray(w * h); const stack: number[] = [];
  const visit = (p: number) => {
    if (data[p]) return;
    const x = p % w, y = (p - x) / w;
    if (!allowed[key(((y + wy0) * W + x + wx0) * 4)]) return;
    data[p] = 255; stack.push(p);
  };
  for (const p of seeds) visit(p);
  while (stack.length) {
    const p = stack.pop()!; const x = p % w;
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (p >= w) visit(p - w);
    if (p < w * (h - 1)) visit(p + w);
  }
  return trimMask({ x: wx0, y: wy0, width: w, height: h, data });
}
