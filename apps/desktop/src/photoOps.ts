import { create } from "zustand";
import { addAsset, sharpen, resizeCanvas, resizeImage, updateLayer, type Anchor9, type RasterLayer } from "@estudio/document";
import { useApp } from "./store";
import { blockSmart } from "./smartOps";
import { commitFull } from "./raster";
import { createCanvas, getBitmap } from "./render";

export type PhotoDialogKind = "transform" | "imageSize" | "canvasSize" | "selGrow" | "selShrink" | "selFeather" | "vectorize" | "printPdf" | "exportWeb" | "skew" | "meshWarp" | "textMesh" | "puppet" | "perspCrop" | "liquify" | "refineEdge" | null;
export const usePhotoDialog = create<{ kind: PhotoDialogKind; open(k: PhotoDialogKind): void }>((set) => ({ kind: null, open: (kind) => set({ kind }) }));

/** Capa de pintura activa y desbloqueada, o null (con aviso). */
export function activeRaster(): RasterLayer | null {
  const st = useApp.getState();
  const l = st.doc?.layers.find((x) => x.id === st.activeLayerId);
  if (!l || l.kind !== "raster") { st.toast("Selecciona una capa de pintura.", "error"); return null; }
  if (l.locked) { st.toast("La capa está bloqueada.", "error"); return null; }
  if (blockSmart(l)) return null;
  if (!l.assetId) { st.toast("La capa está vacía.", "info"); return null; }
  return l;
}

/** Hornea una transformación (voltear, girar, escalar) en los píxeles de la capa manteniendo su centro. */
function bake(label: string, l: RasterLayer, scale: number, angleDeg: number, flipX: boolean, flipY: boolean, scaleY = scale) {
  const src = getBitmap(l.assetId); if (!src) return;
  const w = l.width * scale, h = l.height * scaleY;
  const a = (angleDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(a)), sin = Math.abs(Math.sin(a));
  const nw = Math.max(1, Math.ceil(w * cos + h * sin - 1e-6)), nh = Math.max(1, Math.ceil(w * sin + h * cos - 1e-6));
  if (nw > 16384 || nh > 16384) { useApp.getState().toast("El resultado sería demasiado grande.", "error"); return; }
  const out = createCanvas(nw, nh); const ctx = out.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.translate(nw / 2, nh / 2); ctx.rotate(a); ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
  ctx.drawImage(src, -w / 2, -h / 2, w, h);
  const asset = commitFull(l.assetId, out);
  const cx = l.x + l.width / 2, cy = l.y + l.height / 2;
  useApp.getState().commit(label, (d) => updateLayer(addAsset(d, asset), l.id, {
    assetId: asset.id, width: nw, height: nh, x: Math.round(cx - nw / 2), y: Math.round(cy - nh / 2),
  } as Partial<RasterLayer>));
}

export const flipActive = (axis: "h" | "v") => { const l = activeRaster(); if (l) bake(axis === "h" ? "Voltear horizontal" : "Voltear vertical", l, 1, 0, axis === "h", axis === "v"); };
export const rotateActive90 = (dir: 1 | -1) => { const l = activeRaster(); if (l) bake(dir === 1 ? "Girar 90° a la derecha" : "Girar 90° a la izquierda", l, 1, dir * 90, false, false); };
/** Escala (ancho y alto por separado, en %) y giro desde el centro de la capa; los píxeles se remuestrean. */
export const transformActive = (scalePct: number, angle: number, scaleHPct = scalePct) => {
  const l = activeRaster(); if (!l) return;
  const sx = Math.min(20, Math.max(0.01, scalePct / 100)), sy = Math.min(20, Math.max(0.01, scaleHPct / 100));
  if (sx === 1 && sy === 1 && angle === 0) return;
  bake("Transformar capa", l, sx, angle, false, false, sy);
};

export function applyImageSize(w: number, h: number) {
  useApp.getState().commit("Tamaño de imagen", (d) => resizeImage(d, w, h));
  useApp.getState().setView({ fitted: true });
}
export function applyCanvasSize(w: number, h: number, anchor: Anchor9) {
  useApp.getState().commit("Tamaño de lienzo", (d) => resizeCanvas(d, w, h, anchor));
  useApp.getState().setView({ fitted: true });
}

/**
 * Escala toda la imagen ×2, ×3 o ×4 de verdad: el documento y las capas de pintura pasan a tener esa resolución
 * (remuestreo de alta calidad por pasos y un toque de enfoque). No inventa detalle que la foto no tenga.
 */
export function upscaleImage(factor: 2 | 3 | 4) {
  const st = useApp.getState(); const doc = st.doc; if (!doc) return;
  const w = doc.width * factor, h = doc.height * factor;
  if (w > 16384 || h > 16384) { st.toast("El resultado supera los 16384 px por lado.", "error"); return; }
  const rasters = doc.layers.filter((l): l is RasterLayer => l.kind === "raster" && !!l.assetId);
  let px = 0;
  for (const l of rasters) { const b = getBitmap(l.assetId); if (b) px += b.width * b.height * factor * factor; }
  if (px > 120_000_000) { st.toast("La imagen es demasiado grande para escalarla así.", "error"); return; }
  const made = new Map<string, ReturnType<typeof commitFull>>();
  for (const l of rasters) {
    const src = getBitmap(l.assetId); if (!src) continue;
    let cur: HTMLCanvasElement | ImageBitmap | HTMLImageElement = src; let cw = src.width, ch = src.height;
    const steps = factor === 4 ? [2, 2] : [factor];
    for (const k of steps) {
      const next = createCanvas(cw * k, ch * k); const ctx = next.getContext("2d")!;
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      ctx.drawImage(cur as CanvasImageSource, 0, 0, cw * k, ch * k);
      if (cur !== src) (cur as HTMLCanvasElement).width = 0;
      cur = next; cw *= k; ch *= k;
    }
    const out = cur as HTMLCanvasElement; const octx = out.getContext("2d", { willReadFrequently: true })!;
    const img = octx.getImageData(0, 0, cw, ch);
    sharpen(img.data, cw, ch, 35, 1);
    octx.putImageData(img, 0, 0);
    made.set(l.id, commitFull(l.assetId, out));
  }
  st.commit(`Escalar ×${factor}`, (d) => {
    let out = resizeImage(d, w, h);
    for (const [id, asset] of made) out = updateLayer(addAsset(out, asset), id, { assetId: asset.id } as Partial<RasterLayer>);
    return out;
  });
  st.setView({ fitted: true });
  st.toast(`Imagen escalada ×${factor}: ${w}×${h} px.`, "info");
}
