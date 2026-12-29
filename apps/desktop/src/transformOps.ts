import { create } from "zustand";
import { addAsset, boxOfLayer, expandGroups, transformLayers, updateLayer, type Layer, type RasterLayer, type StudioDocument, type TextLayer } from "@estudio/document";
import { selectedLayerIds, useApp } from "./store";
import { commitFull } from "./raster";
import { createCanvas, getBitmap, textMetrics } from "./render";
import { MAX_SIDE, normRot, toDoc as boxToDoc, type TBox } from "./transformMath";

/** Transformación libre (Ctrl/⌘ T): se previsualiza con el tamaño y el giro de la capa y, al aplicar, se remuestrean los píxeles. */
interface TState {
  active: boolean; layerId: string | null;
  /** Con varias capas elegidas, todas las que entran en la misma caja (incluida `layerId`). */
  ids: string[] | null; box: TBox | null; start: StudioDocument | null; startBox: TBox | null;
  /** Mantener proporción de forma fija (casilla de la barra de opciones); Mayús la invierte mientras se arrastra. */
  keep: boolean;
  /** Pasos para ⌘Z / ⇧⌘Z mientras la transformación está abierta (cajas anteriores y posteriores). */
  past: TBox[]; future: TBox[];
  set(p: Partial<Pick<TState, "keep">>): void;
}
export const useTransform = create<TState>((set) => ({ active: false, layerId: null, ids: null, box: null, start: null, startBox: null, keep: false, past: [], future: [], set: (p) => set(p) }));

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

/** Caja de cualquier capa (formas y trazados también), para transformar varias a la vez. */
const anyBox = (l: Layer): TBox => {
  if (l.kind === "raster" || l.kind === "text") return boxOf(l);
  if (l.kind === "shape") return { cx: l.x + l.width / 2, cy: l.y + l.height / 2, w: Math.abs(l.width), h: Math.abs(l.height), rot: 0 };
  const b = boxOfLayer(l);
  return { cx: b.x + b.width / 2, cy: b.y + b.height / 2, w: b.width, h: b.height, rot: 0 };
};

/** Varias capas como una sola: escala, giro y posición respecto al centro de la caja común. */
export function transformMany(start: StudioDocument, ids: string[], from: TBox, to: TBox): StudioDocument {
  const sx = to.w / (from.w || 1), sy = to.h / (from.h || 1), turn = to.rot - from.rot;
  const r = (turn * Math.PI) / 180, c = Math.cos(r), n = Math.sin(r);
  const m: [number, number, number, number, number, number] = [c * sx, n * sx, -n * sy, c * sy, 0, 0];
  m[4] = to.cx - (m[0] * from.cx + m[2] * from.cy);
  m[5] = to.cy - (m[1] * from.cx + m[3] * from.cy);
  return ids.reduce((doc, id) => {
    const l = start.layers.find((x) => x.id === id);
    if (!l) return doc;
    if (l.kind === "path") return transformLayers(doc, [id], m);
    const b = anyBox(l);
    const next: TBox = { cx: m[0] * b.cx + m[2] * b.cy + m[4], cy: m[1] * b.cx + m[3] * b.cy + m[5], w: b.w * Math.abs(sx), h: b.h * Math.abs(sy), rot: normRot(b.rot + turn) };
    if (l.kind === "shape") return updateLayer(doc, id, { x: next.cx - (l.width * Math.abs(sx)) / 2, y: next.cy - (l.height * Math.abs(sy)) / 2, width: l.width * Math.abs(sx), height: l.height * Math.abs(sy) } as Partial<Layer>);
    return updateLayer(doc, id, patchForLayer(l, b, next));
  }, start);
}

function beginMany(): boolean {
  const st = useApp.getState(); const doc = st.doc; if (!doc) return false;
  const chosen = expandGroups(doc, selectedLayerIds(st));
  if (chosen.length < 2) return false;
  const layers = doc.layers.filter((l) => chosen.includes(l.id) && !l.locked && !(l.kind === "raster" && (l.adjustsBelow || !l.assetId)) && !(l.kind === "text" && l.pathId));
  if (layers.length < 2) return false;
  const corners = layers.flatMap((l) => { const b = anyBox(l); return [-1, 1].flatMap((i) => [-1, 1].map((j) => boxToDoc(b, (i * b.w) / 2, (j * b.h) / 2))); });
  const xs = corners.map((p) => p.x), ys = corners.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const box = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0), rot: 0 };
  const active = layers.some((l) => l.id === st.activeLayerId) ? st.activeLayerId! : layers[layers.length - 1].id;
  useApp.setState({ activeLayerId: active });
  useTransform.setState({ active: true, layerId: active, ids: layers.map((l) => l.id), box, start: doc, startBox: box, past: [], future: [] });
  return true;
}

export function beginTransform() {
  if (useTransform.getState().active) return;
  if (beginMany()) return;
  const l = target(); const st = useApp.getState(); if (!l || !st.doc) return;
  const box = boxOf(l);
  useTransform.setState({ active: true, layerId: l.id, ids: null, box, start: st.doc, startBox: box, past: [], future: [] });
}

