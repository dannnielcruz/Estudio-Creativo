/** Lazo magnético: el camino entre dos puntos que mejor sigue los bordes de la imagen (RGBA del tamaño del documento). */
export interface EdgePoint { x: number; y: number }

const MARGIN = 24, MAX_SIDE = 420;

/** Fuerza de borde (Sobel sobre luz y transparencia) en una caja de la imagen, de 0 a 1. */
function edges(rgba: Uint8ClampedArray, W: number, H: number, x0: number, y0: number, w: number, h: number): Float32Array {
  const gray = (x: number, y: number) => {
    const i = (Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4;
    return ((rgba[i] * 0.299 + rgba[i + 1] * 0.587 + rgba[i + 2] * 0.114) * rgba[i + 3]) / 255 + rgba[i + 3] * 0.5;
  };
  const out = new Float32Array(w * h); let max = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x0 + x, Y = y0 + y;
    const gx = gray(X + 1, Y - 1) + 2 * gray(X + 1, Y) + gray(X + 1, Y + 1) - gray(X - 1, Y - 1) - 2 * gray(X - 1, Y) - gray(X - 1, Y + 1);
    const gy = gray(X - 1, Y + 1) + 2 * gray(X, Y + 1) + gray(X + 1, Y + 1) - gray(X - 1, Y - 1) - 2 * gray(X, Y - 1) - gray(X + 1, Y - 1);
    const g = Math.hypot(gx, gy); out[y * w + x] = g; if (g > max) max = g;
  }
  // Un degradado muy suave no debe contar como borde fuerte: el máximo tiene un piso.
  const top = Math.max(max, 120);
  for (let i = 0; i < out.length; i++) out[i] /= top;
  return out;
}

/** Cola de prioridad mínima de (coste, nodo). */
class Heap {
  private k: number[] = []; private v: number[] = [];
  get size() { return this.k.length; }
  push(key: number, val: number) {
    let i = this.k.length; this.k.push(key); this.v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (this.k[p] <= key) break; this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p; }
    this.k[i] = key; this.v[i] = val;
  }
  pop(): number {
    const top = this.v[0]; const key = this.k.pop()!, val = this.v.pop()!;
    const n = this.k.length;
    if (n) {
      let i = 0;
      for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && this.k[c + 1] < this.k[c]) c++; if (this.k[c] >= key) break; this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c; }
      this.k[i] = key; this.v[i] = val;
    }
    return top;
  }
}

/** Camino de `from` a `to` (sin incluir `from`). Con los puntos muy separados devuelve la recta. */
export function livewire(rgba: Uint8ClampedArray, W: number, H: number, from: EdgePoint, to: EdgePoint): EdgePoint[] {
  const cx = (v: number) => Math.min(W - 1, Math.max(0, Math.floor(v))), cy = (v: number) => Math.min(H - 1, Math.max(0, Math.floor(v)));
  const ax = cx(from.x), ay = cy(from.y), bx = cx(to.x), by = cy(to.y);
  if (ax === bx && ay === by) return [];
  if (Math.abs(bx - ax) > MAX_SIDE || Math.abs(by - ay) > MAX_SIDE) return [{ x: bx, y: by }];
  const x0 = Math.max(0, Math.min(ax, bx) - MARGIN), y0 = Math.max(0, Math.min(ay, by) - MARGIN);
  const x1 = Math.min(W, Math.max(ax, bx) + MARGIN + 1), y1 = Math.min(H, Math.max(ay, by) + MARGIN + 1);
  const w = x1 - x0, h = y1 - y0;
  const edge = edges(rgba, W, H, x0, y0, w, h);
  const dist = new Float32Array(w * h).fill(Infinity), prev = new Int32Array(w * h).fill(-1), done = new Uint8Array(w * h);
  const start = (ay - y0) * w + (ax - x0), goal = (by - y0) * w + (bx - x0);
  const heap = new Heap(); dist[start] = 0; heap.push(0, start);
  while (heap.size) {
    const p = heap.pop(); if (done[p]) continue; done[p] = 1;
    if (p === goal) break;
    const px = p % w, py = (p - px) / w;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = px + dx, ny = py + dy;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const q = ny * w + nx; if (done[q]) continue;
      // Ir por un borde casi no cuesta; fuera de él, cada píxel pesa. La diagonal mide √2.
      const c = dist[p] + (0.04 + (1 - edge[q]) ** 2) * (dx && dy ? Math.SQRT2 : 1);
      if (c < dist[q]) { dist[q] = c; prev[q] = p; heap.push(c, q); }
    }
  }
  const path: EdgePoint[] = [];
  for (let p = goal; p !== start && p >= 0; p = prev[p]) path.push({ x: (p % w) + x0 + 0.5, y: Math.floor(p / w) + y0 + 0.5 });
  return path.reverse();
}
