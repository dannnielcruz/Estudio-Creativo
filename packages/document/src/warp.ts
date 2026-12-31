/** Deformaciones de píxeles de Foto: sesgar/perspectiva (homografía) y licuar (campo de desplazamiento). Funciones puras. */

export type Quad = [[number, number], [number, number], [number, number], [number, number]]; // sup-izq, sup-der, inf-der, inf-izq

export interface SkewParams {
  /** grados, -60..60 */
  skewX: number;
  skewY: number;
  /** -0.8..0.8: positivo estrecha el borde superior (izquierdo), negativo el inferior (derecho) */
  perspH: number;
  perspV: number;
}
export const NO_SKEW: SkewParams = { skewX: 0, skewY: 0, perspH: 0, perspV: 0 };
export const isNoSkew = (p: SkewParams) => !p.skewX && !p.skewY && !p.perspH && !p.perspV;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Esquinas de un rectángulo `w × h` tras la perspectiva y el sesgo (centradas en el centro del rectángulo). */
export function skewQuad(w: number, h: number, p: SkewParams): Quad {
  const ph = clamp(p.perspH, -0.8, 0.8), pv = clamp(p.perspV, -0.8, 0.8);
  const tx = Math.tan((clamp(p.skewX, -60, 60) * Math.PI) / 180), ty = Math.tan((clamp(p.skewY, -60, 60) * Math.PI) / 180);
  // perspectiva: se acorta un borde, centrado
  const topIn = ph > 0 ? (ph * w) / 2 : 0, botIn = ph < 0 ? (-ph * w) / 2 : 0;
  const leftIn = pv > 0 ? (pv * h) / 2 : 0, rightIn = pv < 0 ? (-pv * h) / 2 : 0;
  const pts: [number, number][] = [[topIn, leftIn], [w - topIn, rightIn], [w - botIn, h - rightIn], [botIn, h - leftIn]];
  const cx = w / 2, cy = h / 2;
  return pts.map(([x, y]) => [x + tx * (y - cy), y + ty * (x - cx)] as [number, number]) as Quad;
}

export function quadBounds(q: Quad) {
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  return { x: x0, y: y0, width: Math.max(...xs) - x0, height: Math.max(...ys) - y0 };
}

/** Matriz 3×3 (fila a fila) que lleva el cuadrado unidad al cuadrilátero `q`; null si es degenerado. */
function squareToQuad(q: Quad): number[] | null {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) return [x1 - x0, x2 - x1, x0, y1 - y0, y2 - y1, y0, 0, 0, 1];
  const den = dx1 * dy2 - dx2 * dy1; if (Math.abs(den) < 1e-12) return null;
  const g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

function invert3(m: number[]): number[] | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C; if (Math.abs(det) < 1e-12) return null;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
export interface WarpResult extends Pixels { offsetX: number; offsetY: number }

/** Muestreo bilinear con alfa premultiplicado; fuera de la imagen es transparente (con 1 px de suavizado en el borde). */
function sample(src: Uint8ClampedArray, sw: number, sh: number, fx: number, fy: number, out: Uint8ClampedArray, o: number, edge: boolean) {
  const x = fx - 0.5, y = fy - 0.5;
  const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0;
  let r = 0, g = 0, b = 0, a = 0;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const xx = clamp(x0 + i, 0, sw - 1), yy = clamp(y0 + j, 0, sh - 1);
    const wgt = (i ? tx : 1 - tx) * (j ? ty : 1 - ty); const p = (yy * sw + xx) * 4; const al = (src[p + 3] / 255) * wgt;
    r += src[p] * al; g += src[p + 1] * al; b += src[p + 2] * al; a += al;
  }
  const alpha = edge ? a * clamp(Math.min(fx, sw - fx, fy, sh - fy) + 0.5, 0, 1) : a;
  if (a <= 1e-6 || alpha <= 1e-6) { out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0; return; }
  const inv = 1 / a;
  out[o] = Math.min(255, Math.round(r * inv)); out[o + 1] = Math.min(255, Math.round(g * inv)); out[o + 2] = Math.min(255, Math.round(b * inv)); out[o + 3] = Math.min(255, Math.round(alpha * 255));
}

