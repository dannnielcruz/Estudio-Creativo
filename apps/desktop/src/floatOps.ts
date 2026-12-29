/**
 * Transformar solo lo seleccionado: se separan los píxeles elegidos («flotantes») del resto de la capa, se mueven,
 * escalan o giran aparte y al aplicar se vuelven a unir en la misma capa. Aquí está la parte de píxeles.
 */
import { maskIsEmpty, trimMask, type Mask, type RasterLayer } from "@estudio/document";
import { createCanvas } from "./render";
import { maskCanvas } from "./selectionOps";
import { MAX_SIDE, toDoc, type TBox } from "./transformMath";

export interface PixelRect { x: number; y: number; width: number; height: number }
export interface Floating {
  /** Lo que queda de la capa (ya sin lo seleccionado), en coordenadas del documento. */
  rest: { canvas: HTMLCanvasElement; x: number; y: number };
  /** Píxeles seleccionados, ajustados a lo que de verdad está pintado. */
  lifted: HTMLCanvasElement;
  box: TBox;
  mask: Mask;
}

const corners = (b: TBox) => [-1, 1].flatMap((i) => [-1, 1].map((j) => toDoc(b, (i * b.w) / 2, (j * b.h) / 2)));
function boundsOf(pts: { x: number; y: number }[]): PixelRect {
  // El margen de 0,001 evita que el error de coma flotante del giro añada una fila o columna de más.
  const x0 = Math.floor(Math.min(...pts.map((p) => p.x)) + 1e-3), y0 = Math.floor(Math.min(...pts.map((p) => p.y)) + 1e-3);
  const x1 = Math.ceil(Math.max(...pts.map((p) => p.x)) - 1e-3), y1 = Math.ceil(Math.max(...pts.map((p) => p.y)) - 1e-3);
  return { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };
}
const union = (a: PixelRect, b: PixelRect): PixelRect => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
};

/** Caja mínima de los píxeles con algo de opacidad, o null si está vacío. */
function paintedBounds(c: HTMLCanvasElement): PixelRect | null {
  const { data } = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (data[(y * c.width + x) * 4 + 3]) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/** Separa lo seleccionado de la capa (si está girada, el giro queda horneado). Null si la selección no toca nada pintado. */
export function lift(layer: RasterLayer, src: HTMLCanvasElement, mask: Mask): Floating | null {
  const own: TBox = { cx: layer.x + layer.width / 2, cy: layer.y + layer.height / 2, w: layer.width, h: layer.height, rot: layer.rotation ?? 0 };
  const lb = boundsOf(corners(own));
  const rest = createCanvas(lb.width, lb.height); const rx = rest.getContext("2d")!;
  rx.imageSmoothingQuality = "high";
  rx.translate(own.cx - lb.x, own.cy - lb.y); rx.rotate((own.rot * Math.PI) / 180);
  rx.drawImage(src, -own.w / 2, -own.h / 2, own.w, own.h);
  rx.setTransform(1, 0, 0, 1, 0, 0);

  const x0 = Math.max(lb.x, mask.x), y0 = Math.max(lb.y, mask.y);
  const x1 = Math.min(lb.x + lb.width, mask.x + mask.width), y1 = Math.min(lb.y + lb.height, mask.y + mask.height);
  if (x1 <= x0 || y1 <= y0) return null;
  const cut = createCanvas(x1 - x0, y1 - y0); const cx = cut.getContext("2d", { willReadFrequently: true })!;
  cx.drawImage(rest, lb.x - x0, lb.y - y0);
  cx.globalCompositeOperation = "destination-in";
  cx.drawImage(maskCanvas(mask), mask.x - x0, mask.y - y0);
  const b = paintedBounds(cut);
  if (!b) return null;
  const lifted = createCanvas(b.width, b.height);
  lifted.getContext("2d")!.drawImage(cut, -b.x, -b.y);

  rx.globalCompositeOperation = "destination-out";
  rx.drawImage(maskCanvas(mask), mask.x - lb.x, mask.y - lb.y);
  rx.globalCompositeOperation = "source-over";
  const box = { cx: x0 + b.x + b.width / 2, cy: y0 + b.y + b.height / 2, w: b.width, h: b.height, rot: 0 };
  return { rest: { canvas: rest, x: lb.x, y: lb.y }, lifted, box, mask };
}

/** Reducciones grandes por pasos para no perder calidad. */
function halved(src: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  let cur = src;
  while (cur.width / 2 > w && cur.width > 2) { const k = createCanvas(Math.ceil(cur.width / 2), cur.height); k.getContext("2d")!.drawImage(cur, 0, 0, k.width, k.height); cur = k; }
  while (cur.height / 2 > h && cur.height > 2) { const k = createCanvas(cur.width, Math.ceil(cur.height / 2)); k.getContext("2d")!.drawImage(cur, 0, 0, k.width, k.height); cur = k; }
  return cur;
}

/** La capa completa con lo seleccionado puesto en la caja `to`. `final` usa la reducción de mejor calidad. Null = demasiado grande. */
export function compose(f: Floating, to: TBox, final = false): { canvas: HTMLCanvasElement; x: number; y: number; width: number; height: number } | null {
  const area = union({ x: f.rest.x, y: f.rest.y, width: f.rest.canvas.width, height: f.rest.canvas.height }, boundsOf(corners(to)));
  if (area.width > MAX_SIDE || area.height > MAX_SIDE) return null;
  const out = createCanvas(area.width, area.height); const ctx = out.getContext("2d")!;
  ctx.drawImage(f.rest.canvas, f.rest.x - area.x, f.rest.y - area.y);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.translate(to.cx - area.x, to.cy - area.y); ctx.rotate((to.rot * Math.PI) / 180);
  ctx.drawImage(final ? halved(f.lifted, to.w, to.h) : f.lifted, -to.w / 2, -to.h / 2, to.w, to.h);
  return { canvas: out, ...area };
}

/** La selección, llevada de la caja de partida a la de llegada (recortada al documento). */
export function moveMask(m: Mask, from: TBox, to: TBox, W: number, H: number): Mask | null {
  const c = createCanvas(W, H); const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.translate(to.cx, to.cy); ctx.rotate((to.rot * Math.PI) / 180); ctx.scale(to.w / from.w, to.h / from.h); ctx.translate(-from.cx, -from.cy);
  ctx.drawImage(maskCanvas(m), m.x, m.y);
  const img = ctx.getImageData(0, 0, W, H).data;
  const data = new Uint8ClampedArray(W * H);
  for (let i = 0; i < data.length; i++) data[i] = img[i * 4 + 3];
  const out = trimMask({ x: 0, y: 0, width: W, height: H, data });
  return maskIsEmpty(out) ? null : out;
}