/** Cambia la caja y la muestra en el lienzo (sin historial hasta aplicar). */
export function setTransformBox(box: TBox) {
  const t = useTransform.getState(); if (!t.active || !t.layerId) return;
  const b = { ...box, rot: normRot(box.rot) };
  useTransform.setState({ box: b });
  if (t.ids) { useApp.getState().preview(() => transformMany(t.start!, t.ids!, t.startBox!, b)); return; }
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
  useTransform.setState({ active: false, layerId: null, ids: null, box: null, start: null, startBox: null, past: [], future: [] });
  if (t.start) useApp.getState().preview(() => t.start!);
}

export function applyTransform() {
  const t = useTransform.getState(); if (!t.active || !t.box || !t.layerId || !t.start) return;
  const st = useApp.getState(); const box = t.box, sb = t.startBox!;
  if (t.ids) { applyMany(t.start, t.ids, sb, box); return; }
  const origAny = t.start.layers.find((x) => x.id === t.layerId);
  const orig = origAny?.kind === "raster" ? origAny : undefined;
  useTransform.setState({ active: false, layerId: null, ids: null, box: null, start: null, startBox: null, past: [], future: [] });
  if (!orig && origAny?.kind !== "text") return;
  const same = Math.abs(box.cx - sb.cx) < 1e-6 && Math.abs(box.cy - sb.cy) < 1e-6 && Math.abs(box.w - sb.w) < 1e-6 && Math.abs(box.h - sb.h) < 1e-6 && Math.abs(box.rot - sb.rot) < 1e-6;
  if (same) { st.preview(() => t.start!); return; }
  if (origAny?.kind === "text") { st.preview(() => t.start!); st.commit("Transformación libre", (d) => updateLayer(d, origAny.id, textPatchOf(origAny, sb, box))); return; }
  if (!orig) return;
  const done = resample(orig, box);
  st.preview(() => t.start!);
  if (done) st.commit("Transformación libre", done);
}

/** Aplica la caja a una capa de pintura remuestreando sus píxeles; null (con aviso) si no se puede. */
function resample(orig: RasterLayer, box: TBox): ((d: StudioDocument) => StudioDocument) | null {
  const w = Math.max(1, Math.round(box.w)), h = Math.max(1, Math.round(box.h));
  if (w > MAX_SIDE || h > MAX_SIDE) { useApp.getState().toast("El resultado sería demasiado grande.", "error"); return null; }
  const final = { ...box, w, h };
  // Objeto inteligente: el original no se toca; solo cambia su caja (se remuestrea al dibujar).
  if (orig.smart) return (d) => updateLayer(d, orig.id, patchOf(final));
  const src = getBitmap(orig.assetId); if (!src) return null;
  const out = createCanvas(w, h); const ctx = out.getContext("2d")!;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  // Reducciones grandes por pasos para no perder calidad.
  let cur: CanvasImageSource = src; let cw = src.width, ch = src.height;
  while (cw / 2 > w * 1.0 && cw > 2) { const k = createCanvas(Math.ceil(cw / 2), ch); k.getContext("2d")!.drawImage(cur, 0, 0, k.width, k.height); cur = k; cw = k.width; }
  while (ch / 2 > h * 1.0 && ch > 2) { const k = createCanvas(cw, Math.ceil(ch / 2)); k.getContext("2d")!.drawImage(cur, 0, 0, k.width, k.height); cur = k; ch = k.height; }
  ctx.drawImage(cur, 0, 0, w, h);
  const asset = commitFull(orig.assetId, out);
  return (d) => updateLayer(addAsset(d, asset), orig.id, { assetId: asset.id, ...patchOf(final) } as Partial<RasterLayer>);
}

function applyMany(start: StudioDocument, ids: string[], from: TBox, to: TBox) {
  const st = useApp.getState();
  useTransform.setState({ active: false, layerId: null, ids: null, box: null, start: null, startBox: null, past: [], future: [] });
  const moved = transformMany(start, ids, from, to);
  st.preview(() => start);
  if (Math.abs(to.cx - from.cx) < 1e-6 && Math.abs(to.cy - from.cy) < 1e-6 && Math.abs(to.w - from.w) < 1e-6 && Math.abs(to.h - from.h) < 1e-6 && Math.abs(to.rot - from.rot) < 1e-6) return;
  // Las capas de pintura que cambian de tamaño se remuestrean, igual que al transformar una sola.
  const steps: ((d: StudioDocument) => StudioDocument)[] = [];
  for (const id of ids) {
    const a = start.layers.find((l) => l.id === id), b = moved.layers.find((l) => l.id === id);
    if (a?.kind !== "raster" || b?.kind !== "raster") continue;
    if (Math.round(a.width) === Math.round(b.width) && Math.round(a.height) === Math.round(b.height)) continue;
    const step = resample(a, boxOf(b));
    if (!step) return;
    steps.push(step);
  }
  st.commit("Transformación libre", () => steps.reduce((d, f) => f(d), moved));
}
