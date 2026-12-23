import { addAsset, eraseMask, floodFill, floodFillClosed, maskAt, similarMask, updateLayer, type RasterLayer } from "@estudio/document";
import { useApp, type Rect } from "./store";
import { commitVersion } from "./raster";
import { createCanvas, getBitmap } from "./render";
import { maskInto } from "./selectionOps";
import { maskValueOf } from "./maskOps";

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
  // Con capa de referencia, los límites salen de sus líneas y no de la capa que se pinta.
  const ref = st.doc?.layers.find((l): l is RasterLayer => l.kind === "raster" && !!l.reference && l.visible && l.id !== layer.id);
  let lines = img.data;
  if (ref) {
    const rc = createCanvas(W, H); const rctx = rc.getContext("2d", { willReadFrequently: true })!;
    const bmp = getBitmap(ref.assetId);
    if (bmp) rctx.drawImage(bmp, ref.x - layer.x, ref.y - layer.y, ref.width, ref.height);
    lines = rctx.getImageData(0, 0, W, H).data;
    rc.width = 0;
  }
  const sel = st.selection;
  const limit: Rect | null = sel ? { x: sel.x - layer.x, y: sel.y - layer.y, width: sel.width, height: sel.height } : null;
  const { mask, bounds } = floodFillClosed(lines, work.width, work.height, lx, ly, o.bucketTolerance, limit, o.bucketGap, ref ? 2 : 0);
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
      if (layer.alphaLock) {
        // Transparencia bloqueada: cambia el color de lo pintado y el alfa se queda igual.
        if (d[i + 3]) { d[i] = Math.round(cr * a + d[i] * (1 - a)); d[i + 1] = Math.round(cg * a + d[i + 1] * (1 - a)); d[i + 2] = Math.round(cb * a + d[i + 2] * (1 - a)); }
        continue;
      }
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
export function paintGradient(work: HTMLCanvasElement, base: HTMLCanvasElement | null, origin: { x: number; y: number }, p0: { x: number; y: number }, p1: { x: number; y: number }, asMask = false) {
  const st = useApp.getState(); const o = st.options;
  const ctx = work.getContext("2d")!;
  ctx.save();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, work.width, work.height);
  if (base) ctx.drawImage(base, 0, 0, work.width, work.height);
  const m = st.selMask, sel = st.selection;
  const op = o.brushOpacity / 100;
  const stop = (hex: string) => (asMask ? `rgba(0,0,0,${maskValueOf(hex) / 255})` : hex);
  const g = (c: CanvasRenderingContext2D) => {
    const gr = o.gradientType === "radial"
      ? c.createRadialGradient(p0.x, p0.y, 0, p0.x, p0.y, Math.max(1, Math.hypot(p1.x - p0.x, p1.y - p0.y)))
      : c.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
    // En la máscara cuenta la claridad: blanco = visible (opaco), negro = oculto (transparente).
    gr.addColorStop(0, stop(st.fg)); gr.addColorStop(1, stop(st.bg));
    return gr;
  };
  if (m) {
    // Selección con forma: el degradado (y, en máscaras, el hueco que reemplaza) se recortan con la máscara.
    const paint = createCanvas(work.width, work.height); const pc = paint.getContext("2d")!;
    pc.fillStyle = g(pc); pc.fillRect(0, 0, work.width, work.height); maskInto(pc, m, origin.x, origin.y);
    if (asMask) {
      const hole = createCanvas(work.width, work.height); const hc = hole.getContext("2d")!;
      hc.fillStyle = "#000"; hc.fillRect(0, 0, hole.width, hole.height); maskInto(hc, m, origin.x, origin.y);
      ctx.globalAlpha = op; ctx.globalCompositeOperation = "destination-out"; ctx.drawImage(hole, 0, 0); ctx.globalCompositeOperation = "source-over";
      hole.width = 0;
    }
    ctx.globalAlpha = op; ctx.drawImage(paint, 0, 0); paint.width = 0;
  } else {
    ctx.beginPath();
    if (sel) ctx.rect(sel.x - origin.x, sel.y - origin.y, sel.width, sel.height); else ctx.rect(0, 0, work.width, work.height);
    ctx.clip();
    if (asMask) { ctx.globalAlpha = op; ctx.globalCompositeOperation = "destination-out"; ctx.fillRect(0, 0, work.width, work.height); ctx.globalCompositeOperation = "source-over"; }
    ctx.globalAlpha = op;
    ctx.fillStyle = g(ctx); ctx.fillRect(0, 0, work.width, work.height);
  }
  ctx.restore();
}

/** Borrador mágico: un clic borra los píxeles de color parecido (contiguos o de toda la capa), dentro de la selección si la hay. */
export function magicErase(layer: RasterLayer, x: number, y: number) {
  const st = useApp.getState(); const o = st.options;
  const W = layer.width, H = layer.height;
  const lx = Math.floor(x - layer.x), ly = Math.floor(y - layer.y);
  if (lx < 0 || ly < 0 || lx >= W || ly >= H) return;
  const base = getBitmap(layer.assetId);
  if (!base) { st.toast("La capa no tiene píxeles que borrar.", "info"); return; }
  const work = createCanvas(W, H); const ctx = work.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(base, 0, 0, W, H);
  const img = ctx.getImageData(0, 0, W, H);
  if (img.data[(ly * W + lx) * 4 + 3] === 0) { st.toast("Ahí la capa ya es transparente.", "info"); return; }
  const g = o.magicContiguous ? floodFill(img.data, W, H, lx, ly, o.magicTolerance) : similarMask(img.data, W, H, lx, ly, o.magicTolerance);
  if (!g.bounds) return;
  const sel = st.selection, sm = st.selMask;
  const cover = sel || sm ? (xx: number, yy: number) => (sm ? maskAt(sm, xx + layer.x, yy + layer.y) / 255 : xx + layer.x >= sel!.x && yy + layer.y >= sel!.y && xx + layer.x < sel!.x + sel!.width && yy + layer.y < sel!.y + sel!.height ? 1 : 0) : undefined;
  const n = eraseMask(img.data, W, H, g.mask, g.bounds, true, cover);
  if (!n) { st.toast("No hay nada que borrar ahí (revisa la selección).", "info"); return; }
  ctx.putImageData(img, 0, 0);
  const asset = commitVersion(layer.assetId, work, { x: g.bounds.x - 1, y: g.bounds.y - 1, width: g.bounds.width + 2, height: g.bounds.height + 2 });
  st.commit("Borrador mágico", (doc) => updateLayer(addAsset(doc, asset), layer.id, { assetId: asset.id } as Partial<RasterLayer>));
}

/** Deja `work` con el color nuevo pero con la transparencia que tenía `base` (píxeles transparentes bloqueados). */
export function keepAlpha(work: HTMLCanvasElement, base: CanvasImageSource | null) {
  const c = createCanvas(work.width, work.height); const x = c.getContext("2d")!;
  if (base) x.drawImage(base, 0, 0, work.width, work.height);
  x.globalCompositeOperation = "source-atop";
  x.drawImage(work, 0, 0);
  const w = work.getContext("2d")!;
  w.clearRect(0, 0, work.width, work.height);
  w.drawImage(c, 0, 0);
  c.width = 0;
}
