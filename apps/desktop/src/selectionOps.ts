import {
  combineMasks, ellipseMask, featherMask, growMask, invertMask, maskIsEmpty, polygonMask, quickMask, rectMask, wandMask,
  type Mask, type MaskMode,
} from "@estudio/document";
import { useApp, type Rect } from "./store";
import { createCanvas } from "./render";

const canvasCache = new WeakMap<Mask, HTMLCanvasElement>();

/** Lienzo con la cobertura de la máscara en el canal alfa (se reutiliza mientras la máscara no cambie). */
export function maskCanvas(m: Mask): HTMLCanvasElement {
  let c = canvasCache.get(m);
  if (!c) {
    c = createCanvas(m.width, m.height);
    const img = c.getContext("2d")!.createImageData(m.width, m.height);
    for (let i = 0; i < m.data.length; i++) img.data[i * 4 + 3] = m.data[i];
    c.getContext("2d")!.putImageData(img, 0, 0);
    canvasCache.set(m, c);
  }
  return c;
}

/** Selección actual como máscara (un rectángulo se convierte en máscara completa). */
export function currentMask(): Mask | null {
  const st = useApp.getState();
  if (st.selMask) return st.selMask;
  if (st.selection && st.doc) { const m = rectMask(st.selection, st.doc.width, st.doc.height); return maskIsEmpty(m) ? null : m; }
  return null;
}

export function setMask(m: Mask | null) {
  useApp.getState().setSelectionMask(m && !maskIsEmpty(m) ? m : null);
}

export const modeFromEvent = (e: { shiftKey: boolean; altKey: boolean }): MaskMode =>
  e.shiftKey && e.altKey ? "intersect" : e.shiftKey ? "add" : e.altKey ? "subtract" : "replace";

export function marqueeMask(shape: "rect" | "ellipse", r: Rect, W: number, H: number): Mask {
  return shape === "ellipse" ? ellipseMask(r, W, H) : rectMask(r, W, H);
}

export function applyShape(base: Mask | null, shape: Mask, mode: MaskMode) {
  setMask(combineMasks(base, shape, mode));
}

export function lassoSelect(base: Mask | null, pts: { x: number; y: number }[], mode: MaskMode) {
  const d = useApp.getState().doc; if (!d) return;
  applyShape(base, polygonMask(pts, d.width, d.height), mode);
}

/** Varita mágica sobre la imagen visible (el lienzo principal). */
export function wandSelect(canvas: HTMLCanvasElement, x: number, y: number, mode: MaskMode) {
  const st = useApp.getState(); const d = st.doc; if (!d) return;
  const px = Math.floor(x), py = Math.floor(y);
  if (px < 0 || py < 0 || px >= d.width || py >= d.height) return;
  const img = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  applyShape(currentMask(), wandMask(img.data, canvas.width, canvas.height, px, py, st.options.wandTolerance, st.options.wandContiguous), mode);
}

export function invertSelection() {
  const st = useApp.getState(); const d = st.doc; if (!d) return;
  setMask(invertMask(currentMask(), d.width, d.height));
}

export function modifySelection(op: "grow" | "shrink" | "feather", px: number) {
  const st = useApp.getState(); const d = st.doc; const m = currentMask();
  if (!d || !m) { st.toast("Primero haz una selección.", "info"); return; }
  setMask(op === "feather" ? featherMask(m, px, d.width, d.height) : growMask(m, op === "grow" ? px : -px, d.width, d.height));
}

/** Aplica la selección (con bordes suaves) a un lienzo: deja solo lo que cae dentro. `ox, oy` = origen del lienzo en el documento. */
export function maskInto(ctx: CanvasRenderingContext2D, m: Mask, ox: number, oy: number) {
  ctx.save(); ctx.globalCompositeOperation = "destination-in"; ctx.globalAlpha = 1;
  ctx.drawImage(maskCanvas(m), m.x - ox, m.y - oy);
  ctx.restore();
}

/** Una pincelada de selección rápida sobre los píxeles visibles: suma (o resta) a `base`. */
export function quickDab(rgba: Uint8ClampedArray, W: number, H: number, x: number, y: number, base: Mask | null, subtract: boolean): Mask | null {
  const st = useApp.getState();
  const dab = quickMask(rgba, W, H, x, y, st.options.quickSize / 2, st.options.wandTolerance);
  if (maskIsEmpty(dab)) return base;
  const out = subtract ? (base ? combineMasks(base, dab, "subtract") : null) : base ? combineMasks(base, dab, "add") : dab;
  setMask(out);
  return out && !maskIsEmpty(out) ? out : null;
}
