import { create } from "zustand";
import { addAsset, updateLayer, type Layer, type RasterLayer, type StudioDocument, type TextLayer } from "@estudio/document";
import { useApp } from "./store";
import { commitFull } from "./raster";
import { createCanvas, getBitmap, textMetrics } from "./render";
import { MAX_SIDE, normRot, type TBox } from "./transformMath";

/** Transformación libre (Ctrl/⌘ T): se previsualiza con el tamaño y el giro de la capa y, al aplicar, se remuestrean los píxeles. */
interface TState {
  active: boolean; layerId: string | null; box: TBox | null; start: StudioDocument | null; startBox: TBox | null;
  /** Mantener proporción de forma fija (casilla de la barra de opciones); Mayús la invierte mientras se arrastra. */
  keep: boolean;
  /** Pasos para ⌘Z / ⇧⌘Z mientras la transformación está abierta (cajas anteriores y posteriores). */
  past: TBox[]; future: TBox[];
  set(p: Partial<Pick<TState, "keep">>): void;
}
export const useTransform = create<TState>((set) => ({ active: false, layerId: null, box: null, start: null, startBox: null, keep: false, past: [], future: [], set: (p) => set(p) }));

const boxOf = (l: RasterLayer | TextLayer): TBox => {
  if (l.kind === "text") { const m = textMetrics(l); return { cx: l.x + m.width / 2, cy: l.y + m.height / 2, w: m.width, h: m.height, rot: l.rotation ?? 0 }; }
  return { cx: l.x + l.width / 2, cy: l.y + l.height / 2, w: l.width, h: l.height, rot: l.rotation ?? 0 };
};
const patchOf = (b: TBox) => ({ x: b.cx - b.w / 2, y: b.cy - b.h / 2, width: b.w, height: b.h, rotation: b.rot || undefined }) as Partial<RasterLayer>;

/** Texto: la caja cambia el tamaño de la letra (y el ancho del cuadro si lo tiene) y el giro; la capa queda centrada en la caja. */
export function textPatchOf(start: TextLayer, startBox: TBox, b: TBox): Partial<TextLayer> {
  const sx = b.w / startBox.w, sy = b.h / startBox.h;
  const k = start.boxWidth ? sy : Math.abs(sx - 1) > Math.abs(sy - 1) ? sx : sy;
  const fontSize = Math.min(2000, Math.max(4, Math.round(start.fontSize * k * 10) / 10));
  const f = fontSize / start.fontSize;
  const next = { ...start, fontSize, letterSpacing: start.letterSpacing ? start.letterSpacing * f : start.letterSpacing, boxWidth: start.boxWidth ? Math.max(24, Math.round(b.w)) : undefined } as TextLayer;
  const m = textMetrics(next);
  return { fontSize, letterSpacing: next.letterSpacing, boxWidth: next.boxWidth, x: Math.round(b.cx - m.width / 2), y: Math.round(b.cy - m.height / 2), rotation: b.rot || undefined };
}
const patchForLayer = (l: Layer, startBox: TBox, b: TBox): Partial<Layer> => (l.kind === "text" ? textPatchOf(l, startBox, b) : patchOf(b)) as Partial<Layer>;

/** Capa de pintura activa que se puede transformar, o null (con aviso). */
function target(): RasterLayer | TextLayer | null {
  const st = useApp.getState();
  const l = st.doc?.layers.find((x) => x.id === st.activeLayerId);
  if (l?.kind === "text") {
    if (l.locked) { st.toast("La capa está bloqueada.", "error"); return null; }
    if (l.pathId) { st.toast("El texto sobre trazado se transforma en Vector.", "info"); return null; }
    return l;
  }
  if (!l || l.kind !== "raster" || !l.assetId) { st.toast("Selecciona una capa de pintura con imagen o de texto para transformarla.", "error"); return null; }
  if (l.locked) { st.toast("La capa está bloqueada.", "error"); return null; }
  if (l.adjustsBelow) { st.toast("Las capas de ajuste no se transforman.", "info"); return null; }
  return l;
}

