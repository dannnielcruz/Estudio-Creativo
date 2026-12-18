import type { Subpath } from "./types";
import { fitRing } from "./curvefit";
import type { Pt } from "./path";

/**
 * Vectorizar una imagen (trazado): reduce los colores, saca los contornos de cada color y los ajusta a curvas Bézier.
 * Corre en local, sin red ni llaves. Las capas salen de más grande a más pequeña y cada una cubre también lo que
 * pinta encima, así no quedan rendijas entre colores vecinos.
 */

export interface TraceOptions {
  /** Colores de la paleta (2–24). */
  colors: number;
  /** Ignora manchas más pequeñas que esto, en píxeles de la imagen original. */
  minArea: number;
  /** Lado más largo con el que se traza; más grande = más detalle y más lento. */
  maxSide: number;
}
export const DEFAULT_TRACE: TraceOptions = { colors: 8, minArea: 12, maxSide: 900 };

export interface TraceLayer {
  color: string;
  subpaths: Subpath[];
  area: number;
}
export interface TraceResult {
  width: number;
  height: number;
  layers: TraceLayer[];
}

const hex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

/** Paleta por corte mediano sobre los píxeles opacos. */
export function medianCut(data: Uint8ClampedArray, k: number, alphaMin = 128): [number, number, number][] {
  const px: number[] = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] >= alphaMin) px.push(i);
  if (!px.length) return [];
  type Box = { idx: number[] };
  const range = (b: Box) => {
    let lo = [255, 255, 255],
      hi = [0, 0, 0];
    for (const i of b.idx)
      for (let c = 0; c < 3; c++) {
        lo[c] = Math.min(lo[c], data[i + c]);
        hi[c] = Math.max(hi[c], data[i + c]);
      }
    const r = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    const ch = r[0] >= r[1] && r[0] >= r[2] ? 0 : r[1] >= r[2] ? 1 : 2;
    return { ch, span: r[ch] };
  };
  const boxes: Box[] = [{ idx: px }];
  while (boxes.length < k) {
    let bi = -1,
      bs = 0;
    boxes.forEach((b, i) => {
      if (b.idx.length < 2) return;
      const s = range(b).span * Math.sqrt(b.idx.length);
      if (s > bs) {
        bs = s;
        bi = i;
      }
    });
    if (bi < 0 || bs <= 0) break;
    const b = boxes[bi];
    const { ch } = range(b);
    b.idx.sort((a, c) => data[a + ch] - data[c + ch]);
    const mid = b.idx.length >> 1;
    boxes.splice(bi, 1, { idx: b.idx.slice(0, mid) }, { idx: b.idx.slice(mid) });
  }
  let cents = boxes.map((b) => {
    let r = 0,
      g = 0,
      bl = 0;
    for (const i of b.idx) {
      r += data[i];
      g += data[i + 1];
      bl += data[i + 2];
    }
    const n = b.idx.length;
    return [r / n, g / n, bl / n] as [number, number, number];
  });
  // Refinar con k-medias: el corte por mediana mezcla colores cuando uno ocupa menos de la mitad.
  const step = Math.max(1, Math.floor(px.length / 20000));
  for (let it = 0; it < 6; it++) {
    const sum = cents.map(() => [0, 0, 0, 0]);
    for (let j = 0; j < px.length; j += step) {
      const i = px[j];
      let best = 0,
        bd = Infinity;
      for (let c = 0; c < cents.length; c++) {
        const d = (data[i] - cents[c][0]) ** 2 + (data[i + 1] - cents[c][1]) ** 2 + (data[i + 2] - cents[c][2]) ** 2;
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      sum[best][0] += data[i];
      sum[best][1] += data[i + 1];
      sum[best][2] += data[i + 2];
      sum[best][3]++;
    }
    cents = cents.map(
      (c, i) => (sum[i][3] ? [sum[i][0] / sum[i][3], sum[i][1] / sum[i][3], sum[i][2] / sum[i][3]] : c) as [number, number, number],
    );
  }
  return cents;
}

