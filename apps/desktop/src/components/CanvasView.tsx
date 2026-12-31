import { CanvasComments } from "../review/surfaces";
import { fitInset } from "../fitInset";
import { createSnapper, docTargets, movingBox, snapDrag, type Snapper } from "../snapping";
import { SnapOverlay } from "./SnapOverlay";
import { viewDelta, viewPoint } from "../viewRotate";
import { NumberInput } from "./NumberInput";
import { RotationChip } from "./RotationChip";
import { useViewCommands, zoomAroundCenter } from "../viewBus";
import { wheelDelta, zoomFactor } from "../wheel";
import { dragBox, fromCenter, snap45 } from "../dragMods";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  addAsset, addLayer, newShapeLayer, newTextLayer, normalizeRect, updateLayer, cropDocument, straightenLayers, type StudioDocument,
  type RasterLayer,
} from "@estudio/document";
import { useMods } from "../touch/modifiers";
import { useApp, selectedLayerIds, type Rect } from "../store";
import { duplicateLayers } from "../commands/layerCommands";
import { expandGroups, addGuide, cmykLabel, inkCmyk, moveGuide, removeGuide, rgbToCmyk, guideTargets, snapGuidePos } from "@estudio/document";
import { Rulers, GuideLines } from "./Rulers";
import { snapDoc } from "../guideStore";
import { MeasureOverlay } from "./MeasureOverlay";
import { useMeasure } from "../measureStore";
import { proofPixels } from "../colorMode";
import { iccPixelCmyk, iccReady, useIcc } from "../icc";
import { record } from "../perf";
import { commitVersion, paintState } from "../raster";
import { bucketFill, eyedrop, magicErase, paintGradient, keepAlpha } from "../photoTools";
import { blockSmart } from "../smartOps";
import { maskValueOf } from "../maskOps";
import { beginRetouch, retouchTo, setCloneSource, cloneSource, type RetouchSession } from "../retouchOps";
import { applyPatch, moveWithContent, patchTarget } from "../patchOps";
import { patternSheet } from "../patterns";
import { historyPast } from "../historyBrush";
import { addPoint, cancelPolyLasso, closePolyLasso, dropLastPoint, usePolyLasso } from "../polyLasso";
import { anchorMagLasso, cancelMagLasso, closeMagLasso, dropMagAnchor, hoverMagLasso, startMagLasso, useMagLasso } from "../magLasso";
import { useQuickMask } from "../quickMask";
import { QuickMask } from "./QuickMask";
import { applyShape, currentMask, lassoSelect, marqueeMask, maskInto, modeFromEvent, quickDab, setMask, wandSelect } from "../selectionOps";
import { mirrors, perspectiveDirs, pickDir, project, recognizeShape } from "../draw/assist";
import { useDraw, vanishingPoints } from "../draw/drawStore";
import { DrawGuides } from "../draw/DrawGuides";
import { applyTexture, stampTip, sweep, wetEdge, type Edge, type TipStamp } from "../draw/brushEngine";
import { canvasPainted } from "../draw/monitor";
import { trackStroke } from "../draw/latency";
import { createWetStroke, endCost, isLight, noteCost } from "../draw/wet";
import { joinBox, TILE, type WetStroke } from "../draw/wet/surface";
import { pressureCurve, pressureSize, smoothStep, stampAlpha } from "../brushPresets";
import { isPenBarrel, isPenEraser, penPressure, tiltAmount, tiltSize } from "../touch/penInput";
import { useTouch } from "../touch/touchStore";
import { useTouchNav } from "../touch/touchNav";
import { useTouchGestures } from "../touch/gestures";
import { photoGestures, vectorGestures } from "../touch/adapters";
import { appViewAdapter } from "../touch/adapters";
import { useDrawHands } from "../draw/useDrawHands";
import { FreeTransform } from "./FreeTransform";
import { TextEditor } from "./TextEditor";
import { MIN_BOX, beginTextAt, editText, editTextByDoubleClick, useTextEdit, hiddenWhileEditing, straightWhileEditing, useTextPreview, withTextPreview } from "../textOps";
import { applyTransform, beginTransform, cancelTransform, overSelection, pushTransformStep, setTransformBox, useTransform } from "../transformOps";
import { moveBox, type TBox } from "../transformMath";
import { maskIsEmpty, type Mask, type MaskMode } from "@estudio/document";
import { typing } from "../shortcuts/keys";
import { isRaster } from "../workspaces";
import {
  createCanvas, ensureAssets, getBitmap, layerBounds, onBitmapLoaded, pickLayer, renderDocument,
} from "../render";

type Box = { x0: number; y0: number; x1: number; y1: number };
type StrokePoint = { x: number; y: number; pressure: number; tilt: number };
type PaintDrag = Extract<Drag, { kind: "paint" }>;
type Drag =
  | { kind: "textbox"; x0: number; y0: number; moved: boolean }
  | { kind: "guide"; id: string; axis: "x" | "y"; raw: number }
  | { kind: "measure" }
  | { kind: "pan"; sx: number; sy: number; px: number; py: number }
  | { kind: "float"; sx: number; sy: number; box: TBox | null }
  | { kind: "move"; id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean; extra?: { id: string; ox: number; oy: number }[]; dropOnClick?: string[] }
  | { kind: "layerbox"; x0: number; y0: number; base: string[]; moved: boolean }
  | { kind: "marquee"; x0: number; y0: number; base: Mask | null; mode: MaskMode }
  | { kind: "quick"; rgba: Uint8ClampedArray; base: Mask | null; subtract: boolean; last: { x: number; y: number } }
  | { kind: "lasso"; pts: { x: number; y: number }[]; base: Mask | null; mode: MaskMode }
  | { kind: "crop"; x0: number; y0: number }
  | { kind: "gradient"; ox: number; oy: number; mask: boolean; layerId: string; base: HTMLCanvasElement | null; work: HTMLCanvasElement; parentAsset: string | null; p0: { x: number; y: number }; moved: boolean }
  | { kind: "shape"; id: string; x0: number; y0: number }
  | { kind: "patch"; x0: number; y0: number; dx: number; dy: number }
  | { kind: "retouch"; s: RetouchSession; layerId: string; parentAsset: string | null; label: string }
  | { kind: "paint"; ox: number; oy: number; mask: boolean; layerId: string; erase: boolean; lock: boolean; stroke: HTMLCanvasElement; base: HTMLCanvasElement | null; work: HTMLCanvasElement; parentAsset: string | null; dirty: Rect | null; last: { x: number; y: number }; sm: { x: number; y: number }; raw: { x: number; y: number }; pressure: number; tilt: number; mirrors: ((p: { x: number; y: number }) => { x: number; y: number })[]; path: { x: number; y: number; pressure: number }[]; assist: boolean; frozen?: boolean; seed: number; wet: WetStroke | null; raf?: number; still?: number; edges: (Edge & { size: number; run: number })[]; hold?: { x: number; y: number; timer: number }; persp: { start: { x: number; y: number }; dirs: { x: number; y: number }[]; dir?: { x: number; y: number } } | null };

const union = (a: Rect | null, b: Rect): Rect => {
  if (!a) return b;
  const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), x1 = Math.max(a.x + a.width, b.x + b.width), y1 = Math.max(a.y + a.height, b.y + b.height);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
};

/** Lienzo de trazo reutilizable entre trazos (evita reservar ~92 MB por trazo). Se limpia solo la zona usada. */
let strokePool: HTMLCanvasElement | null = null;
const takeStrokeCanvas = (w: number, h: number) => {
  if (strokePool && strokePool.width === w && strokePool.height === h) { const c = strokePool; strokePool = null; return c; }
  if (strokePool) { strokePool.width = 0; strokePool.height = 0; strokePool = null; }
  return createCanvas(w, h);
};
const giveStrokeCanvas = (c: HTMLCanvasElement, dirty: Rect | null) => {
  if (dirty) c.getContext("2d")!.clearRect(dirty.x, dirty.y, dirty.width, dirty.height);
  strokePool = c;
};


const RATIOS: Record<string, number | null> = { free: null, "1:1": 1, "3:2": 3 / 2, "2:3": 2 / 3, "4:3": 4 / 3, "3:4": 3 / 4, "5:4": 5 / 4, "4:5": 4 / 5, "16:9": 16 / 9, "9:16": 9 / 16 };

/** Imán de las guías en Foto: bordes y centro del lienzo, de las mesas y de cada capa visible. */
const targetsFor = (doc: StudioDocument) => guideTargets([
  { x: 0, y: 0, width: doc.width, height: doc.height },
  ...doc.artboards,
  ...doc.layers.filter((l) => l.visible).map((l) => layerBounds(l)),
]);

