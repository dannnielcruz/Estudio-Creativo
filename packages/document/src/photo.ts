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

/**
 * Bote que no se escapa por huecos pequeños de la línea. `gap` es el ancho máximo del hueco en píxeles;
 * `grow` mete el relleno unos píxeles bajo el borde de la línea para que no quede un halo.
 */
export function floodFillClosed(
  data: Uint8ClampedArray, w: number, h: number, sx: number, sy: number, tolerance: number,
  limit: { x: number; y: number; width: number; height: number } | null, gap: number, grow: number,
): FloodResult {
  sx = Math.floor(sx); sy = Math.floor(sy);
  let out = floodFill(data, w, h, sx, sy, tolerance, limit);
  if (!out.bounds || (gap <= 0 && grow <= 0)) return out;
  const x0 = limit ? Math.max(0, Math.floor(limit.x)) : 0, y0 = limit ? Math.max(0, Math.floor(limit.y)) : 0;
  const x1 = limit ? Math.min(w, Math.ceil(limit.x + limit.width)) : w, y1 = limit ? Math.min(h, Math.ceil(limit.y + limit.height)) : h;
  const seed = sy * w + sx;
  const t = [data[seed * 4], data[seed * 4 + 1], data[seed * 4 + 2], data[seed * 4 + 3]];
  const near = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) near[p] = px(data, p * 4, t) <= tolerance ? 1 : 0;
  /** Extiende `mask` `steps` píxeles (8 vecinos), solo hacia donde `ok` lo permite. */
  const dilate = (mask: Uint8Array, steps: number, ok: (p: number) => boolean) => {
    let front: number[] = [];
    for (let p = 0; p < w * h; p++) if (mask[p]) front.push(p);
    for (let s = 0; s < steps && front.length; s++) {
      const next: number[] = [];
      for (const p of front) {
        const x = p % w, y = (p - x) / w;
        for (let yy = Math.max(y0, y - 1); yy <= Math.min(y1 - 1, y + 1); yy++)
          for (let xx = Math.max(x0, x - 1); xx <= Math.min(x1 - 1, x + 1); xx++) {
            const q = yy * w + xx;
            if (!mask[q] && ok(q)) { mask[q] = 1; next.push(q); }
          }
      }
      front = next;
    }
  };
  let mask = out.mask;
  const r = Math.ceil(Math.max(0, gap) / 2);
  if (r > 0) {
    // Se engorda la línea `r` píxeles, se rellena lo que queda y se recupera el margen.
    const barrier = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) barrier[p] = near[p] ? 0 : 1;
    dilate(barrier, r, () => true);
    if (!barrier[seed]) {
      const open = new Uint8ClampedArray(w * h * 4);
      for (let p = 0; p < w * h; p++) open[p * 4] = barrier[p] ? 255 : 0;
      mask = floodFill(open, w, h, sx, sy, 0, limit).mask;
      dilate(mask, r, (p) => !!near[p]);
    }
  }
  if (grow > 0) dilate(mask, grow, () => true);
  let bx0 = w, by0 = h, bx1 = -1, by1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
  out = { mask, bounds: { x: bx0, y: by0, width: bx1 - bx0 + 1, height: by1 - by0 + 1 } };
  return out;
}

/** Distancia de color entre dos píxeles RGBA (mayor diferencia por canal, alfa incluido). */
const px = (d: Uint8ClampedArray, i: number, t: number[]) => Math.max(Math.abs(d[i] - t[0]), Math.abs(d[i + 1] - t[1]), Math.abs(d[i + 2] - t[2]), Math.abs(d[i + 3] - t[3]));

/** Máscara (1/0) de TODOS los píxeles parecidos al color de (sx, sy): el borrador mágico con «contiguo» apagado. */
export function similarMask(data: Uint8ClampedArray, w: number, h: number, sx: number, sy: number, tolerance: number): FloodResult {
  const mask = new Uint8Array(w * h);
  sx = Math.floor(sx); sy = Math.floor(sy);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return { mask, bounds: null };
  const i0 = (sy * w + sx) * 4; const t = [data[i0], data[i0 + 1], data[i0 + 2], data[i0 + 3]];
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (px(data, (y * w + x) * 4, t) > tolerance) continue;
    mask[y * w + x] = 1; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { mask, bounds: x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 } };
}

/**
 * Borra (alfa → 0) los píxeles de la máscara. `soften` deja a medio borrar el contorno (1 px) para que el borde no quede dentado.
 * `cover(x, y)` (0..1) limita el efecto, p. ej. a una selección. Devuelve cuántos píxeles se borraron.
 */
