/** Rellenar y mover según el entorno, sin IA: busca cerca una zona parecida a la que rodea el hueco y la funde con él. */
import { patchHeal } from "./patch";

type Box = { x: number; y: number; width: number; height: number };
type Cover = (x: number, y: number) => number;

/**
 * Desplazamiento de la mejor zona para tapar el hueco: la que más se parece en el borde que lo rodea y no
 * pisa el propio hueco. `null` si no cabe ninguna dentro de la imagen.
 */
export function findFillSource(data: Uint8ClampedArray, width: number, height: number, box: Box, cover: Cover): { dx: number; dy: number } | null {
  const bx = Math.floor(box.x), by = Math.floor(box.y), bw = Math.ceil(box.x + box.width) - bx, bh = Math.ceil(box.y + box.height) - by;
  const x0 = Math.max(0, bx - 3), y0 = Math.max(0, by - 3), x1 = Math.min(width, bx + bw + 3), y1 = Math.min(height, by + bh + 3);
  if (x1 <= x0 || y1 <= y0) return null;
  const hole = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && cover(x, y) > 0;
  const step = Math.max(1, Math.floor(Math.max(bw, bh) / 96));
  // Puntos del borde (fuera del hueco, a 3 px como mucho) y puntos de dentro, muestreados.
  const ring: [number, number][] = [], inside: [number, number][] = [];
  for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
    if (hole(x, y)) { inside.push([x, y]); continue; }
    if ([1, 3].some((r) => hole(x - r, y) || hole(x + r, y) || hole(x, y - r) || hole(x, y + r))) ring.push([x, y]);
  }
  if (!inside.length) return null;
  let best: { dx: number; dy: number } | null = null, bestScore = Infinity;
  for (const k of [1, 1.15, 1.4, 1.75, 2.25, 3, 4]) for (let a = 0; a < 24; a++) {
    const t = (a * Math.PI) / 12, c = Math.cos(t), s = Math.sin(t), m = Math.max(Math.abs(c), Math.abs(s));
    // Sobre un cuadrado, no un círculo: en diagonal también deja libre la caja.
    const dx = Math.round((c / m) * (bw + 4) * k), dy = Math.round((s / m) * (bh + 4) * k);
    if (inside.some(([x, y]) => { const sx = x + dx, sy = y + dy; return sx < 0 || sy < 0 || sx >= width || sy >= height || cover(sx, sy) > 0; })) continue;
    let sum = 0, n = 0;
    for (const [x, y] of ring) {
      const sx = x + dx, sy = y + dy;
      if (sx < 0 || sy < 0 || sx >= width || sy >= height || cover(sx, sy) > 0) continue;
      const p = (y * width + x) * 4, q = (sy * width + sx) * 4;
      for (let ch = 0; ch < 4; ch++) sum += (data[p + ch] - data[q + ch]) ** 2;
      n++;
    }
    if (ring.length && n < ring.length / 4) continue;
    // A igualdad, lo más cercano.
    const score = (n ? sum / n : 0) + k;
    if (score < bestScore) { bestScore = score; best = { dx, dy }; }
  }
  return best;
}

/** Tapa la zona con su entorno. Modifica `data`; `false` si no hay de dónde copiar. */
export function contentFill(data: Uint8ClampedArray, width: number, height: number, box: Box, cover: Cover): boolean {
  const src = findFillSource(data, width, height, box, cover);
  if (!src) return false;
  patchHeal(data, width, height, box, cover, src.dx, src.dy);
  return true;
}

/** Lleva la zona `dx, dy` más allá, rellena el hueco que deja y funde lo movido con su nuevo sitio. */
export function contentMove(data: Uint8ClampedArray, width: number, height: number, box: Box, cover: Cover, dx: number, dy: number): boolean {
  const original = new Uint8ClampedArray(data);
  const ox = Math.round(dx), oy = Math.round(dy);
  if (!contentFill(data, width, height, box, cover)) return false;
  const moved = (x: number, y: number) => cover(x - ox, y - oy);
  patchHeal(data, width, height, { x: box.x + ox, y: box.y + oy, width: box.width, height: box.height }, moved, -ox, -oy, original);
  return true;
}
