import { useTouch } from "./touch/touchStore";
import { eraseBackgroundDisc, gaussianBlur, maskAt, stampClone, stampDodgeBurn, stampFocus, stampHeal, stampSponge, stampRedEye, stampSmudge, stampSpot, type Cover, type Region } from "@estudio/document";
import { createCanvas } from "./render";
import { useApp, type Rect } from "./store";

/** Origen del sello de clonar, en coordenadas del documento. `offset` se fija con el primer trazo y se conserva (alineado). */
export const cloneSource: { x: number; y: number; set: boolean; offset: { x: number; y: number } | null } = { x: 0, y: 0, set: false, offset: null };
export function setCloneSource(x: number, y: number) { cloneSource.x = x; cloneSource.y = y; cloneSource.offset = null; cloneSource.set = true; }

export type RetouchTool = "clone" | "smudge" | "dodge" | "heal" | "spot" | "redeye" | "bgerase" | "blur" | "sharpen" | "sponge" | "history" | "pattern";
export interface RetouchSession {
  tool: RetouchTool; work: HTMLCanvasElement; img: ImageData; snap: Uint8ClampedArray | null; lp: Uint8ClampedArray | null;
  ox: number; oy: number; last: { x: number; y: number }; dirty: Rect | null; offset: { x: number; y: number } | null; p0: { x: number; y: number };
  /** Borrador de fondo: color (RGBA) bajo el centro del pincel al empezar el trazo. */
  sample?: number[];
}

/** Cobertura de la selección en coordenadas locales de la capa. */
function coverOf(ox: number, oy: number): Cover | undefined {
  const st = useApp.getState(); const sel = st.selection, sm = st.selMask;
  if (!sel && !sm) return undefined;
  if (sm) return (x, y) => maskAt(sm, x + ox, y + oy) / 255;
  return (x, y) => { const px = x + ox, py = y + oy; return px >= sel!.x && py >= sel!.y && px < sel!.x + sel!.width && py < sel!.y + sel!.height ? 1 : 0; };
}

export function beginRetouch(tool: RetouchTool, base: HTMLCanvasElement | null, width: number, height: number, ox: number, oy: number, p: { x: number; y: number }, past?: HTMLCanvasElement): RetouchSession | null {
  const st = useApp.getState();
  if ((tool === "clone" || tool === "heal") && !cloneSource.set) { st.toast(useTouch.getState().isTouch ? "Toca «Elegir origen» y luego el punto que quieres copiar." : "Alt+clic para elegir el origen del sello.", "info"); return null; }
  const work = createCanvas(width, height); const ctx = work.getContext("2d", { willReadFrequently: true })!;
  if (base) ctx.drawImage(base, 0, 0, width, height);
  const img = ctx.getImageData(0, 0, width, height);
  const usesSource = tool === "clone" || tool === "heal";
  const offset = usesSource ? (cloneSource.offset ?? { x: cloneSource.x - p.x, y: cloneSource.y - p.y }) : null;
  if (usesSource) cloneSource.offset = offset;
  let snap = usesSource ? new Uint8ClampedArray(img.data) : null;
  if ((tool === "history" || tool === "pattern") && past) snap = new Uint8ClampedArray(past.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, width, height).data);
  const lp = tool === "heal" && snap ? gaussianBlur(new Uint8ClampedArray(snap), width, height, Math.max(2, Math.round(st.options.retouchSize / 4))) : null;
  let sample: number[] | undefined;
  if (tool === "bgerase") {
    const sx = Math.floor(p.x), sy = Math.floor(p.y);
    if (sx < 0 || sy < 0 || sx >= width || sy >= height) return null;
    const i = (sy * width + sx) * 4; sample = [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
    if (sample[3] === 0) { st.toast("Empieza el trazo sobre el color que quieres borrar.", "info"); return null; }
  }
  return { tool, work, img, snap, lp, ox, oy, last: p, dirty: null, offset, p0: p, sample };
}

