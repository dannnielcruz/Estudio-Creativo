import { create } from "zustand";
import { addAsset, resizeCanvas, resizeImage, updateLayer, type Anchor9, type RasterLayer } from "@estudio/document";
import { useApp } from "./store";
import { commitFull } from "./raster";
import { createCanvas, getBitmap } from "./render";

export type PhotoDialogKind = "transform" | "imageSize" | "canvasSize" | "selGrow" | "selShrink" | "selFeather" | "vectorize" | null;
export const usePhotoDialog = create<{ kind: PhotoDialogKind; open(k: PhotoDialogKind): void }>((set) => ({ kind: null, open: (kind) => set({ kind }) }));

/** Capa de pintura activa y desbloqueada, o null (con aviso). */
function activeRaster(): RasterLayer | null {
  const st = useApp.getState();
  const l = st.doc?.layers.find((x) => x.id === st.activeLayerId);
  if (!l || l.kind !== "raster") { st.toast("Selecciona una capa de pintura.", "error"); return null; }
  if (l.locked) { st.toast("La capa está bloqueada.", "error"); return null; }
  if (!l.assetId) { st.toast("La capa está vacía.", "info"); return null; }
  return l;
}

/** Hornea una transformación (voltear, girar, escalar) en los píxeles de la capa manteniendo su centro. */
function bake(label: string, l: RasterLayer, scale: number, angleDeg: number, flipX: boolean, flipY: boolean) {
  const src = getBitmap(l.assetId); if (!src) return;
  const w = l.width * scale, h = l.height * scale;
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
export const transformActive = (scalePct: number, angle: number) => {
  const l = activeRaster(); if (!l) return;
  const s = Math.min(20, Math.max(0.01, scalePct / 100));
  if (s === 1 && angle === 0) return;
  bake("Transformar capa", l, s, angle, false, false);
};

export function applyImageSize(w: number, h: number) {
  useApp.getState().commit("Tamaño de imagen", (d) => resizeImage(d, w, h));
  useApp.getState().setView({ fitted: true });
}
export function applyCanvasSize(w: number, h: number, anchor: Anchor9) {
  useApp.getState().commit("Tamaño de lienzo", (d) => resizeCanvas(d, w, h, anchor));
  useApp.getState().setView({ fitted: true });
}
