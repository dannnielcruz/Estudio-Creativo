/** Puente entre los lienzos y las guías automáticas de `@estudio/document` (ADR 0070). */
import {
  groupOf, rotatedRect, smartSnap, snapTolerance, unionRects,
  type Layer, type SmartSnap, type SnapRect, type SnapTargets, type StudioDocument,
} from "@estudio/document";
import { getBitmap, layerBounds, textCenter } from "./render";
import { useApp } from "./store";
import { useGuides } from "./guideStore";

const contentCache = new WeakMap<HTMLCanvasElement, SnapRect | null>();

/** Zona con píxeles visibles de un bitmap (null si está vacío). Las versiones de un bitmap no cambian: se guarda. */
function contentOf(bmp: HTMLCanvasElement): SnapRect | null {
  const known = contentCache.get(bmp);
  if (known !== undefined) return known;
  const { width: w, height: h } = bmp;
  let found: SnapRect | null = null;
  if (w && h) {
    const data = bmp.getContext("2d")!.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      let left = 0;
      while (left < w && data[(y * w + left) * 4 + 3] <= 12) left++;
      if (left === w) continue;
      let right = w - 1;
      while (data[(y * w + right) * 4 + 3] <= 12) right--;
      if (left < x0) x0 = left;
      if (right > x1) x1 = right;
      if (y < y0) y0 = y;
      y1 = y;
    }
    if (x1 >= 0) found = { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
  }
  contentCache.set(bmp, found);
  return found;
}

/** Caja que la persona ve: sin el margen transparente de una imagen o trazo, y ya girada. */
export function visualBounds(l: Layer): SnapRect | null {
  if (l.kind === "raster") {
    const bmp = getBitmap(l.assetId);
    let r: SnapRect = { x: l.x, y: l.y, width: l.width, height: l.height };
    if (bmp) {
      const c = contentOf(bmp);
      if (!c) return null;
      const kx = l.width / bmp.width, ky = l.height / bmp.height;
      r = { x: l.x + c.x * kx, y: l.y + c.y * ky, width: c.width * kx, height: c.height * ky };
    }
    return rotatedRect(r, l.rotation ?? 0, l.x + l.width / 2, l.y + l.height / 2);
  }
  const b = layerBounds(l);
  if (l.kind === "text" && l.rotation && !l.pathId) {
    const c = textCenter(l);
    return rotatedRect(b, l.rotation, c.x, c.y);
  }
  return b;
}

const shown = (doc: StudioDocument, l: Layer) => l.visible && !(l.groupId && doc.groups?.length && !groupOf(doc, l.groupId).visible);

/** Guías del usuario y cuadrícula: valen aunque las guías automáticas estén apagadas. */
function guideAndGrid(doc: StudioDocument, grid: number): SnapTargets {
  const guides = useApp.getState().showRulers && !useGuides.getState().hidden ? doc.guides ?? [] : [];
  return { guidesX: guides.filter((g) => g.axis === "x").map((g) => g.pos), guidesY: guides.filter((g) => g.axis === "y").map((g) => g.pos), grid };
}

/** Blancos del imán en un documento: lienzo o mesas, capas visibles que no se mueven, guías y cuadrícula. */
export function docTargets(doc: StudioDocument, moving: ReadonlySet<string>, { canvas = true, grid = 0 } = {}): SnapTargets {
  const base = guideAndGrid(doc, grid);
  if (!useApp.getState().snapEdges) return base;
  const boards: SnapRect[] = [...(canvas ? [{ x: 0, y: 0, width: doc.width, height: doc.height }] : []), ...doc.artboards];
  const objects: SnapRect[] = [];
  for (const l of doc.layers) {
    if (moving.has(l.id) || !shown(doc, l)) continue;
    const b = visualBounds(l);
    // Los fondos a sangre ya están representados por el lienzo.
    if (b && !boards.some((a) => b.x <= a.x + 0.5 && b.y <= a.y + 0.5 && b.x + b.width >= a.x + a.width - 0.5 && b.y + b.height >= a.y + a.height - 0.5)) objects.push(b);
  }
  return { ...base, canvas: boards, objects };
}

export const movingBox = (doc: StudioDocument, ids: ReadonlySet<string>): SnapRect | null =>
  unionRects(doc.layers.filter((l) => ids.has(l.id)).flatMap((l) => visualBounds(l) ?? []));

/** Estado del imán durante un arrastre: recuerda a qué está pegado. */
export interface Snapper {
  box: SnapRect;
  targets: SnapTargets;
  last: SmartSnap | null;
}

export const createSnapper = (box: SnapRect, targets: SnapTargets): Snapper => ({ box, targets, last: null });

/**
 * Aplica el imán al desplazamiento (dx, dy) del arrastre. Sin cuadrícula ni guías no actúa hasta que el
 * puntero se mueve 3 px (un toque no mueve nada); Ctrl/⌘ lo suspende.
 */
export function snapDrag(
  s: Snapper, dx: number, dy: number, zoom: number,
  e: { pointerType: string; ctrlKey: boolean; metaKey: boolean },
  axes?: { x?: boolean; y?: boolean },
): { dx: number; dy: number } {
  // Con cuadrícula o guías a la vista se alinea desde el primer píxel.
  const marks = !!(s.targets.grid || s.targets.guidesX?.length || s.targets.guidesY?.length);
  if (e.ctrlKey || e.metaKey || (!marks && !s.last && Math.hypot(dx, dy) * zoom <= 3)) { s.last = null; return { dx, dy }; }
  const r = smartSnap({ ...s.box, x: s.box.x + dx, y: s.box.y + dy }, s.targets, { tolerance: snapTolerance(e.pointerType, zoom), lock: s.last?.lock, axes });
  const fresh = (r.lock.x !== undefined && r.lock.x !== s.last?.lock.x) || (r.lock.y !== undefined && r.lock.y !== s.last?.lock.y);
  // Con dedo o lápiz la mano tapa la línea: un toque háptico avisa que se pegó.
  if (fresh && e.pointerType !== "mouse") navigator.vibrate?.(8);
  s.last = r;
  return { dx: dx + r.dx, dy: dy + r.dy };
}