/** Deforma la imagen para que su rectángulo pase a ser el cuadrilátero `q`. El resultado cubre la caja del cuadrilátero. */
export function warpImage(src: Uint8ClampedArray, sw: number, sh: number, q: Quad): WarpResult | null {
  const b = quadBounds(q);
  const ox = Math.floor(b.x), oy = Math.floor(b.y);
  const W = Math.max(1, Math.ceil(b.x + b.width) - ox), H = Math.max(1, Math.ceil(b.y + b.height) - oy);
  // cuadrilátero en coordenadas de la imagen de salida y homografía inversa salida → (u,v)
  const lq = q.map(([x, y]) => [x - ox, y - oy]) as Quad;
  const fwd = squareToQuad(lq); const inv = fwd && invert3(fwd); if (!inv) return null;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = x + 0.5, py = y + 0.5;
    const d = inv[6] * px + inv[7] * py + inv[8]; if (Math.abs(d) < 1e-12) continue;
    const u = (inv[0] * px + inv[1] * py + inv[2]) / d, v = (inv[3] * px + inv[4] * py + inv[5]) / d;
    const fx = u * sw, fy = v * sh;
    if (fx < -1 || fy < -1 || fx > sw + 1 || fy > sh + 1) continue;
    sample(src, sw, sh, fx, fy, data, (y * W + x) * 4, true);
  }
  return { data, width: W, height: H, offsetX: ox, offsetY: oy };
}

/** Tamaño del rectángulo que resulta de enderezar el cuadrilátero `q`: el mayor de cada par de lados opuestos. */
export function rectifySize(q: Quad): { width: number; height: number } {
  const len = (i: number, j: number) => Math.hypot(q[i][0] - q[j][0], q[i][1] - q[j][1]);
  return { width: Math.max(1, Math.round(Math.max(len(0, 1), len(3, 2)))), height: Math.max(1, Math.round(Math.max(len(0, 3), len(1, 2)))) };
}

/** Recorte en perspectiva: lo que hay dentro del cuadrilátero `q` (píxeles del original) pasa a ser un rectángulo. */
export function rectifyImage(src: Uint8ClampedArray, sw: number, sh: number, q: Quad, width: number, height: number): Pixels | null {
  const m = squareToQuad(q); if (!m) return null;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = (x + 0.5) / width, v = (y + 0.5) / height;
    const d = m[6] * u + m[7] * v + m[8]; if (Math.abs(d) < 1e-12) continue;
    sample(src, sw, sh, (m[0] * u + m[1] * v + m[2]) / d, (m[3] * u + m[4] * v + m[5]) / d, data, (y * width + x) * 4, false);
  }
  return { data, width, height };
}

// ---------- Malla ----------

/**
 * Deforma la imagen con una función cualquiera: `f` lleva un punto del original (en píxeles) a su destino.
 * El original se divide en `div`×`div` celdas (más un borde de 1 px para suavizar) y cada celda se pinta como dos
 * triángulos. Donde la deformación se pliega, gana la celda de más abajo y a la derecha.
 * `edge` suaviza el contorno; con `false` el borde se repite (máscaras).
 */
export function warpMesh(src: Uint8ClampedArray, sw: number, sh: number, f: (x: number, y: number) => [number, number], div = 64, edge = true): WarpResult | null {
  const axis = (n: number) => {
    const cells = Math.max(1, Math.min(div, Math.round(n)));
    return [-1, ...Array.from({ length: cells + 1 }, (_, i) => (i * n) / cells), n + 1];
  };
  const xs = axis(sw), ys = axis(sh), nx = xs.length;
  const dst: [number, number][] = [];
  for (const y of ys) for (const x of xs) dst.push(f(x, y));
  if (dst.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) return null;
  // La caja la marcan los vértices del original, no los del borde de suavizado.
  const inner: [number, number][] = [];
  for (let j = 1; j < ys.length - 1; j++) for (let i = 1; i < nx - 1; i++) inner.push(dst[j * nx + i]);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of inner) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const ox = Math.floor(x0 + 1e-6), oy = Math.floor(y0 + 1e-6);
  const W = Math.max(1, Math.ceil(x1 - 1e-6) - ox), H = Math.max(1, Math.ceil(y1 - 1e-6) - oy);
  if (W > MAX_WARP || H > MAX_WARP || W * H > MAX_WARP_AREA) return null;
  const data = new Uint8ClampedArray(W * H * 4), probe = new Uint8ClampedArray(4);
  const tri = (ia: number, ib: number, ic: number, au: number, av: number, bu: number, bv: number, cu: number, cv: number) => {
    const ax = dst[ia][0] - ox, ay = dst[ia][1] - oy, bx = dst[ib][0] - ox, by = dst[ib][1] - oy, cx = dst[ic][0] - ox, cy = dst[ic][1] - oy;
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-9) return;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx))), maxX = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cy))), maxY = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5 - cx, py = y + 0.5 - cy;
      const wa = ((by - cy) * px + (cx - bx) * py) / den, wb = ((cy - ay) * px + (ax - cx) * py) / den, wc = 1 - wa - wb;
      if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
      const u = wa * au + wb * bu + wc * cu, v = wa * av + wb * bv + wc * cv;
      if (edge && (u < -0.5 || v < -0.5 || u > sw + 0.5 || v > sh + 0.5)) continue;
      // Donde la malla se pliega, un trozo vacío no tapa lo que ya hay.
      const o = (y * W + x) * 4, before = data[o + 3];
      if (before) { sample(src, sw, sh, u, v, probe, 0, edge); if (probe[3]) data.set(probe, o); }
      else sample(src, sw, sh, u, v, data, o, edge);
    }
  };
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    tri(a, b, d, xs[i], ys[j], xs[i + 1], ys[j], xs[i + 1], ys[j + 1]);
    tri(a, d, c, xs[i], ys[j], xs[i + 1], ys[j + 1], xs[i], ys[j + 1]);
  }
  return { data, width: W, height: H, offsetX: ox, offsetY: oy };
}

