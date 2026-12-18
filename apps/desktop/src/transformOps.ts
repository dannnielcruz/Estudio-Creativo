import { create } from "zustand";
import { addAsset, updateLayer, type RasterLayer, type StudioDocument } from "@estudio/document";
import { useApp } from "./store";
import { commitFull } from "./raster";
import { createCanvas, getBitmap } from "./render";
import { MAX_SIDE, normRot, type TBox } from "./transformMath";

/** Transformación libre (Ctrl/⌘ T): se previsualiza con el tamaño y el giro de la capa y, al aplicar, se remuestrean los píxeles. */
interface TState {
  active: boolean; layerId: string | null; box: TBox | null; start: StudioDocument | null; startBox: TBox | null;
  /** Mantener proporción de forma fija (casilla de la barra de opciones); Mayús la invierte mientras se arrastra. */
  keep: boolean;
  set(p: Partial<Pick<TState, "keep">>): void;
}
export const useTransform = create<TState>((set) => ({ active: false, layerId: null, box: null, start: null, startBox: null, keep: false, set: (p) => set(p) }));

const boxOf = (l: RasterLayer): TBox => ({ cx: l.x + l.width / 2, cy: l.y + l.height / 2, w: l.width, h: l.height, rot: l.rotation ?? 0 });
const patchOf = (b: TBox) => ({ x: b.cx - b.w / 2, y: b.cy - b.h / 2, width: b.w, height: b.h, rotation: b.rot || undefined }) as Partial<RasterLayer>;

/** Capa de pintura activa que se puede transformar, o null (con aviso). */
function target(): RasterLayer | null {
  const st = useApp.getState();
  const l = st.doc?.layers.find((x) => x.id === st.activeLayerId);
  if (!l || l.kind !== "raster" || !l.assetId) { st.toast("Selecciona una capa de pintura con imagen para transformarla.", "error"); return null; }
  if (l.locked) { st.toast("La capa está bloqueada.", "error"); return null; }
  if (l.adjustsBelow) { st.toast("Las capas de ajuste no se transforman.", "info"); return null; }
  return l;
}

export function beginTransform() {
  if (useTransform.getState().active) return;
  const l = target(); const st = useApp.getState(); if (!l || !st.doc) return;
  const box = boxOf(l);
  useTransform.setState({ active: true, layerId: l.id, box, start: st.doc, startBox: box });
}

/** Cambia la caja y la muestra en el lienzo (sin historial hasta aplicar). */
export function setTransformBox(box: TBox) {
  const t = useTransform.getState(); if (!t.active || !t.layerId) return;
  const b = { ...box, rot: normRot(box.rot) };
  useTransform.setState({ box: b });
  useApp.getState().preview((d) => updateLayer(d, t.layerId!, patchOf(b)));
}

export function cancelTransform() {
  const t = useTransform.getState(); if (!t.active) return;
  useTransform.setState({ active: false, layerId: null, box: null, start: null, startBox: null });
  if (t.start) useApp.getState().preview(() => t.start!);
}

export function applyTransform() {
  const t = useTransform.getState(); if (!t.active || !t.box || !t.layerId || !t.start) return;
  const st = useApp.getState(); const box = t.box, sb = t.startBox!;
  const orig = t.start.layers.find((x) => x.id === t.layerId) as RasterLayer | undefined;
  useTransform.setState({ active: false, layerId: null, box: null, start: null, startBox: null });
  if (!orig) return;
  const same = Math.abs(box.cx - sb.cx) < 1e-6 && Math.abs(box.cy - sb.cy) < 1e-6 && Math.abs(box.w - sb.w) < 1e-6 && Math.abs(box.h - sb.h) < 1e-6 && Math.abs(box.rot - sb.rot) < 1e-6;
  if (same) { st.preview(() => t.start!); return; }
  const w = Math.max(1, Math.round(box.w)), h = Math.max(1, Math.round(box.h));
  if (w > MAX_SIDE || h > MAX_SIDE) { st.toast("El resultado sería demasiado grande.", "error"); st.preview(() => t.start!); return; }
  const final = { ...box, w, h };
  // Objeto inteligente: el original no se toca; solo cambia su caja (se remuestrea al dibujar).
  if (orig.smart) {
    st.preview(() => t.start!); st.commit("Transformación libre", (d) => updateLayer(d, orig.id, patchOf(final))); return;
  }
  const src = getBitmap(orig.assetId); if (!src) { st.preview(() => t.start!); return; }
  const out = createCanvas(w, h); const ctx = out.getContext("2d")!;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  // Reducciones grandes por pasos para no perder calidad.
  let cur: CanvasImageSource = src; let cw = src.width, ch = src.height;
  while (cw / 2 > w * 1.0 && cw > 2) { const k = createCanvas(Math.ceil(cw / 2), ch); k.getContext("2d")!.drawImage(cur, 0, 0, k.width, k.height); cur = k; cw = k.width; }
  while (ch / 2 > h * 1.0 && ch > 2) { const k = createCanvas(cw, Math.ceil(ch / 2)); k.getContext("2d")!.drawImage(cur, 0, 0, k.width, k.height); cur = k; ch = k.height; }
  ctx.drawImage(cur, 0, 0, w, h);
  const asset = commitFull(orig.assetId, out);
  st.preview(() => t.start!);
  st.commit("Transformación libre", (d) => updateLayer(addAsset(d, asset), orig.id, { assetId: asset.id, ...patchOf(final) } as Partial<RasterLayer>));
}