export function eraseMask(data: Uint8ClampedArray, w: number, h: number, mask: Uint8Array, bounds: { x: number; y: number; width: number; height: number }, soften = true, cover?: (x: number, y: number) => number): number {
  let n = 0;
  const x0 = Math.max(0, bounds.x - 1), y0 = Math.max(0, bounds.y - 1), x1 = Math.min(w, bounds.x + bounds.width + 1), y1 = Math.min(h, bounds.y + bounds.height + 1);
  const edge: number[] = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const p = y * w + x; const c = cover ? cover(x, y) : 1;
    if (c <= 0) continue;
    if (mask[p]) { const i = p * 4; data[i + 3] = Math.round(data[i + 3] * (1 - c)); n++; }
    else if (soften && ((x > 0 && mask[p - 1]) || (x < w - 1 && mask[p + 1]) || (y > 0 && mask[p - w]) || (y < h - 1 && mask[p + w]))) edge.push(p, c);
  }
  for (let k = 0; k < edge.length; k += 2) { const i = edge[k] * 4; data[i + 3] = Math.round(data[i + 3] * (1 - 0.5 * edge[k + 1])); }
  return n;
}

/**
 * Borrador de fondo: dentro del disco (cx, cy, r) quita los píxeles parecidos a `sample` (RGBA). Lo muy parecido se borra del todo y
 * lo que está en el límite de la tolerancia, a medias; `hardness` (0..1) suaviza el borde del disco. Devuelve el rectángulo tocado.
 */
export function eraseBackgroundDisc(data: Uint8ClampedArray, w: number, h: number, cx: number, cy: number, r: number, sample: number[], tolerance: number, hardness = 0.7, cover?: (x: number, y: number) => number): { x: number; y: number; width: number; height: number } | null {
  const x0 = Math.max(0, Math.floor(cx - r)), y0 = Math.max(0, Math.floor(cy - r)), x1 = Math.min(w, Math.ceil(cx + r)), y1 = Math.min(h, Math.ceil(cy + r));
  if (x1 <= x0 || y1 <= y0) return null;
  const hard = Math.min(0.99, Math.max(0, hardness));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const dd = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (dd > r) continue;
    const i = (y * w + x) * 4; if (data[i + 3] === 0) continue;
    const dist = px(data, i, sample); if (dist > tolerance) continue;
    const match = dist <= tolerance * 0.6 ? 1 : 1 - (dist - tolerance * 0.6) / (tolerance * 0.4 || 1);
    const rim = dd <= r * hard ? 1 : 1 - (dd - r * hard) / (r * (1 - hard) || 1);
    const c = cover ? cover(x, y) : 1;
    data[i + 3] = Math.round(data[i + 3] * (1 - match * rim * c));
  }
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * Endereza: gira el contenido `deg` grados (sentido horario en pantalla) alrededor de (cx, cy), sin tocar los píxeles
 * (capas de pintura con `rotation`, trazados con su geometría). Texto y formas simples no se mueven: devuelve cuántas quedaron sin enderezar.
 */
export function straightenLayers(doc: StudioDocument, cx: number, cy: number, deg: number): { doc: StudioDocument; skipped: number } {
  if (!deg) return { doc, skipped: 0 };
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  let skipped = 0;
  const layers = doc.layers.map((l): Layer => {
    if (l.kind === "raster") {
      const mx = l.x + l.width / 2 - cx, my = l.y + l.height / 2 - cy;
      const nx = cx + c * mx - s * my, ny = cy + s * mx + c * my;
      const rot = (((l.rotation ?? 0) + deg) % 360 + 360) % 360;
      return { ...l, x: nx - l.width / 2, y: ny - l.height / 2, rotation: rot === 0 ? undefined : rot > 180 ? rot - 360 : rot };
    }
    if (l.kind === "path") {
      const m: [number, number, number, number, number, number] = [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
      const abs = transformSubpathsLocal(l.subpaths, l.x, l.y, m);
      return { ...l, x: abs.x, y: abs.y, subpaths: abs.subpaths };
    }
    skipped++;
    return l;
  });
  return { doc: { ...doc, layers, updatedAt: Date.now() }, skipped };
}

function transformSubpathsLocal(subs: Subpath[], x: number, y: number, m: [number, number, number, number, number, number]) {
  const ap = (px: number, py: number) => ({ x: m[0] * px + m[2] * py + m[4], y: m[1] * px + m[3] * py + m[5] });
  const dv = (dx: number, dy: number) => ({ x: m[0] * dx + m[2] * dy, y: m[1] * dx + m[3] * dy });
  const moved = subs.map((sp) => ({
    ...sp,
    nodes: sp.nodes.map((a) => {
      const p = ap(a.x + x, a.y + y), i = dv(a.inX, a.inY), o = dv(a.outX, a.outY);
      return { ...a, x: p.x, y: p.y, inX: i.x, inY: i.y, outX: o.x, outY: o.y };
    }),
  }));
  let minX = Infinity, minY = Infinity;
  for (const sp of moved) for (const n of sp.nodes) { minX = Math.min(minX, n.x); minY = Math.min(minY, n.y); }
  if (!Number.isFinite(minX)) return { x, y, subpaths: subs };
  return { x: minX, y: minY, subpaths: moved.map((sp) => ({ ...sp, nodes: sp.nodes.map((n) => ({ ...n, x: n.x - minX, y: n.y - minY })) })) };
}