/** Contornos de una máscara binaria como bucles de vértices enteros (esquinas de píxel). */
export function maskLoops(mask: Uint8Array, w: number, h: number): Pt[][] {
  const W1 = w + 1;
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  // Aristas dirigidas con el interior a la derecha: key = vértice de salida.
  const out = new Map<number, number[]>(); // vértice → destinos
  const push = (x0: number, y0: number, x1: number, y1: number) => {
    const k = y0 * W1 + x0;
    const v = y1 * W1 + x1;
    const a = out.get(k);
    if (a) a.push(v);
    else out.set(k, [v]);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      if (!on(x, y - 1)) push(x, y, x + 1, y); // arriba →
      if (!on(x + 1, y)) push(x + 1, y, x + 1, y + 1); // derecha ↓
      if (!on(x, y + 1)) push(x + 1, y + 1, x, y + 1); // abajo ←
      if (!on(x - 1, y)) push(x, y + 1, x, y); // izquierda ↑
    }
  const loops: Pt[][] = [];
  for (const [start] of out) {
    while (out.get(start)?.length) {
      const loop: Pt[] = [];
      let cur = start;
      let prev = -1;
      for (let guard = 0; guard < 4_000_000; guard++) {
        const dests = out.get(cur);
        if (!dests?.length) break;
        let pick = 0;
        if (dests.length > 1 && prev >= 0) {
          // En un cruce en diagonal: gira a la derecha para no unir regiones que solo se tocan por la esquina.
          const dx = (cur % W1) - (prev % W1),
            dy = Math.floor(cur / W1) - Math.floor(prev / W1);
          let best = -Infinity;
          dests.forEach((d, i) => {
            const ex = (d % W1) - (cur % W1),
              ey = Math.floor(d / W1) - Math.floor(cur / W1);
            const cross = dx * ey - dy * ex;
            if (cross > best) {
              best = cross;
              pick = i;
            }
          });
        }
        const next = dests.splice(pick, 1)[0];
        loop.push({ x: cur % W1, y: Math.floor(cur / W1) });
        prev = cur;
        cur = next;
        if (cur === start) break;
      }
      if (loop.length >= 4) loops.push(loop);
    }
  }
  return loops;
}

/** Suaviza el escalón de píxeles con un promedio móvil sobre los vértices (hay uno por borde de píxel). */
export function smoothLoop(loop: Pt[], passes = 3, radius = 2): Pt[] {
  let pts = loop;
  const n = pts.length;
  if (n < 8) return pts;
  for (let k = 0; k < passes; k++) {
    const next: Pt[] = new Array(n);
    for (let i = 0; i < n; i++) {
      let x = 0,
        y = 0;
      for (let j = -radius; j <= radius; j++) {
        const p = pts[(i + j + n) % n];
        x += p.x;
        y += p.y;
      }
      next[i] = { x: x / (2 * radius + 1), y: y / (2 * radius + 1) };
    }
    pts = next;
  }
  return pts;
}

const loopArea = (l: Pt[]) => {
  let s = 0;
  for (let i = 0; i < l.length; i++) {
    const q = l[(i + 1) % l.length];
    s += l[i].x * q.y - q.x * l[i].y;
  }
  return Math.abs(s / 2);
};

export function traceImage(data: Uint8ClampedArray, width: number, height: number, opt: Partial<TraceOptions> = {}): TraceResult {
  const o = { ...DEFAULT_TRACE, ...opt };
  const k = Math.max(2, Math.min(24, Math.round(o.colors)));
  const palette = medianCut(data, k);
  const result: TraceResult = { width, height, layers: [] };
  if (!palette.length) return result;
  // Índice de paleta por píxel (−1 = transparente).
  const idx = new Int16Array(width * height).fill(-1);
  const counts = new Array(palette.length).fill(0);
  for (let p = 0, i = 0; p < idx.length; p++, i += 4) {
    if (data[i + 3] < 128) continue;
    let best = 0,
      bd = Infinity;
    for (let c = 0; c < palette.length; c++) {
      const d = (data[i] - palette[c][0]) ** 2 + (data[i + 1] - palette[c][1]) ** 2 + (data[i + 2] - palette[c][2]) ** 2;
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    idx[p] = best;
    counts[best]++;
  }
  // De más grande a más pequeña: la grande es el fondo y las demás se apilan encima.
  const order = palette
    .map((_, i) => i)
    .filter((i) => counts[i] > 0)
    .sort((a, b) => counts[b] - counts[a]);
  const rank = new Map(order.map((c, r) => [c, r]));
  for (let r = 0; r < order.length; r++) {
    const mask = new Uint8Array(width * height);
    let any = false;
    for (let p = 0; p < idx.length; p++)
      if (idx[p] >= 0 && rank.get(idx[p])! >= r) {
        mask[p] = 1;
        any = true;
      }
    if (!any) continue;
    const subpaths: Subpath[] = [];
    let area = 0;
    for (const loop of maskLoops(mask, width, height)) {
      const a = loopArea(loop);
      if (a < o.minArea) continue;
      const smooth = smoothLoop(loop);
      if (smooth.length < 3) continue;
      subpaths.push(fitRing(smooth, 0.6, 40, false));
      area += a;
    }
    if (subpaths.length) {
      const c = palette[order[r]];
      result.layers.push({ color: hex(c[0], c[1], c[2]), subpaths, area });
    }
  }
  return result;
}
