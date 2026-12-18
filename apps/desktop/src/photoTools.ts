import { addAsset, floodFill, maskAt, updateLayer, type RasterLayer } from "@estudio/document";
import { useApp, type Rect } from "./store";
import { commitVersion } from "./raster";
import { createCanvas, getBitmap } from "./render";
import { maskInto } from "./selectionOps";

export const hexToRgb = (hex: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const n = m ? parseInt(m[1], 16) : 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const toHex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");

/** Cuentagotas: toma el color visible (todas las capas) en un punto del documento. */
export function eyedrop(canvas: HTMLCanvasElement, x: number, y: number, toBackground: boolean) {
  const st = useApp.getState();
  const px = Math.floor(x), py = Math.floor(y);
  if (!st.doc || px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) return;
  const [r, g, b, a] = canvas.getContext("2d")!.getImageData(px, py, 1, 1).data;
  const hex = a < 8 ? (st.doc.background ?? "#ffffff") : toHex(r, g, b);
  st.setColors(toBackground ? { bg: hex } : { fg: hex });
}

/** Bote de pintura sobre la capa de pintura activa, dentro de la selección si la hay. */
export function bucketFill(layer: RasterLayer, x: number, y: number) {
  const st = useApp.getState(); const o = st.options;
  const W = layer.width, H = layer.height;
  const lx = Math.floor(x - layer.x), ly = Math.floor(y - layer.y);
  if (lx < 0 || ly < 0 || lx >= W || ly >= H) return;
  const work = createCanvas(W, H); const ctx = work.getContext("2d", { willReadFrequently: true })!;
  const base = getBitmap(layer.assetId);
  if (base) ctx.drawImage(base, 0, 0, W, H);
  const img = ctx.getImageData(0, 0, work.width, work.height);
  const sel = st.selection;
  const limit: Rect | null = sel ? { x: sel.x - layer.x, y: sel.y - layer.y, width: sel.width, height: sel.height } : null;
  const { mask, bounds } = floodFill(img.data, work.width, work.height, lx, ly, o.bucketTolerance, limit);
  if (!bounds) { st.toast("Haz clic dentro de la selección.", "info"); return; }
  const [cr, cg, cb] = hexToRgb(st.fg); const a0 = o.brushOpacity / 100;
  const d = img.data;
  for (let yy = bounds.y; yy < bounds.y + bounds.height; yy++) {
    for (let xx = bounds.x; xx < bounds.x + bounds.width; xx++) {
      if (!mask[yy * work.width + xx]) continue;
      const cov = st.selMask ? maskAt(st.selMask, xx + layer.x, yy + layer.y) / 255 : 1;
      if (cov === 0) continue;
      const i = (yy * work.width + xx) * 4;
      const a = a0 * cov;
      const sa = d[i + 3] / 255; const oa = a + sa * (1 - a);
      d[i] = Math.round((cr * a + d[i] * sa * (1 - a)) / oa);
      d[i + 1] = Math.round((cg * a + d[i + 1] * sa * (1 - a)) / oa);
      d[i + 2] = Math.round((cb * a + d[i + 2] * sa * (1 - a)) / oa);
      d[i + 3] = Math.round(oa * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const asset = commitVersion(layer.assetId, work, bounds);
  st.commit("Bote de pintura", (doc) => updateLayer(addAsset(doc, asset), layer.id, { assetId: asset.id } as Partial<RasterLayer>));
}

/** Dibuja el degradado (color principal → color de fondo) en `work`, sobre `base`, dentro de la selección. */
export function paintGradient(work: HTMLCanvasElement, base: HTMLCanvasElement | null, layer: RasterLayer, p0: { x: number; y: number }, p1: { x: number; y: number }) {
  const st = useApp.getState(); const o = st.options;
  const ctx = work.getContext("2d")!;
  ctx.save();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, work.width, work.height);
  if (base) ctx.drawImage(base, 0, 0, work.width, work.height);
  const m = st.selMask, sel = st.selection;
  // Con una selección con forma, el degradado se dibuja aparte y se recorta con la máscara.
  const target = m ? createCanvas(work.width, work.height) : work;
  const tctx = target.getContext("2d")!;
  if (!m) {
    ctx.beginPath();
    if (sel) ctx.rect(sel.x - layer.x, sel.y - layer.y, sel.width, sel.height); else ctx.rect(0, 0, work.width, work.height);
    ctx.clip();
    ctx.globalAlpha = o.brushOpacity / 100;
  }
  const g = o.gradientType === "radial"
    ? tctx.createRadialGradient(p0.x, p0.y, 0, p0.x, p0.y, Math.max(1, Math.hypot(p1.x - p0.x, p1.y - p0.y)))
    : tctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
  g.addColorStop(0, st.fg); g.addColorStop(1, st.bg);
  tctx.fillStyle = g; tctx.fillRect(0, 0, work.width, work.height);
  if (m) { maskInto(tctx, m, layer.x, layer.y); ctx.globalAlpha = o.brushOpacity / 100; ctx.drawImage(target, 0, 0); target.width = 0; }
  ctx.restore();
}