/** Límites del resultado de una deformación (lado y píxeles). */
export const MAX_WARP = 16384;
export const MAX_WARP_AREA = 64_000_000;

// ---------- Licuar ----------

export type LiquifyMode = "push" | "bloat" | "pinch" | "twirl" | "restore";
export const LIQUIFY_MODES: LiquifyMode[] = ["push", "bloat", "pinch", "twirl", "restore"];

/** Cada píxel de salida toma el color del origen `(x + dx, y + dy)`. */
export interface LiquifyField { width: number; height: number; dx: Float32Array; dy: Float32Array }

export const createField = (width: number, height: number): LiquifyField => ({ width, height, dx: new Float32Array(width * height), dy: new Float32Array(width * height) });
export function fieldIsIdentity(f: LiquifyField): boolean {
  for (let i = 0; i < f.dx.length; i++) if (Math.abs(f.dx[i]) > 1e-4 || Math.abs(f.dy[i]) > 1e-4) return false;
  return true;
}

/**
 * Un toque del pincel en `(cx, cy)` con radio `radius` e intensidad 0..1. En `push`, `(mx, my)` es lo que se movió el pincel
 * desde el toque anterior (los píxeles lo siguen). Modifica el campo.
 */
export function liquifyBrush(f: LiquifyField, mode: LiquifyMode, cx: number, cy: number, radius: number, strength: number, mx = 0, my = 0) {
  const r = Math.max(1, radius), k = clamp(strength, 0, 1);
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(f.width - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(f.height - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5 - cx, py = y + 0.5 - cy; const d = Math.hypot(px, py); if (d >= r) continue;
    const t = 1 - d / r; const w = t * t * (3 - 2 * t); const i = y * f.width + x;
    switch (mode) {
      case "push": f.dx[i] -= mx * w * k; f.dy[i] -= my * w * k; break;
      case "bloat": f.dx[i] -= px * w * k * 0.1; f.dy[i] -= py * w * k * 0.1; break;
      case "pinch": f.dx[i] += px * w * k * 0.1; f.dy[i] += py * w * k * 0.1; break;
      case "twirl": { const th = w * k * 0.12, c = Math.cos(th) - 1, s = Math.sin(th); f.dx[i] += c * px - s * py; f.dy[i] += s * px + c * py; break; }
      case "restore": { const m = 1 - w * k * 0.4; f.dx[i] *= m; f.dy[i] *= m; break; }
    }
  }
}

/** Aplica el campo a una imagen del mismo tamaño que el campo. */
export function applyLiquify(src: Uint8ClampedArray, f: LiquifyField): Uint8ClampedArray {
  const { width: W, height: H } = f; const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; const o = i * 4;
    if (Math.abs(f.dx[i]) < 1e-4 && Math.abs(f.dy[i]) < 1e-4) { out[o] = src[o]; out[o + 1] = src[o + 1]; out[o + 2] = src[o + 2]; out[o + 3] = src[o + 3]; continue; }
    sample(src, W, H, x + 0.5 + f.dx[i], y + 0.5 + f.dy[i], out, o, false);
  }
  return out;
}

/** Campo a otra resolución (los desplazamientos se escalan). */
export function scaleField(f: LiquifyField, nw: number, nh: number): LiquifyField {
  const o = createField(nw, nh); const sx = f.width / nw, sy = f.height / nh;
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const fx = clamp((x + 0.5) * sx - 0.5, 0, f.width - 1), fy = clamp((y + 0.5) * sy - 0.5, 0, f.height - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(f.width - 1, x0 + 1), y1 = Math.min(f.height - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
    const at = (arr: Float32Array) => (arr[y0 * f.width + x0] * (1 - tx) + arr[y0 * f.width + x1] * tx) * (1 - ty) + (arr[y1 * f.width + x0] * (1 - tx) + arr[y1 * f.width + x1] * tx) * ty;
    o.dx[y * nw + x] = at(f.dx) / sx; o.dy[y * nw + x] = at(f.dy) / sy;
  }
  return o;
}