/** Aplica sellos desde el último punto hasta `p` (coordenadas locales de la capa). Devuelve la zona tocada. */
export function retouchTo(s: RetouchSession, p: { x: number; y: number }, first: boolean): Rect | null {
  const st = useApp.getState(); const o = st.options;
  const size = s.tool === "bgerase" ? o.eraserSize : o.retouchSize, r = size / 2, strength = o.retouchStrength / 100;
  const W = s.img.width, H = s.img.height;
  const cover = coverOf(s.ox, s.oy);
  const dx = p.x - s.last.x, dy = p.y - s.last.y; const dist = Math.hypot(dx, dy);
  const step = Math.max(1, size * 0.15); const n = first ? 1 : Math.max(1, Math.ceil(dist / step));
  const full: Region = { x: 0, y: 0, width: W, height: H, data: s.img.data };
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let i = 1; i <= n; i++) {
    const cx = first ? p.x : s.last.x + (dx * i) / n, cy = first ? p.y : s.last.y + (dy * i) / n;
    const px = first ? cx : s.last.x + (dx * (i - 1)) / n, py = first ? cy : s.last.y + (dy * (i - 1)) / n;
    if (s.tool === "clone" && s.snap && s.offset) stampClone(full, { x: 0, y: 0, width: W, height: H, data: s.snap }, cx, cy, s.offset.x, s.offset.y, r, o.brushHardness, strength, cover);
    else if ((s.tool === "history" || s.tool === "pattern") && s.snap) stampClone(full, { x: 0, y: 0, width: W, height: H, data: s.snap }, cx, cy, 0, 0, r, o.brushHardness, strength, cover);
    else if (s.tool === "heal" && s.snap && s.lp && s.offset) stampHeal(full, { x: 0, y: 0, width: W, height: H, data: s.snap }, s.lp, cx, cy, s.offset.x, s.offset.y, r, o.brushHardness, strength, cover);
    else if (s.tool === "bgerase" && s.sample) eraseBackgroundDisc(s.img.data, W, H, cx, cy, r, s.sample, o.bgTolerance, o.brushHardness / 100, cover);
    else if (s.tool === "spot") stampSpot(full, cx, cy, r, o.brushHardness, 1, cover);
    else if (s.tool === "redeye") stampRedEye(full, cx, cy, r, o.brushHardness, Math.max(strength, 0.8), cover);
    else if (s.tool === "smudge") {
      if (!first) {
        const bx = Math.max(0, Math.floor(Math.min(cx, px) - r) - 2), by = Math.max(0, Math.floor(Math.min(cy, py) - r) - 2);
        const bw = Math.min(W, Math.ceil(Math.max(cx, px) + r) + 2) - bx, bh = Math.min(H, Math.ceil(Math.max(cy, py) + r) + 2) - by;
        if (bw > 0 && bh > 0) {
          const before = new Uint8ClampedArray(bw * bh * 4);
          for (let yy = 0; yy < bh; yy++) before.set(s.img.data.subarray(((by + yy) * W + bx) * 4, ((by + yy) * W + bx + bw) * 4), yy * bw * 4);
          stampSmudge(full, { x: bx, y: by, width: bw, height: bh, data: before }, cx, cy, px, py, r, o.brushHardness, strength, cover);
        }
      }
    } else if (s.tool === "blur" || s.tool === "sharpen") {
      const bx = Math.max(0, Math.floor(cx - r) - 3), by = Math.max(0, Math.floor(cy - r) - 3);
      const bw = Math.min(W, Math.ceil(cx + r) + 3) - bx, bh = Math.min(H, Math.ceil(cy + r) + 3) - by;
      if (bw > 0 && bh > 0) {
        const before = new Uint8ClampedArray(bw * bh * 4);
        for (let yy = 0; yy < bh; yy++) before.set(s.img.data.subarray(((by + yy) * W + bx) * 4, ((by + yy) * W + bx + bw) * 4), yy * bw * 4);
        stampFocus(full, { x: bx, y: by, width: bw, height: bh, data: before }, cx, cy, r, o.brushHardness, s.tool === "blur" ? strength : strength * 0.5, s.tool, cover);
      }
    } else if (s.tool === "sponge") stampSponge(full, cx, cy, r, o.brushHardness, strength, o.spongeMode, cover);
    else if (s.tool === "dodge") stampDodgeBurn(full, cx, cy, r, o.brushHardness, strength, o.dodgeMode, cover);
    x0 = Math.min(x0, Math.floor(cx - r) - 2); y0 = Math.min(y0, Math.floor(cy - r) - 2); x1 = Math.max(x1, Math.ceil(cx + r) + 2); y1 = Math.max(y1, Math.ceil(cy + r) + 2);
  }
  s.last = p;
  x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1);
  if (x1 <= x0 || y1 <= y0) return null;
  const rect = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  s.work.getContext("2d")!.putImageData(s.img, 0, 0, rect.x, rect.y, rect.width, rect.height);
  s.dirty = s.dirty ? { x: Math.min(s.dirty.x, rect.x), y: Math.min(s.dirty.y, rect.y), width: Math.max(s.dirty.x + s.dirty.width, rect.x + rect.width) - Math.min(s.dirty.x, rect.x), height: Math.max(s.dirty.y + s.dirty.height, rect.y + rect.height) - Math.min(s.dirty.y, rect.y) } : rect;
  return rect;
}
