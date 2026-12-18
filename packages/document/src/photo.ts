import { clampSize } from "./document";
import type { Layer, StudioDocument, Subpath } from "./types";

/** Anclaje del lienzo al cambiar su tamaño: 3×3, (columna, fila) con valores 0, 1 o 2. */
export type Anchor9 = { col: 0 | 1 | 2; row: 0 | 1 | 2 };

const touch = (d: StudioDocument): StudioDocument => ({ ...d, updatedAt: Date.now() });
const r = (n: number) => Math.round(n * 100) / 100;

function scaleSubpath(s: Subpath, sx: number, sy: number): Subpath {
  return { ...s, nodes: s.nodes.map((n) => ({ x: n.x * sx, y: n.y * sy, inX: n.inX * sx, inY: n.inY * sy, outX: n.outX * sx, outY: n.outY * sy })) };
}

/** Escala la geometría de una capa respecto al origen del documento. Las capas de pintura solo cambian de tamaño visual. */
export function scaleLayerGeometry(l: Layer, sx: number, sy: number): Layer {
  const out = scaleOwnGeometry(l, sx, sy);
  // La máscara se mide desde el origen de la capa: escala con ella.
  return l.mask ? { ...out, mask: { ...l.mask, x: r(l.mask.x * sx), y: r(l.mask.y * sy), width: Math.max(1, r(l.mask.width * sx)), height: Math.max(1, r(l.mask.height * sy)) } } : out;
}

function scaleOwnGeometry(l: Layer, sx: number, sy: number): Layer {
  const avg = (sx + sy) / 2;
  const base = { x: r(l.x * sx), y: r(l.y * sy) };
  switch (l.kind) {
    case "raster": return { ...l, ...base, width: Math.max(1, r(l.width * sx)), height: Math.max(1, r(l.height * sy)) };
    case "shape": return { ...l, ...base, width: r(l.width * sx), height: r(l.height * sy), strokeWidth: r(l.strokeWidth * avg), radius: r(l.radius * avg) };
    case "text": return { ...l, ...base, fontSize: Math.max(1, r(l.fontSize * avg)) };
    case "path": return { ...l, ...base, subpaths: l.subpaths.map((s) => scaleSubpath(s, sx, sy)), strokeWidth: r(l.strokeWidth * avg), dash: l.dash.map((d) => r(d * avg)) };
  }
}

/** Tamaño de imagen: cambia el lienzo y escala todo su contenido en proporción. No es destructivo (los píxeles originales se conservan). */
export function resizeImage(doc: StudioDocument, width: number, height: number): StudioDocument {
  const w = clampSize(width), h = clampSize(height);
  const sx = w / doc.width, sy = h / doc.height;
  return touch({
    ...doc, width: w, height: h,
    layers: doc.layers.map((l) => scaleLayerGeometry(l, sx, sy)),
    artboards: doc.artboards.map((a, i) => (i === 0 ? { ...a, x: 0, y: 0, width: w, height: h } : a)),
  });
}

/** Tamaño de lienzo: añade o recorta espacio sin escalar; el contenido se mueve según el anclaje. */
export function resizeCanvas(doc: StudioDocument, width: number, height: number, anchor: Anchor9 = { col: 1, row: 1 }): StudioDocument {
  const w = clampSize(width), h = clampSize(height);
  const dx = Math.round(((w - doc.width) * anchor.col) / 2), dy = Math.round(((h - doc.height) * anchor.row) / 2);
  return touch({
    ...doc, width: w, height: h,
    layers: doc.layers.map((l) => ({ ...l, x: l.x + dx, y: l.y + dy }) as Layer),
    artboards: doc.artboards.map((a, i) => (i === 0 ? { ...a, x: 0, y: 0, width: w, height: h } : a)),
  });
}

export interface FloodResult { mask: Uint8Array; bounds: { x: number; y: number; width: number; height: number } | null }

/**
 * Relleno por inundación (bote de pintura). `data` es RGBA. `tolerance` 0..255 sobre la mayor diferencia por canal.
 * `limit` restringe el relleno a un rectángulo (la selección). Devuelve una máscara 1/0 del tamaño de la imagen.
 */
export function floodFill(
  data: Uint8ClampedArray, w: number, h: number, sx: number, sy: number, tolerance: number,
  limit?: { x: number; y: number; width: number; height: number } | null,
): FloodResult {
  const mask = new Uint8Array(w * h);
  const x0 = limit ? Math.max(0, Math.floor(limit.x)) : 0, y0 = limit ? Math.max(0, Math.floor(limit.y)) : 0;
  const x1 = limit ? Math.min(w, Math.ceil(limit.x + limit.width)) : w, y1 = limit ? Math.min(h, Math.ceil(limit.y + limit.height)) : h;
  sx = Math.floor(sx); sy = Math.floor(sy);
  if (sx < x0 || sy < y0 || sx >= x1 || sy >= y1) return { mask, bounds: null };
  const i0 = (sy * w + sx) * 4;
  const tr = data[i0], tg = data[i0 + 1], tb = data[i0 + 2], ta = data[i0 + 3];
  const near = (p: number) => {
    const i = p * 4;
    return Math.max(Math.abs(data[i] - tr), Math.abs(data[i + 1] - tg), Math.abs(data[i + 2] - tb), Math.abs(data[i + 3] - ta)) <= tolerance;
  };
  let bx0 = sx, by0 = sy, bx1 = sx, by1 = sy;
  const stack: number[] = [sx, sy];
  while (stack.length) {
    const y = stack.pop()!; let x = stack.pop()!;
    while (x >= x0 && !mask[y * w + x] && near(y * w + x)) x--;
    x++;
    let up = false, down = false;
    while (x < x1 && !mask[y * w + x] && near(y * w + x)) {
      mask[y * w + x] = 1;
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
      if (y > y0) { const ok = !mask[(y - 1) * w + x] && near((y - 1) * w + x); if (ok && !up) { stack.push(x, y - 1); up = true; } else if (!ok) up = false; }
      if (y < y1 - 1) { const ok = !mask[(y + 1) * w + x] && near((y + 1) * w + x); if (ok && !down) { stack.push(x, y + 1); down = true; } else if (!ok) down = false; }
      x++;
    }
  }
  return { mask, bounds: { x: bx0, y: by0, width: bx1 - bx0 + 1, height: by1 - by0 + 1 } };
}