export function beginTransform() {
  if (useTransform.getState().active) return;
  const l = target(); const st = useApp.getState(); if (!l || !st.doc) return;
  const box = boxOf(l);
  useTransform.setState({ active: true, layerId: l.id, box, start: st.doc, startBox: box, past: [], future: [] });
}

/** Cambia la caja y la muestra en el lienzo (sin historial hasta aplicar). */
export function setTransformBox(box: TBox) {
  const t = useTransform.getState(); if (!t.active || !t.layerId) return;
  const b = { ...box, rot: normRot(box.rot) };
  useTransform.setState({ box: b });
  const l0 = t.start?.layers.find((x) => x.id === t.layerId);
  if (l0) useApp.getState().preview((d) => updateLayer(d, t.layerId!, patchForLayer(l0, t.startBox!, b)));
}

/** Guarda la caja actual como paso de deshacer (al empezar un arrastre o editar un campo). */
export function pushTransformStep() {
  const t = useTransform.getState(); if (!t.active || !t.box) return;
  const last = t.past[t.past.length - 1];
  if (last && last.cx === t.box.cx && last.cy === t.box.cy && last.w === t.box.w && last.h === t.box.h && last.rot === t.box.rot) return;
  useTransform.setState({ past: [...t.past.slice(-49), t.box], future: [] });
}

/** ⌘Z con la transformación abierta: vuelve al paso anterior; sin pasos, deja la caja de partida. Devuelve false si no hay transformación. */
export function undoTransformStep(): boolean {
  const t = useTransform.getState(); if (!t.active || !t.box) return false;
  const prev = t.past[t.past.length - 1];
  if (prev) { useTransform.setState({ past: t.past.slice(0, -1), future: [t.box, ...t.future] }); setTransformBox(prev); }
  else if (t.startBox && (t.box.cx !== t.startBox.cx || t.box.cy !== t.startBox.cy || t.box.w !== t.startBox.w || t.box.h !== t.startBox.h || t.box.rot !== t.startBox.rot)) { useTransform.setState({ future: [t.box, ...t.future] }); setTransformBox(t.startBox); }
  return true;
}
export function redoTransformStep(): boolean {
  const t = useTransform.getState(); if (!t.active || !t.box) return false;
  const next = t.future[0];
  if (next) { useTransform.setState({ past: [...t.past, t.box], future: t.future.slice(1) }); setTransformBox(next); }
  return true;
}

export function cancelTransform() {
  const t = useTransform.getState(); if (!t.active) return;
  useTransform.setState({ active: false, layerId: null, box: null, start: null, startBox: null, past: [], future: [] });
  if (t.start) useApp.getState().preview(() => t.start!);
}

export function applyTransform() {
  const t = useTransform.getState(); if (!t.active || !t.box || !t.layerId || !t.start) return;
  const st = useApp.getState(); const box = t.box, sb = t.startBox!;
  const origAny = t.start.layers.find((x) => x.id === t.layerId);
  const orig = origAny?.kind === "raster" ? origAny : undefined;
  useTransform.setState({ active: false, layerId: null, box: null, start: null, startBox: null, past: [], future: [] });
  if (!orig && origAny?.kind !== "text") return;
  const same = Math.abs(box.cx - sb.cx) < 1e-6 && Math.abs(box.cy - sb.cy) < 1e-6 && Math.abs(box.w - sb.w) < 1e-6 && Math.abs(box.h - sb.h) < 1e-6 && Math.abs(box.rot - sb.rot) < 1e-6;
  if (same) { st.preview(() => t.start!); return; }
  if (origAny?.kind === "text") { st.preview(() => t.start!); st.commit("Transformación libre", (d) => updateLayer(d, origAny.id, textPatchOf(origAny, sb, box))); return; }
  if (!orig) return;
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