export function CanvasView() {
  const s = useApp();
  const { doc, workspace, wsUi } = s;
  const ui = wsUi[workspace];
  const tool = ui.tool, view = ui.view;
  const viewport = useRef<HTMLDivElement>(null);
  useTouchNav(viewport, appViewAdapter);
  useDrawHands(viewport, appViewAdapter);
  useTouchGestures(viewport, photoGestures);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const live = useRef(new Map<string, HTMLCanvasElement>());
  const liveMask = useRef(new Map<string, HTMLCanvasElement>());
  /** Parche: desplazamiento de la zona de origen mientras se arrastra. */
  const [patchAt, setPatchAt] = useState<{ dx: number; dy: number } | null>(null);
  const space = useRef(false);
  const [, force] = useState(0);
  // Enderezar al recortar: el giro se previsualiza con la rotación no destructiva y se confirma al aplicar el recorte.
  const [cropAngle, setCropAngleState] = useState(0);
  const floating = useTransform((t) => !!t.floating);
  const [layerBox, setLayerBox] = useState<Rect | null>(null);
  const cropStart = useRef<StudioDocument | null>(null);
  const cropNow = useApp((a) => a.cropRect);
  useEffect(() => {
    const start = cropStart.current;
    if (!cropNow && start) { cropStart.current = null; setCropAngleState(0); useApp.getState().preview(() => start); }
  }, [cropNow, tool]);
  const snapper = useRef<Snapper | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const raf = useRef(0);

  const pendingDirty = useRef<Rect | null>(null);
  const fullRedraw = useRef(true);
  const proof = useRef<HTMLCanvasElement>(null);
  /** Copia la vista por el simulador CMYK en una capa aparte (el lienzo real, el cuentagotas y la varita no se tocan). */
  const drawProof = (on: boolean) => {
    const p = proof.current, c = canvas.current;
    if (!on || !p || !c) return;
    if (p.width !== c.width) p.width = c.width;
    if (p.height !== c.height) p.height = c.height;
    const ctx = p.getContext("2d", { willReadFrequently: true })!;
    ctx.clearRect(0, 0, p.width, p.height); ctx.drawImage(c, 0, 0);
    const img = ctx.getImageData(0, 0, p.width, p.height);
    proofPixels(img.data);
    ctx.putImageData(img, 0, 0);
  };
  const draw = useCallback((dirty?: Rect) => {
    if (dirty) pendingDirty.current = union(pendingDirty.current, dirty); else fullRedraw.current = true;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const st = useApp.getState();
      if (!canvas.current || !st.doc) return;
      const c = canvas.current;
      let full = fullRedraw.current;
      if (c.width !== st.doc.width) { c.width = st.doc.width; full = true; }
      if (c.height !== st.doc.height) { c.height = st.doc.height; full = true; }
      const clip = !full && pendingDirty.current ? pendingDirty.current : undefined;
      fullRedraw.current = false; pendingDirty.current = null;
      renderDocument(c.getContext("2d")!, straightWhileEditing(withTextPreview(st.doc)), { live: live.current, liveMask: liveMask.current, transparent: false, clip, hideLayerId: hiddenWhileEditing(st.doc) });
      drawProof(st.proofCmyk || st.doc.colorMode === "cmyk");
      canvasPainted();
    });
  }, []);

  useEffect(() => { if (doc) void ensureAssets(doc).then(() => draw()); draw(); }, [doc, draw]);
  useEffect(() => onBitmapLoaded(() => draw()), [draw]);
  useEffect(() => useTextEdit.subscribe((t, p) => { if (t.id !== p.id) draw(); }), [draw]);
  useEffect(() => useTextPreview.subscribe(() => draw()), [draw]);
  const iccOn = useIcc((x) => x.ready);
  useEffect(() => { draw(); }, [s.proofCmyk, doc?.colorMode, iccOn, draw]);

  // Ajustar a la ventana
  const fit = useCallback(() => {
    const vp = viewport.current; const d = useApp.getState().doc;
    if (!vp || !d) return;
    const i = fitInset(vp);
    if (i.any) {
      const w = vp.clientWidth - i.l - i.r, h = vp.clientHeight - i.t - i.b;
      const z = Math.min((w - 16) / d.width, h / d.height, 1);
      return useApp.getState().setView({ rot: 0, zoom: z, panX: i.l + (w - d.width * z) / 2, panY: i.t + (h - d.height * z) / 2, fitted: true });
    }
    const zoom = Math.min((vp.clientWidth - 80) / d.width, (vp.clientHeight - 96) / d.height, 1);
    useApp.getState().setView({ rot: 0, zoom, panX: (vp.clientWidth - d.width * zoom) / 2, panY: (vp.clientHeight - 48 - d.height * zoom) / 2, fitted: true });
  }, []);
  useEffect(() => {
    if (!doc) return;
    const v = useApp.getState().wsUi[workspace].view;
    if (v.fitted) fit();
  }, [doc?.id, doc?.width, doc?.height, workspace, fit]);
  useEffect(() => {
    const ro = new ResizeObserver(() => { if (useApp.getState().wsUi[useApp.getState().workspace].view.fitted) fit(); });
    if (viewport.current) ro.observe(viewport.current);
    return () => ro.disconnect();
  }, [fit]);

  const toDoc = (e: { clientX: number; clientY: number }) => {
    const q = viewPoint(e, viewport.current!, view.rot);
    return { x: (q.x - view.panX) / view.zoom, y: (q.y - view.panY) / view.zoom };
  };

  useViewCommands((op) => { if (op === "fit") fit(); else if (viewport.current) zoomAroundCenter(viewport.current, op); });
  const zoomAt = (factor: number, cx: number, cy: number) => {
    const z = Math.min(32, Math.max(0.02, view.zoom * factor));
    const k = z / view.zoom;
    s.setView({ zoom: z, panX: cx - (cx - view.panX) * k, panY: cy - (cy - view.panY) * k, fitted: false });
  };

  useEffect(() => {
    const vp = viewport.current; if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const st = useApp.getState(); const v = st.wsUi[st.workspace].view;
      if (e.ctrlKey || e.metaKey) {
        const f = zoomFactor(e);
        const z = Math.min(32, Math.max(0.02, v.zoom * f)); const k = z / v.zoom;
        const { x: cx, y: cy } = viewPoint(e, vp, v.rot);
        st.setView({ zoom: z, panX: cx - (cx - v.panX) * k, panY: cy - (cy - v.panY) * k, fitted: false });
      } else { const [dx, dy] = wheelDelta(e); const q = viewDelta(dx, dy, v.rot); st.setView({ panX: v.panX - q.x, panY: v.panY - q.y, fitted: false }); }
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.code === "Space" && !isTyping(e)) { space.current = true; e.preventDefault(); } };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") space.current = false; };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, []);

  // Transformación libre: Ctrl/⌘ T empieza, Enter aplica, Esc cancela; cambiar de capa o de espacio la cancela.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const st = useApp.getState();
      if (!isRaster(st.workspace) || st.screen !== "editor" || isTyping(e)) return;
      const active = useTransform.getState().active;
      if (!active) return;
      if (e.key === "Enter") { e.preventDefault(); applyTransform(); } else if (e.key === "Escape") { e.preventDefault(); cancelTransform(); }
    };
    window.addEventListener("keydown", h);
    const un = useApp.subscribe((s, prev) => {
      const t = useTransform.getState();
      if (t.active && (s.activeLayerId !== t.layerId || s.workspace !== prev.workspace || !isRaster(s.workspace) || s.screen !== "editor" || s.doc?.id !== prev.doc?.id)) cancelTransform();
    });
    return () => { window.removeEventListener("keydown", h); un(); };
  }, []);

  // Lazo poligonal: Enter cierra, ⌫ quita el último punto, Esc cancela. Cambiar de herramienta, modo o proyecto lo descarta.
  const poly = usePolyLasso((x) => x.pts);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!usePolyLasso.getState().pts.length || isTyping(e)) return;
      if (e.key === "Enter") closePolyLasso(); else if (e.key === "Escape") cancelPolyLasso(); else if (e.key === "Backspace" || e.key === "Delete") dropLastPoint(); else return;
      e.preventDefault(); e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", h, true);
    const un = useApp.subscribe((s, prev) => {
      if (usePolyLasso.getState().pts.length && (s.workspace !== prev.workspace || s.wsUi[s.workspace].tool !== "polyLasso" || s.screen !== "editor" || s.doc?.id !== prev.doc?.id)) cancelPolyLasso();
    });
    return () => { window.removeEventListener("keydown", h, true); un(); cancelPolyLasso(); };
  }, []);

  // Lazo magnético: las mismas teclas que el poligonal.
  const magPath = useMagLasso((x) => x.path), magLive = useMagLasso((x) => x.live), magAnchors = useMagLasso((x) => x.anchors);
  const quickOn = useQuickMask((q) => !!q.cover);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!useMagLasso.getState().path.length || isTyping(e)) return;
      if (e.key === "Enter") closeMagLasso(); else if (e.key === "Escape") cancelMagLasso(); else if (e.key === "Backspace" || e.key === "Delete") dropMagAnchor(); else return;
      e.preventDefault(); e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", h, true);
    const un = useApp.subscribe((s, prev) => {
      if (useMagLasso.getState().path.length && (s.workspace !== prev.workspace || s.wsUi[s.workspace].tool !== "magLasso" || s.screen !== "editor" || s.doc?.id !== prev.doc?.id)) cancelMagLasso();
    });
    return () => { window.removeEventListener("keydown", h, true); un(); cancelMagLasso(); };
  }, []);

  // Enter / Esc para recorte
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const st = useApp.getState();
      if (st.wsUi[st.workspace].tool !== "crop" || isTyping(e)) return;
      if (e.key === "Enter") applyCrop(); else if (e.key === "Escape") st.setCropRect(null);
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);

  if (!doc) return null;

  const ensureRaster = (): RasterLayer | null => {
    const st = useApp.getState(); const d = st.doc!;
    let l = d.layers.find((x) => x.id === st.activeLayerId);
    if (l && l.kind !== "raster") { st.toast("Esta capa no es de pintura. Se creó una capa nueva.", "info"); l = undefined; }
    if (l && l.locked) { st.toast("La capa está bloqueada.", "error"); return null; }
    if (l?.kind === "raster" && l.rotation) { st.toast("La capa está girada: aplica el giro (Capa → Rasterizar capa) para pintar.", "info"); return null; }
    if (blockSmart(l)) return null;
    if (!l || l.kind !== "raster") { const id = st.addPaintLayer(); l = useApp.getState().doc!.layers.find((x) => x.id === id); }
    return (l as RasterLayer) ?? null;
  };

  /** Qué se pinta: los píxeles de la capa de pintura o, si se edita la máscara, la imagen de la máscara. */
  const paintTarget = (): { layerId: string; ox: number; oy: number; width: number; height: number; assetId: string | null; mask: boolean } | null => {
    const st = useApp.getState();
    const l = st.doc!.layers.find((x) => x.id === st.activeLayerId);
    if (l?.kind === "raster" && l.rotation) { st.toast("La capa está girada: aplica el giro (Capa → Rasterizar capa) para pintar.", "info"); return null; }
    if (blockSmart(l) && !(st.editTarget === "mask" && l?.mask)) return null;
    if (l?.kind === "raster" && l.adjustsBelow && !(st.editTarget === "mask" && l.mask)) { st.toast("Una capa de ajuste solo se pinta en su máscara.", "error"); return null; }
    if (st.editTarget === "mask" && l?.mask) {
      if (l.locked) { st.toast("La capa está bloqueada.", "error"); return null; }
      const m = l.mask;
      return { layerId: l.id, ox: l.x + m.x, oy: l.y + m.y, width: Math.max(1, Math.round(m.width)), height: Math.max(1, Math.round(m.height)), assetId: m.assetId, mask: true };
    }
    const r = ensureRaster(); if (!r) return null;
    return { layerId: r.id, ox: r.x, oy: r.y, width: r.width, height: r.height, assetId: r.assetId, mask: false };
  };

  const stamp = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, hard: number, color: string) => {
    const r = size / 2;
    if (hard >= 99) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); return; }
    const g = ctx.createRadialGradient(x, y, r * (hard / 100), x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  };

  /** Rehace en la copia de trabajo la zona `b` (coordenadas de la capa): base + trazo, con selección y opciones. */
  const compose = (d: PaintDrag, b: Box) => {
    const st = useApp.getState(); const o = st.options;
    const W = d.work.width, H = d.work.height;
    const x0 = Math.max(0, Math.floor(b.x0)), y0 = Math.max(0, Math.floor(b.y0));
    const x1 = Math.min(W, Math.ceil(b.x1)), y1 = Math.min(H, Math.ceil(b.y1));
    if (x1 <= x0 || y1 <= y0) return;
    const r = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    d.dirty = union(d.dirty, r);
    const w = d.work.getContext("2d")!;
    const layer = { x: d.ox, y: d.oy };
    w.save(); w.globalCompositeOperation = "source-over"; w.globalAlpha = 1;
    w.beginPath(); w.rect(r.x, r.y, r.width, r.height); w.clip();
    w.clearRect(r.x, r.y, r.width, r.height);
    if (d.base) w.drawImage(d.base, 0, 0, W, H);
    const sel = st.selection, sm = st.selMask;
    if (sel && !sm) { w.beginPath(); w.rect(sel.x - layer.x, sel.y - layer.y, sel.width, sel.height); w.clip(); }
    if (d.wet) {
      composeWet(d, w, r, sm);
      w.restore();
      live.current.set(d.layerId, d.work);
      draw({ x: layer.x + r.x, y: layer.y + r.y, width: r.width, height: r.height });
      return;
    }
    w.globalAlpha = o.brushOpacity / 100;
    if (d.erase) w.globalCompositeOperation = "destination-out";
    else if (d.lock) w.globalCompositeOperation = "source-atop";
    const texture = d.erase || d.mask ? "none" : o.brushTexture;
    if (sm || texture !== "none") {
      // Textura y selección con forma: el trazo de esta zona se recorta con la máscara antes de componerse.
      const edge = texture === "wash" ? Math.max(2, Math.round(o.brushSize * 0.07)) : 0;
      const tmp = createCanvas(r.width + edge * 2, r.height + edge * 2); const tctx = tmp.getContext("2d", { willReadFrequently: texture !== "none" })!;
      tctx.drawImage(d.stroke, edge - r.x, edge - r.y);
      if (edge) wetEdge(tctx, edge);
      applyTexture(tctx, texture, r.x - edge, r.y - edge);
      if (edge) { const cut = createCanvas(r.width, r.height); cut.getContext("2d")!.drawImage(tmp, -edge, -edge); tmp.width = r.width; tmp.height = r.height; tctx.drawImage(cut, 0, 0); cut.width = 0; }
      if (sm) maskInto(tctx, sm, layer.x + r.x, layer.y + r.y);
      w.drawImage(tmp, r.x, r.y); tmp.width = 0;
    } else w.drawImage(d.stroke, 0, 0);
    w.restore();
    (d.mask ? liveMask : live).current.set(d.layerId, d.work);
    draw({ x: layer.x + r.x, y: layer.y + r.y, width: r.width, height: r.height });
  };

  /** Pintura húmeda: el motor entrega los píxeles finales de la zona (no un trazo encima), y aquí se respetan selección y alfa bloqueado. */
  const composeWet = (d: PaintDrag, w: CanvasRenderingContext2D, r: Rect, sm: Mask | null) => {
    const tmp = createCanvas(r.width, r.height), tctx = tmp.getContext("2d")!;
    const img = tctx.createImageData(r.width, r.height);
    d.wet!.read(r.x, r.y, r.width, r.height, img.data);
    tctx.putImageData(img, 0, 0);
    if (sm) {
      maskInto(tctx, sm, d.ox + r.x, d.oy + r.y);
      if (!d.lock) {
        // Fuera de la selección queda la capa; dentro, lo pintado (mezcla exacta por la máscara).
        const hole = createCanvas(r.width, r.height), h = hole.getContext("2d")!;
        h.fillRect(0, 0, r.width, r.height);
        maskInto(h, sm, d.ox + r.x, d.oy + r.y);
        w.globalCompositeOperation = "destination-out"; w.drawImage(hole, r.x, r.y);
        w.globalCompositeOperation = "lighter";
        hole.width = 0;
      }
    } else if (!d.lock) w.clearRect(r.x, r.y, r.width, r.height);
    if (d.lock) w.globalCompositeOperation = "source-atop";
    w.drawImage(tmp, r.x, r.y);
    tmp.width = 0;
  };

  /** La acuarela sigue extendiéndose un momento aunque el lápiz esté quieto. */
  const keepFlowing = (d: PaintDrag) => {
    d.raf = requestAnimationFrame(() => {
      if (drag.current !== d || !d.wet) return;
      d.still = (d.still ?? 0) + 1;
      if (d.still > 2 && d.still < 28) { const b = d.wet.flow(); if (b) compose(d, b); }
      keepFlowing(d);
    });
  };

  /** Puntos del trazo (en la capa): posición, presión e inclinación. Con simetría se sellan también sus reflejos. */
  const paintTo = (d: PaintDrag, points: StrokePoint[], final = false) => {
    const t0 = performance.now();
    const st = useApp.getState(); const o = st.options;
    const sctx = d.stroke.getContext("2d")!;
    const hard = d.erase ? 80 : o.brushHardness;
    // Varios puntos por evento (los que agrupa el sistema): se sellan todos y se compone una sola vez.
    const boxes: (Box | null)[] = d.mirrors.map(() => null);
    for (const pt of points) {
      const first: boolean = d.last.x === pt.x && d.last.y === pt.y && !d.dirty && !boxes[0];
      // El estabilizador se reparte entre los puntos para que su efecto no dependa de cuántos lleguen.
      const target: { x: number; y: number } = d.erase || final || first ? { x: pt.x, y: pt.y } : smoothStep(d.sm, pt, o.brushSmoothing, points.length);
      d.raw = { x: pt.x, y: pt.y }; d.sm = target; d.pressure = pt.pressure; d.tilt = pt.tilt;
      const lx: number = target.x, ly: number = target.y;
      const size = d.erase ? o.eraserSize : (() => { const b = pressureSize(o.brushSize, pressureCurve(d.pressure, o.brushCurve), o.brushPressure); return useTouch.getState().tiltShading ? tiltSize(b, d.tilt) : b; })();
      const dx = lx - d.last.x, dy = ly - d.last.y; const dist = Math.hypot(dx, dy);
      const step = Math.max(1, size * (d.erase ? 12 : o.brushSpacing) / 100);
      // La punta redonda lisa usa el sellado de siempre; el resto, imágenes de punta.
      const tip: TipStamp | null = d.erase || d.mask || (o.brushTip === "round" && !o.brushScatter) ? null : { tip: o.brushTip, size, hard, color: st.fg, angle: o.brushAngle, scatter: o.brushScatter }; const n = Math.max(1, Math.ceil(dist / step));
      sctx.globalAlpha = !d.erase && o.brushPressureOpacity ? stampAlpha(pressureCurve(d.pressure, o.brushCurve), o.brushSpacing) : 1;
      // Cinta y cerdas se barren de canto a canto siguiendo la dirección del trazo.
      const swept = tip && (tip.tip === "square" || tip.tip === "bristle") && !tip.scatter ? tip.tip as "square" | "bristle" : null;
      if (swept && !d.wet && dist < 1) continue;
      const wetPress = d.wet ? (o.brushPressureOpacity ? pressureCurve(d.pressure, o.brushCurve) : 0.75) : 0;
      const pad = Math.ceil(size * (tip ? 0.75 + (o.brushScatter / 100) * 1.5 : 0.5)) + 2;
      const from = d.last;
      d.mirrors.forEach((m, k) => {
        const a = m(from), z = m(target);
        if (d.wet) {
          const changed = d.wet.segment(k, a, z, size, wetPress);
          const bx = boxes[k];
          if (changed) boxes[k] = bx ? joinBox(bx, changed) : changed;
          return;
        }
        if (swept) {
          const len = Math.hypot(z.x - a.x, z.y - a.y) || 1, nx = -(z.y - a.y) / len, ny = (z.x - a.x) / len;
          const prev = d.edges[k] ?? { x: a.x, y: a.y, nx, ny, size, run: 0 };
          const next = { x: z.x, y: z.y, nx, ny, size, run: prev.run + Math.hypot(z.x - prev.x, z.y - prev.y) };
          const alpha = o.brushPressureOpacity ? pressureCurve(d.pressure, o.brushCurve) : 1;
          sweep(sctx, swept, prev, next, prev.size, size, st.fg, alpha, next.run);
          d.edges[k] = next;
        } else for (let i = 1; i <= n; i++) {
          const x = a.x + ((z.x - a.x) * i) / n, y = a.y + ((z.y - a.y) * i) / n;
          if (tip) stampTip(sctx, x, y, tip, d.seed++); else stamp(sctx, x, y, size, hard, d.erase || d.mask ? "#000" : st.fg);
        }
        const seg: Box = { x0: Math.min(a.x, z.x) - pad, y0: Math.min(a.y, z.y) - pad, x1: Math.max(a.x, z.x) + pad, y1: Math.max(a.y, z.y) + pad };
        const bx = boxes[k];
        boxes[k] = bx ? { x0: Math.min(bx.x0, seg.x0), y0: Math.min(bx.y0, seg.y0), x1: Math.max(bx.x1, seg.x1), y1: Math.max(bx.y1, seg.y1) } : seg;
      });
      d.last = { x: lx, y: ly };
      d.path.push({ x: lx, y: ly, pressure: pt.pressure });
    }
    sctx.globalAlpha = 1;
    for (const b of boxes) if (b) compose(d, b);
    if (d.wet) { d.still = 0; noteCost(performance.now() - t0); }
    record("stroke:move", performance.now() - t0);
  };

  /** Mantener el lápiz quieto al final del trazo endereza la línea o la forma dibujada. */
  const armHold = (d: PaintDrag, at: { x: number; y: number }) => {
    if (!d.assist) return;
    if (d.hold && Math.hypot(at.x - d.hold.x, at.y - d.hold.y) < 5 / view.zoom) return;
    clearTimeout(d.hold?.timer);
    d.hold = { x: at.x, y: at.y, timer: window.setTimeout(() => {
      if (drag.current !== d) return;
      const shape = recognizeShape(d.path);
      if (!shape) return;
      const pressure = d.path.map((p) => p.pressure).sort((a, b) => a - b)[Math.floor(d.path.length / 2)];
      d.stroke.getContext("2d")!.clearRect(0, 0, d.stroke.width, d.stroke.height);
      d.wet?.reset();
      if (d.dirty) compose(d, { x0: d.dirty.x, y0: d.dirty.y, x1: d.dirty.x + d.dirty.width, y1: d.dirty.y + d.dirty.height });
      d.frozen = true;
      d.edges = [];
      d.last = d.sm = shape.points[0]; d.path = [];
      paintTo(d, shape.points.map((p) => ({ x: p.x, y: p.y, pressure, tilt: 0 })), true);
      navigator.vibrate?.(15);
    }, 600) };
  };

  /** Con guías de perspectiva, el trazo se pega a la dirección que marque su arranque. */
  const snapPerspective = (d: PaintDrag, pts: StrokePoint[]): StrokePoint[] => {
    const g = d.persp; if (!g) return pts;
    return pts.flatMap((p) => {
      if (!g.dir) { if (Math.hypot(p.x - g.start.x, p.y - g.start.y) < 8 / view.zoom) return []; g.dir = pickDir(g.dirs, g.start, p); }
      return [{ ...p, ...project(g.start, g.dir, p) }];
    });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 1 || isPenBarrel(e) || (e.button === 0 && (space.current || tool === "hand"))) {
      drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, px: view.panX, py: view.panY };
      (e.target as Element).setPointerCapture(e.pointerId); return;
    }
    if (e.button !== 0 && !isPenEraser(e)) return;
    const p = toDoc(e); const st = useApp.getState(); const o = st.options;
    const tgt = e.target as HTMLElement | SVGElement;
    const rulerAxis = (tgt as HTMLElement).dataset?.ruler as "x" | "y" | undefined;
    const guideId = (tgt as SVGElement).dataset?.guide;
    if ((rulerAxis || guideId) && st.doc) {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      if (rulerAxis) {
        const raw = rulerAxis === "x" ? p.x : p.y; const r = addGuide(st.doc, rulerAxis, snapGuidePos(raw, targetsFor(st.doc)[rulerAxis], 6 / view.zoom));
        if (!r.id) { st.toast("Máximo de guías alcanzado.", "error"); return; }
        st.preview(() => r.doc); drag.current = { kind: "guide", id: r.id, axis: rulerAxis, raw };
      } else {
        const g = st.doc.guides?.find((x) => x.id === guideId); if (!g) return;
        drag.current = { kind: "guide", id: g.id, axis: g.axis, raw: g.pos };
      }
      return;
    }
    (e.currentTarget as Element).setPointerCapture(e.pointerId);

    // Con lo seleccionado flotando, el lienzo no hace nada más hasta aplicar o cancelar (mover y girar van en el cuadro).
    if (useTransform.getState().floating && tool !== "zoom") {
      if (tool !== "move") st.toast("Aplica o cancela la transformación para seguir.", "info");
      return;
    }

    if (tool === "zoom") {
      const q = viewPoint(e, viewport.current!, view.rot);
      zoomAt(e.altKey ? 1 / 1.5 : 1.5, q.x, q.y); return;
    }
    if (tool === "move") {
      // Varias capas como en Photoshop: Mayús + clic (o ⌘/Ctrl + Mayús + clic) suma o quita; ⌘/Ctrl + clic elige la de debajo del puntero.
      const mod = e.metaKey || e.ctrlKey;
      const additive = e.shiftKey || (mod && useMods.getState().active.some((m) => m.id === "multi"));
      // Arrastrar dentro de la selección mueve solo lo seleccionado.
      if (!mod && !additive && !e.altKey && !useTransform.getState().active && overSelection(p.x, p.y)) { drag.current = { kind: "float", sx: p.x, sy: p.y, box: null }; return; }
      let id = st.activeLayerId;
      let dropOnClick: string[] | null = null;
      if (o.autoSelect || mod || additive || !id) {
        const hit = pickLayer(st.doc!, p.x, p.y);
        if (hit) {
          id = hit;
          const group = expandGroups(st.doc!, [hit]);
          const cur = selectedLayerIds(st);
          if (additive) {
            // Si ya estaba elegida se quita al soltar; arrastrando, en cambio, mueve todo en línea recta.
            if (cur.includes(hit)) { dropOnClick = group; useApp.setState({ activeLayerId: hit }); }
            else st.setLayerSel([...cur.filter((x) => !group.includes(x)), ...group.filter((x) => x !== hit), hit]);
          } else if (!cur.includes(hit)) st.setActive(hit);
          else useApp.setState({ activeLayerId: hit, layerSel: [...cur] });
        } else if (o.autoSelect || mod || additive) {
          // Arrastrar desde un hueco dibuja un recuadro que elige las capas que toca.
          drag.current = { kind: "layerbox", x0: p.x, y0: p.y, base: additive ? selectedLayerIds(st) : [], moved: false };
          return;
        }
      }
      let l = st.doc!.layers.find((x) => x.id === id);
      if (!l) return;
      if (l.locked) { st.toast("La capa está bloqueada.", "error"); return; }
      // Alt/Opción + arrastrar: se duplica lo elegido y se mueven las copias (como en Photoshop).
      if (e.altKey) {
        const cur = selectedLayerIds(useApp.getState());
        const from = cur.includes(l.id) ? cur : [l.id];
        const at = useApp.getState().doc!.layers.filter((x) => from.includes(x.id)).findIndex((x) => x.id === l!.id);
        const made = duplicateLayers(from);
        const copy = useApp.getState().doc!.layers.find((x) => x.id === made[at]);
        if (copy) { l = copy; useApp.setState({ activeLayerId: copy.id }); }
      }
      // Varias capas elegidas, o capas de un grupo: se mueven juntas.
      const st2 = useApp.getState(); const dd = st2.doc!;
      const chosen = selectedLayerIds(st2).includes(l.id) ? selectedLayerIds(st2) : [l.id];
      const gids = new Set(chosen.map((cid) => dd.layers.find((x) => x.id === cid)?.groupId).filter(Boolean));
      const extra = dd.layers.filter((x) => x.id !== l.id && !x.locked && (chosen.includes(x.id) || (!!x.groupId && gids.has(x.groupId)))).map((x) => ({ id: x.id, ox: x.x, oy: x.y }));
      drag.current = { kind: "move", id: l.id, sx: p.x, sy: p.y, ox: l.x, oy: l.y, moved: false, ...(extra.length ? { extra } : {}), ...(dropOnClick ? { dropOnClick } : {}) };
      const movers = new Set([l.id, ...extra.map((x) => x.id)]);
      const box = movingBox(dd, movers);
      snapper.current = box ? createSnapper(box, docTargets(dd, movers, { grid: st.gridSize })) : null;
    } else if (tool === "patch") {
      if (patchTarget()) drag.current = { kind: "patch", x0: p.x, y0: p.y, dx: 0, dy: 0 };
    } else if (tool === "marquee") {
      const mode = modeFromEvent(e);
      drag.current = { kind: "marquee", x0: p.x, y0: p.y, base: mode === "replace" ? null : currentMask(), mode };
      if (mode === "replace") st.setSelection(null);
    } else if (tool === "lasso") {
      const mode = modeFromEvent(e);
      drag.current = { kind: "lasso", pts: [{ x: p.x, y: p.y }], base: mode === "replace" ? null : currentMask(), mode };
      if (mode === "replace") st.setSelection(null);
    } else if (tool === "polyLasso") {
      drag.current = null;
      const first = usePolyLasso.getState().pts[0];
      if (first && usePolyLasso.getState().pts.length > 2 && Math.hypot(p.x - first.x, p.y - first.y) * view.zoom < (e.pointerType === "mouse" ? 8 : 18)) closePolyLasso();
      else addPoint({ x: p.x, y: p.y }, modeFromEvent(e));
    } else if (tool === "magLasso") {
      drag.current = null;
      const { path } = useMagLasso.getState(); const first = path[0];
      if (!first) { if (canvas.current) startMagLasso(canvas.current, { x: p.x, y: p.y }, modeFromEvent(e)); }
      else if (path.length > 2 && Math.hypot(p.x - first.x, p.y - first.y) * view.zoom < (e.pointerType === "mouse" ? 8 : 18)) closeMagLasso();
      else anchorMagLasso({ x: p.x, y: p.y });
    } else if (tool === "quickSelect") {
      const c = canvas.current; if (!c) return;
      const rgba = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      const mode = modeFromEvent(e), subtract = mode === "subtract";
      // Como en Photoshop, cada pincelada nueva suma a lo ya elegido (Alt resta).
      const base = quickDab(rgba, c.width, c.height, p.x, p.y, currentMask(), subtract);
      drag.current = { kind: "quick", rgba, base, subtract, last: { x: p.x, y: p.y } };
    } else if (tool === "wand") {
      if (canvas.current) wandSelect(canvas.current, p.x, p.y, modeFromEvent(e));
    } else if (tool === "crop") { drag.current = { kind: "crop", x0: p.x, y0: p.y }; st.setCropRect({ x: p.x, y: p.y, width: 0, height: 0 }); }
    else if (tool === "brush" || tool === "eraser") {
      const layer = paintTarget(); if (!layer) return;
      const tDown = performance.now();
      const base = getBitmap(layer.assetId) ?? null; // versión anterior: inmutable, no se copia
      const work = createCanvas(layer.width, layer.height);
      if (base) work.getContext("2d")!.drawImage(base, 0, 0, layer.width, layer.height);
      paintState.active = true;
      // En la máscara: pincel oscuro oculta, claro muestra; el borrador siempre oculta.
      const erase = tool === "eraser" || isPenEraser(e) || (layer.mask && maskValueOf(st.fg) < 128);
      const lock = !layer.mask && !!st.doc!.layers.find((l) => l.id === layer.layerId)?.alphaLock;
      if (lock && erase) { paintState.active = false; st.toast("Los píxeles transparentes están bloqueados: desbloquéalos para borrar.", "info"); return; }
      const dr = useDraw.getState(); // Simetría y guías valen también con el pincel de Foto, fuera del modo de dibujo.
      const shape = dr.active ? dr.shapeAssist : dr.shapePhoto;
      const center = { x: st.doc!.width / 2 - layer.ox, y: st.doc!.height / 2 - layer.oy };
      const start = { x: p.x - layer.ox, y: p.y - layer.oy };
      const persp = dr.perspective !== "off" ? { start, dirs: perspectiveDirs(dr.perspective, vanishingPoints(dr, st.doc!.width, st.doc!.height).map((v) => ({ x: v.x - layer.ox, y: v.y - layer.oy })), start) } : null;
      // Los pinceles húmedos solo pintan color sobre la capa: el borrador y las máscaras usan el trazo de siempre.
      const wetKind = !erase && !layer.mask ? st.options.brushWet : "none";
      let wet: WetStroke | null = null;
      if (wetKind !== "none") {
        const scratch = createCanvas(TILE, TILE), sctx = scratch.getContext("2d", { willReadFrequently: true })!;
        const read = (x: number, y: number, w: number, h: number) => {
          sctx.clearRect(0, 0, TILE, TILE);
          if (base) sctx.drawImage(base, -x, -y, layer.width, layer.height);
          return sctx.getImageData(0, 0, w, h).data;
        };
        wet = createWetStroke(wetKind, { width: layer.width, height: layer.height, read, color: st.fg, opacity: st.options.brushOpacity, mix: st.options.brushMix, layer: layer.layerId });
      }
      const d: Extract<Drag, { kind: "paint" }> = { kind: "paint", wet, layerId: layer.layerId, ox: layer.ox, oy: layer.oy, mask: layer.mask, erase: !!erase, lock,
        stroke: takeStrokeCanvas(layer.width, layer.height), base, work, parentAsset: layer.assetId, dirty: null, last: { x: p.x - layer.ox, y: p.y - layer.oy }, sm: { x: p.x - layer.ox, y: p.y - layer.oy }, raw: { x: p.x - layer.ox, y: p.y - layer.oy }, pressure: penPressure(e), tilt: tiltAmount(e),
        mirrors: mirrors(dr.symmetry, center, dr.spokes), path: [], seed: 1, edges: [], assist: shape && !erase && !persp, persp };
      drag.current = d; paintTo(d, [{ x: p.x - layer.ox, y: p.y - layer.oy, pressure: d.pressure, tilt: d.tilt }]);
      if (wetKind === "water") keepFlowing(d);
      record("stroke:down", performance.now() - tDown);
    } else if (tool === "magicEraser") {
      if (st.editTarget === "mask") { st.toast("En la máscara usa el pincel.", "info"); return; }
      const layer = ensureRaster(); if (layer) magicErase(layer, p.x, p.y);
    } else if (tool === "clone" || tool === "smudge" || tool === "dodge" || tool === "heal" || tool === "spot" || tool === "redeye" || tool === "bgEraser" || tool === "blurBrush" || tool === "sharpenBrush" || tool === "sponge" || tool === "historyBrush" || tool === "patternStamp") {
      if (st.editTarget === "mask") { st.toast("Los retoques actúan sobre la imagen, no sobre la máscara.", "info"); return; }
      if ((tool === "clone" || tool === "heal") && e.altKey) { setCloneSource(p.x, p.y); force((n) => n + 1); st.toast("Origen del sello fijado.", "info"); return; }
      const layer = ensureRaster(); if (!layer) return;
      const base = getBitmap(layer.assetId) ?? null;
      const past = tool === "historyBrush" ? historyPast(layer) : tool === "patternStamp" ? patternSheet(layer) : undefined;
      if (past === null) return;
      const rs = beginRetouch(tool === "patternStamp" ? "pattern" : tool === "historyBrush" ? "history" : tool === "bgEraser" ? "bgerase" : tool === "blurBrush" ? "blur" : tool === "sharpenBrush" ? "sharpen" : tool, base, layer.width, layer.height, layer.x, layer.y, { x: p.x - layer.x, y: p.y - layer.y }, past);
      if (!rs) return;
      paintState.active = true;
      const d: Extract<Drag, { kind: "retouch" }> = { kind: "retouch", s: rs, layerId: layer.id, parentAsset: layer.assetId, label: tool === "bgEraser" ? "Borrador de fondo" : tool === "clone" ? "Sello de clonar" : tool === "heal" ? "Pincel corrector" : tool === "spot" ? "Curación puntual" : tool === "redeye" ? "Ojos rojos" : tool === "smudge" ? "Dedo" : tool === "blurBrush" ? "Desenfocar" : tool === "sharpenBrush" ? "Enfocar" : tool === "sponge" ? "Esponja" : tool === "historyBrush" ? "Pincel de historial" : tool === "patternStamp" ? "Sello de patrón" : st.options.dodgeMode === "burn" ? "Quemar" : "Esquivar" };
      drag.current = d;
      const rect = retouchTo(rs, rs.p0, true);
      live.current.set(layer.id, rs.work);
      if (rect) draw({ x: layer.x + rect.x, y: layer.y + rect.y, width: rect.width, height: rect.height });
    } else if (tool === "ruler") {
      useMeasure.getState().set({ a: { x: p.x, y: p.y }, b: { x: p.x, y: p.y } }); drag.current = { kind: "measure" };
    } else if (tool === "eyedropper") {
      if (canvas.current) eyedrop(canvas.current, p.x, p.y, e.altKey);
    } else if (tool === "bucket") {
      if (st.editTarget === "mask") { st.toast("En la máscara usa el pincel o el degradado.", "info"); return; }
      const layer = ensureRaster(); if (layer) bucketFill(layer, p.x, p.y);
    } else if (tool === "gradient") {
      const layer = paintTarget(); if (!layer) return;
      const base = getBitmap(layer.assetId) ?? null;
      const work = createCanvas(layer.width, layer.height);
      paintState.active = true;
      drag.current = { kind: "gradient", layerId: layer.layerId, ox: layer.ox, oy: layer.oy, mask: layer.mask, base, work, parentAsset: layer.assetId, p0: { x: p.x - layer.ox, y: p.y - layer.oy }, moved: false };
    } else if (tool === "text") {
      // Clic sobre un texto existente: se edita. Clic en vacío: texto libre; arrastrar: texto en cuadro.
      const hit = pickLayer(st.doc!, p.x, p.y);
      const hl = hit ? st.doc!.layers.find((l) => l.id === hit) : null;
      if (hl?.kind === "text") { e.preventDefault(); editText(hl.id); return; }
      if (useTextEdit.getState().fromDouble) return; // el clic fuera solo cierra lo abierto con doble clic
      drag.current = { kind: "textbox", x0: p.x, y0: p.y, moved: false };
    } else if (tool === "shape") {
      const l = newShapeLayer({ x: Math.round(p.x), y: Math.round(p.y), shape: o.shapeType, width: 1, height: 1,
        fill: o.shapeType === "line" ? null : o.shapeFill, stroke: o.shapeType === "line" ? o.shapeFill : o.shapeStrokeWidth > 0 ? o.shapeStroke : null,
        strokeWidth: o.shapeType === "line" ? Math.max(2, o.shapeStrokeWidth || 6) : o.shapeStrokeWidth, radius: o.shapeRadius });
      st.preview((d) => addLayer(d, l, st.activeLayerId));
      useApp.setState({ activeLayerId: l.id });
      drag.current = { kind: "shape", id: l.id, x0: l.x, y0: l.y };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const p = toDoc(e); setCursor({ x: Math.round(p.x), y: Math.round(p.y) });
    if (tool === "magLasso" && !drag.current) hoverMagLasso(p, view.zoom);
    const d = drag.current; if (!d) return;
    const st = useApp.getState();
    if (d.kind === "patch") { d.dx = p.x - d.x0; d.dy = p.y - d.y0; setPatchAt({ dx: d.dx, dy: d.dy }); return; }
    if (d.kind === "measure") { const m = useMeasure.getState(); if (m.a) { let b = { x: p.x, y: p.y }; if (e.shiftKey) { const [sx, sy] = snap45(b.x - m.a.x, b.y - m.a.y); b = { x: m.a.x + sx, y: m.a.y + sy }; } m.set({ a: m.a, b }); } return; }
    if (d.kind === "guide") {
      d.raw = d.axis === "x" ? p.x : p.y;
      const doc0 = st.doc!, ext = d.axis === "x" ? doc0.width : doc0.height;
      const at = snapGuidePos(d.raw, targetsFor(doc0)[d.axis], 6 / view.zoom);
      st.preview((x) => moveGuide(x, d.id, at < 0 ? 0 : Math.min(at, ext))); force((n) => n + 1);
    } else if (d.kind === "pan") { const q = viewDelta(e.clientX - d.sx, e.clientY - d.sy, view.rot); st.setView({ panX: d.px + q.x, panY: d.py + q.y, fitted: false }); }
    else if (d.kind === "textbox") {
      if (!d.moved && Math.hypot(p.x - d.x0, p.y - d.y0) * view.zoom < 5) return;
      d.moved = true; useTextEdit.setState({ draft: { x0: d.x0, y0: d.y0, x1: p.x, y1: p.y } });
    } else if (d.kind === "layerbox") {
      if (!d.moved && Math.hypot(p.x - d.x0, p.y - d.y0) * view.zoom < 4) return;
      d.moved = true;
      const r = normalizeRect(d.x0, d.y0, p.x, p.y);
      setLayerBox(r);
      const touched = st.doc!.layers.filter((l) => l.visible && !l.locked && (() => { const b = layerBounds(l); return b.x < r.x + r.width && b.x + b.width > r.x && b.y < r.y + r.height && b.y + b.height > r.y; })()).map((l) => l.id);
      const ids = [...new Set([...d.base, ...expandGroups(st.doc!, touched)])];
      if (ids.length) st.setLayerSel(ids); else st.setActive(null);
    } else if (d.kind === "float") {
      let dx = p.x - d.sx, dy = p.y - d.sy;
      if (!d.box) {
        if (Math.hypot(dx, dy) * view.zoom < 4) return;
        beginTransform();
        d.box = useTransform.getState().floating ? useTransform.getState().box : null;
        if (!d.box) { drag.current = null; return; }
        pushTransformStep();
      }
      if (e.shiftKey) [dx, dy] = snap45(dx, dy);
      setTransformBox(moveBox(d.box, Math.round(dx), Math.round(dy)));
    } else if (d.kind === "move") {
      // Un clic que tiembla no mueve nada: así Mayús + clic sobre una capa elegida la quita.
      if (d.dropOnClick && !d.moved && Math.hypot(p.x - d.sx, p.y - d.sy) * view.zoom < 4) return;
      viewport.current!.dataset.lift = "";
      let mdx = p.x - d.sx, mdy = p.y - d.sy;
      if (e.shiftKey) [mdx, mdy] = snap45(mdx, mdy);
      let nx = Math.round(d.ox + mdx), ny = Math.round(d.oy + mdy);
      if (snapper.current) {
        // Con Mayús solo se pega el eje que queda libre.
        const r = snapDrag(snapper.current, nx - d.ox, ny - d.oy, view.zoom, e, e.shiftKey ? { x: nx !== d.ox, y: ny !== d.oy } : undefined);
        nx = d.ox + r.dx; ny = d.oy + r.dy; force((n) => n + 1);
      }
      if (nx !== d.ox || ny !== d.oy) d.moved = true;
      st.preview((doc0) => (d.extra ?? []).reduce((acc, ex) => updateLayer(acc, ex.id, { x: ex.ox + (nx - d.ox), y: ex.oy + (ny - d.oy) }), updateLayer(doc0, d.id, { x: nx, y: ny })));
    } else if (d.kind === "marquee") {
      // Sin modificador al empezar: Mayús durante el arrastre = cuadrado/círculo; Alt/Opción o Ctrl/⌘ = desde el centro.
      // (Con Mayús/Alt al empezar significan sumar/restar a la selección y no se reinterpretan.)
      const free = d.mode === "replace";
      const bx = dragBox({ x: d.x0, y: d.y0 }, p, free && e.shiftKey, free && fromCenter(e));
      const r = normalizeRect(bx.x0, bx.y0, bx.x1, bx.y1);
      const shape = st.options.marqueeShape;
      if (d.mode === "replace" && shape === "rect") {
        const cr = clampRect(r, st.doc!.width, st.doc!.height);
        st.setSelection(cr.width > 1 && cr.height > 1 ? cr : null);
      } else if (r.width > 1 && r.height > 1) applyShape(d.base, marqueeMask(shape, r, st.doc!.width, st.doc!.height), d.mode);
    } else if (d.kind === "quick") {
      if (Math.hypot(p.x - d.last.x, p.y - d.last.y) < Math.max(2, st.options.quickSize / 2)) return;
      d.last = { x: p.x, y: p.y };
      d.base = quickDab(d.rgba, st.doc!.width, st.doc!.height, p.x, p.y, d.base, d.subtract);
    } else if (d.kind === "lasso") {
      d.pts.push({ x: p.x, y: p.y }); force((n) => n + 1);
    } else if (d.kind === "crop") {
      let r = normalizeRect(d.x0, d.y0, p.x, p.y);
      const ratio = st.options.cropRatio === "original" ? st.doc!.width / st.doc!.height : RATIOS[st.options.cropRatio];
      if (ratio) { const w = Math.abs(p.x - d.x0), h = w / ratio; r = normalizeRect(d.x0, d.y0, d.x0 + (p.x < d.x0 ? -w : w), d.y0 + (p.y < d.y0 ? -h : h)); }
      st.setCropRect(r);
    } else if (d.kind === "shape") {
      const lay = st.doc!.layers.find((l) => l.id === d.id);
      const isLine = (lay as any)?.shape === "line";
      const bx = dragBox({ x: d.x0, y: d.y0 }, p, e.shiftKey && !isLine, fromCenter(e));
      st.preview((doc0) => updateLayer(doc0, d.id, { x: Math.round(bx.x0), y: Math.round(bx.y0), width: Math.round(bx.x1 - bx.x0) || 1, height: Math.round(bx.y1 - bx.y0) || 1 } as any));
    } else if (d.kind === "paint") {
      // Android entrega varios puntos del S Pen en un solo evento; sin ellos el trazo rápido se ve en tramos rectos.
      const grouped = e.nativeEvent.getCoalescedEvents?.() ?? [];
      if (d.frozen) return;
      trackStroke(e.timeStamp);
      const pts = snapPerspective(d, (grouped.length ? grouped : [e.nativeEvent]).map((c) => {
        const q = toDoc(c);
        return { x: q.x - d.ox, y: q.y - d.oy, pressure: penPressure(c), tilt: tiltAmount(c) };
      }));
      if (pts.length) { paintTo(d, pts); armHold(d, pts[pts.length - 1]); }
    } else if (d.kind === "retouch") {
      const lay = st.doc!.layers.find((l) => l.id === d.layerId);
      if (!lay) return;
      const rect = retouchTo(d.s, { x: p.x - lay.x, y: p.y - lay.y }, false);
      if (rect) draw({ x: lay.x + rect.x, y: lay.y + rect.y, width: rect.width, height: rect.height });
    } else if (d.kind === "gradient") {
      const p1 = { x: p.x - d.ox, y: p.y - d.oy };
      if (!d.moved && Math.hypot(p1.x - d.p0.x, p1.y - d.p0.y) < 3) return;
      d.moved = true;
      paintGradient(d.work, d.base, { x: d.ox, y: d.oy }, d.p0, p1, d.mask);
      if (!d.mask && st.doc!.layers.find((l) => l.id === d.layerId)?.alphaLock) keepAlpha(d.work, d.base);
      (d.mask ? liveMask : live).current.set(d.layerId, d.work);
      draw({ x: d.ox, y: d.oy, width: d.work.width, height: d.work.height });
    }
  };

  const onPointerUp = () => {
    const d = drag.current; drag.current = null; if (!d) return;
    delete viewport.current?.dataset.lift;
    const st = useApp.getState();
    if (d.kind === "measure") return;
    if (d.kind === "patch") { setPatchAt(null); if (Math.hypot(d.dx, d.dy) > 2) (useApp.getState().options.patchMode === "move" ? moveWithContent : applyPatch)(d.dx, d.dy); return; }
    if (d.kind === "guide") {
      const ext = d.axis === "x" ? st.doc!.width : st.doc!.height;
      if (d.raw < 0 || d.raw > ext) { st.preview((x) => removeGuide(x, d.id)); st.endPreview("Quitar guía"); }
      else st.endPreview("Guía");
    } else if (d.kind === "textbox") {
      const o = st.options; const dr = useTextEdit.getState().draft; useTextEdit.setState({ draft: null });
      const defaults = { color: st.fg, fontFamily: o.fontFamily, fontSize: o.fontSize, bold: o.bold, italic: o.italic };
      if (d.moved && dr && Math.abs(dr.x1 - dr.x0) >= MIN_BOX) beginTextAt(Math.min(dr.x0, dr.x1), Math.min(dr.y0, dr.y1), defaults, Math.abs(dr.x1 - dr.x0));
      else beginTextAt(d.x0, d.y0 - o.fontSize * 0.6, defaults);
    } else if (d.kind === "layerbox") {
      setLayerBox(null);
      // Un clic en el hueco, sin arrastrar, deselecciona.
      if (!d.moved && !d.base.length) st.setActive(null);
    } else if (d.kind === "move") {
      snapper.current = null; force((n) => n + 1);
      if (d.moved) st.endPreview("Mover");
      else if (d.dropOnClick) {
        const rest = selectedLayerIds(st).filter((x) => !d.dropOnClick!.includes(x));
        if (rest.length) st.setLayerSel(rest); else st.setActive(null);
      }
    }
    else if (d.kind === "shape") {
      const lay = st.doc!.layers.find((l) => l.id === d.id) as any;
      if (lay && Math.abs(lay.width) < 3 && Math.abs(lay.height) < 3) st.patchLayer(d.id, { width: 240, height: lay.shape === "line" ? 0 : 160 } as any, "Forma", true);
      st.endPreview("Forma");
    } else if (d.kind === "paint") {
      const tUp = performance.now();
      clearTimeout(d.hold?.timer);
      if (st.options.brushSmoothing > 0 && !d.erase && !d.frozen) paintTo(d, [{ ...d.raw, pressure: d.pressure, tilt: d.tilt }], true);
      if (d.wet) {
        cancelAnimationFrame(d.raf ?? 0);
        for (const b of d.wet.finish()) compose(d, b);
        const wasLight = isLight();
        endCost();
        if (!wasLight && isLight()) st.toast("Para que el trazo no se frene, la pintura húmeda pasa a su versión ligera en este equipo.", "info");
      }
      const layer = st.doc!.layers.find((l) => l.id === d.layerId)!;
      live.current.delete(d.layerId); liveMask.current.delete(d.layerId);
      paintState.active = false;
      giveStrokeCanvas(d.stroke, d.dirty);
      if (d.dirty) {
        // Sin PNG completo: solo el parche de la zona tocada. El PNG se genera al guardar (materializeSources).
        const asset = commitVersion(d.parentAsset, d.work, d.dirty);
        st.commit(d.mask ? "Pintar máscara" : d.erase ? "Borrador" : "Pincel", (doc0) => updateLayer(addAsset(doc0, asset), layer.id, (d.mask ? { mask: { ...layer.mask!, assetId: asset.id } } : { assetId: asset.id }) as any));
      }
      draw();
      record("stroke:up", performance.now() - tUp);
    } else if (d.kind === "retouch") {
      live.current.delete(d.layerId); paintState.active = false;
      if (d.s.dirty) {
        if (st.doc!.layers.find((l) => l.id === d.layerId)?.alphaLock) keepAlpha(d.s.work, getBitmap(d.parentAsset!) ?? null);
        const asset = commitVersion(d.parentAsset, d.s.work, d.s.dirty);
        st.commit(d.label, (doc0) => updateLayer(addAsset(doc0, asset), d.layerId, { assetId: asset.id } as any));
      }
      draw();
    } else if (d.kind === "lasso") {
      if (d.pts.length > 2) lassoSelect(d.base, d.pts, d.mode); else if (d.mode === "replace") setMask(null);
      force((n) => n + 1);
    } else if (d.kind === "gradient") {
      live.current.delete(d.layerId); liveMask.current.delete(d.layerId); paintState.active = false;
      if (d.moved) {
        const asset = commitVersion(d.parentAsset, d.work, { x: 0, y: 0, width: d.work.width, height: d.work.height });
        const lay = st.doc!.layers.find((x) => x.id === d.layerId);
        st.commit(d.mask ? "Degradado en máscara" : "Degradado", (doc0) => updateLayer(addAsset(doc0, asset), d.layerId, (d.mask && lay?.mask ? { mask: { ...lay.mask, assetId: asset.id } } : { assetId: asset.id }) as any));
      }
      draw();
    } else if (d.kind === "crop") {
      const r = st.cropRect; if (!r || r.width < 4 || r.height < 4) st.setCropRect(null);
    }
  };

  /** El sistema o la tableta gráfica anulan el puntero (p. ej. la palma antes del lápiz): el trazo se descarta. */
  const onPointerCancel = () => {
    const d = drag.current; if (!d) return;
    if (d.kind !== "paint") { onPointerUp(); return; }
    drag.current = null;
    cancelAnimationFrame(d.raf ?? 0);
    live.current.delete(d.layerId); liveMask.current.delete(d.layerId); paintState.active = false;
    giveStrokeCanvas(d.stroke, d.dirty);
    draw();
  };

  const previewAngle = (deg: number) => {
    const st = useApp.getState(); const r = st.cropRect; if (!st.doc || !r) return;
    if (!cropStart.current) cropStart.current = st.doc;
    const a = Math.max(-45, Math.min(45, Number.isFinite(deg) ? deg : 0));
    setCropAngleState(a);
    const res = straightenLayers(cropStart.current, r.x + r.width / 2, r.y + r.height / 2, a);
    st.preview(() => res.doc);
    if (res.skipped && a) st.toast("El texto y las formas simples no se enderezan; conviértelos antes si lo necesitas.", "info");
  };
  const restoreCropAngle = () => {
    const start = cropStart.current; cropStart.current = null; setCropAngleState(0);
    if (start) useApp.getState().preview(() => start);
  };
  const applyCrop = () => {
    const st = useApp.getState(); const r = st.cropRect; if (!r || !st.doc) return;
    const start = cropStart.current; const angle = cropAngle;
    const cr = clampRect(r, st.doc.width, st.doc.height);
    if (cr.width < 2 || cr.height < 2) return;
    if (start && angle) { const res = straightenLayers(start, r.x + r.width / 2, r.y + r.height / 2, angle); st.preview(() => res.doc); }
    cropStart.current = null; setCropAngleState(0);
    st.commit(angle ? "Recortar y enderezar" : "Recortar", (d) => cropDocument(d, cr));
    st.setCropRect(null); st.setView({ fitted: true }); st.setTool("move");
  };
  (window as any).__applyCrop = applyCrop;

  const sel = s.selection, crop = s.cropRect;
  const activeLayer = doc.layers.find((l) => l.id === s.activeLayerId);
  const ab = activeLayer && tool === "move" && !floating ? layerBounds(activeLayer) : null;
  const toolCursor = space.current || tool === "hand" ? "grab" : tool === "zoom" ? "zoom-in" : tool === "move" ? "default" : tool === "text" ? "text" : "crosshair";

  return (
    <div className="viewport" ref={viewport} style={{ cursor: toolCursor }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onPointerLeave={() => setCursor(null)}
      onDoubleClick={(e) => {
        if (tool === "polyLasso") {
          // El doble clic ya puso dos puntos casi iguales: sobra el segundo.
          const pts = usePolyLasso.getState().pts, a = pts[pts.length - 1], b = pts[pts.length - 2];
          if (a && b && Math.hypot(a.x - b.x, a.y - b.y) * view.zoom < 6) dropLastPoint();
          closePolyLasso(); return;
        }
        if (tool === "magLasso") { closeMagLasso(); return; }
        if (tool !== "move") return;
        const p = toDoc(e); const hit = pickLayer(useApp.getState().doc!, p.x, p.y);
        if (!hit || doc.layers.find((l) => l.id === hit)?.kind !== "text") return;
        // Solo Foto tiene herramienta Texto; en los modos de dibujo se edita sin cambiar de herramienta.
        if (useApp.getState().workspace === "foto" && !useDraw.getState().active) editTextByDoubleClick(hit);
        else editText(hit);
      }}>
      <div className="view-rot" style={view.rot ? { transform: `rotate(${view.rot}deg)` } : undefined}>
      <div className="stage" style={{ width: doc.width, height: doc.height, transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})` }}>
        <div className="checker" />
        <canvas ref={canvas} width={doc.width} height={doc.height} />
        {(s.proofCmyk || doc.colorMode === "cmyk") && <canvas ref={proof} className="proof" data-testid="proof-canvas" />}
        {s.selMask && !floating && !quickOn && <SelectionShape mask={s.selMask} />}
        {patchAt && s.selection && <div className="patch-source" data-testid="patch-source" style={{ left: s.selection.x + patchAt.dx, top: s.selection.y + patchAt.dy, width: s.selection.width, height: s.selection.height }} />}
        <svg className="overlay" width={doc.width} height={doc.height} viewBox={`0 0 ${doc.width} ${doc.height}`} style={{ overflow: "visible" }}>
          {tool === "move" && selectedLayerIds(s).length > 1 && doc.layers.filter((l) => l.id !== s.activeLayerId && selectedLayerIds(s).includes(l.id)).map((l) => { const b = layerBounds(l); return <rect key={l.id} x={b.x} y={b.y} width={b.width} height={b.height} className="bounds" data-testid="bounds-extra" vectorEffect="non-scaling-stroke" />; })}
          {layerBox && <rect x={layerBox.x} y={layerBox.y} width={layerBox.width} height={layerBox.height} className="bounds" data-testid="layer-box" vectorEffect="non-scaling-stroke" />}
          {ab && <rect x={ab.x} y={ab.y} width={ab.width} height={ab.height} className="bounds" vectorEffect="non-scaling-stroke"
            transform={(activeLayer?.kind === "text" || activeLayer?.kind === "raster") && activeLayer.rotation ? `rotate(${activeLayer.rotation} ${ab.x + ab.width / 2} ${ab.y + ab.height / 2})` : undefined} />}
          {s.gridSize > 0 && s.gridSize * view.zoom >= 4 && (<>
            <defs><pattern id="photo-grid" width={s.gridSize} height={s.gridSize} patternUnits="userSpaceOnUse"><path d={`M${s.gridSize} 0H0V${s.gridSize}`} fill="none" stroke="rgba(120,120,120,.45)" strokeWidth={1} vectorEffect="non-scaling-stroke" /></pattern></defs>
            <rect data-testid="photo-grid" x={0} y={0} width={doc.width} height={doc.height} fill="url(#photo-grid)" />
          </>)}
          <DrawGuides width={doc.width} height={doc.height} zoom={view.zoom} toDoc={toDoc} />
          {tool === "ruler" && <MeasureOverlay zoom={view.zoom} />}
          {(tool === "clone" || tool === "heal") && cloneSource.set && (
            <g className="clone-mark" data-testid="clone-source" transform={`translate(${cloneSource.x} ${cloneSource.y}) scale(${1 / view.zoom})`} pointerEvents="none">
              <path d="M-16 0H16M0 -16V16" className="halo" />
              <path d="M-16 0H16M0 -16V16" />
              <circle r={9} />
            </g>
          )}
          {s.showRulers && <GuideLines guides={doc.guides ?? []} zoom={view.zoom} />}
          <SnapOverlay snap={snapper.current?.last ?? null} zoom={view.zoom} />
          {sel && !s.selMask && !floating && !quickOn && <rect x={sel.x} y={sel.y} width={sel.width} height={sel.height} className="ants" vectorEffect="non-scaling-stroke" />}
          {cursor && (tool === "brush" || tool === "eraser" || tool === "bgEraser") && (
            <g className="brush-ring" pointerEvents="none" data-testid="brush-ring">
              <circle cx={cursor.x} cy={cursor.y} r={Math.max(1, (tool === "brush" ? s.options.brushSize : s.options.eraserSize) / 2)} vectorEffect="non-scaling-stroke" className="halo" />
              <circle cx={cursor.x} cy={cursor.y} r={Math.max(1, (tool === "brush" ? s.options.brushSize : s.options.eraserSize) / 2)} vectorEffect="non-scaling-stroke" className="tone" />
            </g>
          )}
          {drag.current?.kind === "lasso" && <polyline points={drag.current.pts.map((q) => `${q.x},${q.y}`).join(" ")} className="ants" vectorEffect="non-scaling-stroke" />}
          {poly.length > 0 && (
            <g data-testid="poly-lasso" pointerEvents="none">
              <polyline points={[...poly, ...(cursor ? [cursor] : [])].map((q) => `${q.x},${q.y}`).join(" ")} className="ants" vectorEffect="non-scaling-stroke" />
              <circle cx={poly[0].x} cy={poly[0].y} r={5 / view.zoom} className="bounds" vectorEffect="non-scaling-stroke" />
            </g>
          )}
          {magPath.length > 0 && (
            <g data-testid="mag-lasso" pointerEvents="none">
              <polyline points={[...magPath, ...magLive].map((q) => `${q.x},${q.y}`).join(" ")} className="ants" vectorEffect="non-scaling-stroke" />
              {magAnchors.map((i) => magPath[i] && <circle key={i} cx={magPath[i].x} cy={magPath[i].y} r={(i ? 3 : 5) / view.zoom} className="bounds" vectorEffect="non-scaling-stroke" />)}
            </g>
          )}
          {cursor && tool === "quickSelect" && <circle cx={cursor.x} cy={cursor.y} r={s.options.quickSize / 2} className="ants" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
          {crop && (
            <g>
              <path fillRule="evenodd" className="crop-dim"
                d={`M-5000 -5000H${doc.width + 5000}V${doc.height + 5000}H-5000Z M${crop.x} ${crop.y}h${crop.width}v${crop.height}h${-crop.width}Z`} />
              <rect x={crop.x} y={crop.y} width={crop.width} height={crop.height} className="crop-box" vectorEffect="non-scaling-stroke" />
            </g>
          )}
        </svg>
        <QuickMask toDoc={toDoc} />
        <FreeTransform zoom={view.zoom} toDoc={toDoc} />
        <CanvasComments width={doc.width} height={doc.height} zoom={view.zoom} />
      </div>
      <TextEditor view={view} showFrame={tool === "text" || tool === "move"} />
      </div>
      <RotationChip rot={view.rot} />
      {s.showRulers && !view.rot && isRaster(workspace) && <Rulers zoom={view.zoom} panX={view.panX} panY={view.panY} width={doc.width} height={doc.height} />}
      <div className="statusbar" onPointerDown={(e) => e.stopPropagation()}>
        <span>{doc.width} × {doc.height} px</span>
        {doc.colorMode === "cmyk" && <span data-testid="cmyk-badge" title="Modo de documento CMYK: la vista muestra el resultado impreso"><b>CMYK</b></span>}
        <span>{cursor ? `${cursor.x}, ${cursor.y}` : ""}</span>
        <span data-testid="cmyk-readout" title="Valor CMYK aproximado bajo el cursor (sin perfil ICC)">{cursor ? cmykAt(canvas.current, cursor.x, cursor.y) : ""}</span>
        <span className="grow" />
        <button className="link" onClick={fit}>Ajustar</button>
        <button className="link" onClick={() => { const r = viewport.current!.getBoundingClientRect(); zoomAt(1 / view.zoom, r.width / 2, r.height / 2); }}>100%</button>
        <button className="link" onClick={() => { const r = viewport.current!.getBoundingClientRect(); zoomAt(1 / 1.25, r.width / 2, r.height / 2); }}>−</button>
        <b>{Math.round(view.zoom * 100)}%</b>
        <button className="link" onClick={() => { const r = viewport.current!.getBoundingClientRect(); zoomAt(1.25, r.width / 2, r.height / 2); }}>+</button>
      </div>
      {tool === "crop" && crop && crop.width > 3 && (
        <div className="crop-actions" onPointerDown={(e) => e.stopPropagation()}>
          <label className="opt" title="Gira el contenido para enderezar el horizonte (−45° a 45°)">Enderezar
            <NumberInput min={-45} max={45} step={0.5} data-testid="crop-angle" value={cropAngle} onValue={previewAngle} />°
          </label>
          <button className="btn primary" onClick={applyCrop}>Aplicar recorte ↵</button>
          <button className="btn" onClick={() => s.setCropRect(null)}>Cancelar</button>
        </div>
      )}
      {void force}
    </div>
  );
}

function cmykAt(c: HTMLCanvasElement | null, x: number, y: number): string {
  if (!c || x < 0 || y < 0 || x >= c.width || y >= c.height) return "";
  const [r, g, b, a] = c.getContext("2d")!.getImageData(x, y, 1, 1).data;
  if (a < 8) return "";
  // una tinta apuntada se lee con sus valores exactos
  const ink = useApp.getState().doc?.print?.inks["#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")];
  if (ink) return (ink.spot ? `${ink.spot} · ` : "") + cmykLabel(inkCmyk(ink));
  return cmykLabel(iccReady() ? iccPixelCmyk(r, g, b) : rgbToCmyk(r, g, b));
}

const isTyping = (e: KeyboardEvent) => typing(e.target, e);

function clampRect(r: Rect, w: number, h: number): Rect {
  const x0 = Math.max(0, r.x), y0 = Math.max(0, r.y);
  const x1 = Math.min(w, r.x + r.width), y1 = Math.min(h, r.y + r.height);
  return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
}

function withAlpha(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Muestra una selección con forma: tinte suave en lo seleccionado y contorno punteado en el borde. */
function SelectionShape({ mask }: { mask: Mask }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c || maskIsEmpty(mask)) return;
    c.width = mask.width; c.height = mask.height;
    const ctx = c.getContext("2d")!; const img = ctx.createImageData(mask.width, mask.height);
    const { width: w, height: h, data } = mask;
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : data[y * w + x]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = data[y * w + x]; if (!v) continue;
      const i = (y * w + x) * 4;
      const edge = at(x - 1, y) < 128 || at(x + 1, y) < 128 || at(x, y - 1) < 128 || at(x, y + 1) < 128;
      if (edge && v >= 128) { const dark = ((x >> 2) + (y >> 2)) % 2 === 0; img.data[i] = img.data[i + 1] = img.data[i + 2] = dark ? 0 : 255; img.data[i + 3] = 255; }
      else { img.data[i] = 59; img.data[i + 1] = 130; img.data[i + 2] = 246; img.data[i + 3] = Math.round(v * 0.12); }
    }
    ctx.putImageData(img, 0, 0);
  }, [mask]);
  return <canvas ref={ref} className="sel-mask" data-testid="sel-mask" style={{ left: mask.x, top: mask.y, width: mask.width, height: mask.height }} />;
}
