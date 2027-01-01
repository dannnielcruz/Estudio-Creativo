import { CanvasComments } from "../review/surfaces";
import { pixelRatio } from "../uiScale";
import { fitInset } from "../fitInset";
import { viewDelta, viewPoint } from "../viewRotate";
import { RotationChip } from "./RotationChip";
import type { ToolId } from "../store";
import { toolForKey } from "../shortcuts/toolKeys";
import { useViewCommands, zoomAroundCenter } from "../viewBus";
import { wheelDelta, zoomFactor } from "../wheel";
import { isPenBarrel } from "../touch/penInput";
import { useTouchNav } from "../touch/touchNav";
import { useTouchGestures } from "../touch/gestures";
import { photoGestures, vectorGestures } from "../touch/adapters";
import { appViewAdapter } from "../touch/adapters";
import { fromCenter } from "../dragMods";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  addArtboard, addLayer, anchor, applyShapeBuilder, paintRegion, envelopeOf, builderRegions, regionAtPoint, shapeToPath, fitOpen, artboardBounds, boundsOf, closestOnSubpath, expandGroups, isSmooth, newPathLayer, newTextLayer, newShapeFromDrag,
  widthsFromPressure, setPathStyle, type PressurePoint, type WidthPoint, pathToD, rotationAbout, scaleAbout, setSubpaths, splitSegment, subpathToD, toggleSmooth, transformLayers, unionBox, updateArtboard, boxOfLayer,
  type Anchor, type Box, type PathLayer, type StudioDocument, type Subpath,
} from "@estudio/document";
import { useApp } from "../store";
import { useVector, type NodeRef } from "../vectorStore";
import { useBuilder } from "../builderStore";
import { gridTargets, moveGridPoint, type GridTarget } from "../vectorGrid";
import { TextEditor } from "./TextEditor";
import { MIN_BOX, beginTextAt, editText, editTextByDoubleClick, useTextEdit, hiddenWhileEditing, useTextPreview, withTextPreview } from "../textOps";
import { MeasureOverlay } from "./MeasureOverlay";
import { useMeasure } from "../measureStore";
import { snap45 } from "../dragMods";
import { createSnapper, docTargets, movingBox, snapDrag, type Snapper } from "../snapping";
import { SnapOverlay } from "./SnapOverlay";
import { Rulers, GuideLines, RULER } from "./Rulers";
import { guideTargets } from "@estudio/document";
import { endGuideDrag, guideDragFromTarget, moveGuideDrag, type GuideDrag } from "../guideDrag";
import { ensureAssets, onBitmapLoaded, pickLayer, renderLayers } from "../render";
import { boxOf, keyObject, selectIds, selectionBox, transformAll, translateLayers, duplicateSelection } from "../vectorActions";
import { typing } from "../shortcuts/keys";
import { penPressure } from "../touch/penInput";
import { tablet } from "../draw/tabletState";
import { dragWidth, grabWidth, useWidth, widthHandles, type WidthDrag } from "../widthTool";

type Pt = { x: number; y: number };
type Handle = { hx: 0 | 0.5 | 1; hy: 0 | 0.5 | 1 };
type Drag =
  | { kind: "textbox"; x0: number; y0: number; moved: boolean }
  | { kind: "pan"; sx: number; sy: number; px: number; py: number }
  | { kind: "move"; ids: string[]; start: Pt; startDoc: StudioDocument; moved: boolean; rekey?: string }
  | { kind: "scale"; ids: string[]; h: Handle; box: Box; startDoc: StudioDocument; shift: boolean }
  | { kind: "rotate"; ids: string[]; cx: number; cy: number; a0: number; startDoc: StudioDocument }
  | { kind: "marquee"; start: Pt; add: boolean; base: string[] }
  | { kind: "nodes"; start: Pt; startDoc: StudioDocument; refs: NodeRef[]; moved: boolean }
  | { kind: "handle"; ref: NodeRef; which: "in" | "out"; startDoc: StudioDocument; smooth: boolean }
  | { kind: "shape"; id: string; x0: number; y0: number }
  | { kind: "pen"; index: number }
  | { kind: "pencil"; pts: PressurePoint[]; pen: boolean }
  | { kind: "width"; g: WidthDrag; startDoc: StudioDocument; start: Pt; changed: boolean }
  | { kind: "builder" }
  | { kind: "gridpoint"; target: GridTarget; index: number; startDoc: StudioDocument }
  | { kind: "measure" }
  | GuideDrag
  | { kind: "artboard-new"; start: Pt }
  | { kind: "artboard-move"; id: string; start: Pt; ox: number; oy: number; moved: boolean };

const HANDLES: Handle[] = [
  { hx: 0, hy: 0 }, { hx: 0.5, hy: 0 }, { hx: 1, hy: 0 }, { hx: 1, hy: 0.5 },
  { hx: 1, hy: 1 }, { hx: 0.5, hy: 1 }, { hx: 0, hy: 1 }, { hx: 0, hy: 0.5 },
];
const CURSORS: Record<string, string> = { "0,0": "nwse-resize", "1,1": "nwse-resize", "1,0": "nesw-resize", "0,1": "nesw-resize", "0.5,0": "ns-resize", "0.5,1": "ns-resize", "0,0.5": "ew-resize", "1,0.5": "ew-resize" };

const isTyping = (e: KeyboardEvent) => typing(e.target, e);
/** Margen (px) entre el visor y los bordes de la ventana; cero si se pidió reducir transparencia. */
const pathLayers = (d: StudioDocument, ids: string[]) => d.layers.filter((l): l is PathLayer => l.kind === "path" && ids.includes(l.id));
const abs = (l: PathLayer, a: Anchor): Pt => ({ x: l.x + a.x, y: l.y + a.y });

export function VectorCanvas() {
  const doc = useApp((s) => s.doc);
  const workspace = useApp((s) => s.workspace);
  const wsUi = useApp((s) => s.wsUi);
  const v = useVector();
  const ui = wsUi[workspace];
  const tool = ui.tool, view = ui.view;
  const viewport = useRef<HTMLDivElement>(null);
  useTouchNav(viewport, appViewAdapter);
  useTouchGestures(viewport, vectorGestures);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const space = useRef(false);
  const raf = useRef(0);
  const [cursorPt, setCursorPt] = useState<Pt | null>(null);
  const [hover, setHover] = useState<string>("default");
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [ghost, setGhost] = useState<Box | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });

  // ---- dibujo ----
  const draw = useCallback(() => {
    // Un solo pintado pendiente: lee el estado al ejecutarse. Cancelarlo y volverlo a pedir en cada cambio dejaba
    // la obra sin repintar mientras la vista se movía en cada cuadro (p. ej. con inercia).
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      const st = useApp.getState(); const c = canvas.current, vp = viewport.current;
      if (!c || !vp || !st.doc) return;
      const dpr = pixelRatio(), w = vp.clientWidth, h = vp.clientHeight;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      const vw = st.wsUi[st.workspace].view; const ctx = c.getContext("2d")!;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
      if (vw.rot) { ctx.translate((w * dpr) / 2, (h * dpr) / 2); ctx.rotate((vw.rot * Math.PI) / 180); ctx.translate((-w * dpr) / 2, (-h * dpr) / 2); }
      ctx.transform(vw.zoom * dpr, 0, 0, vw.zoom * dpr, vw.panX * dpr, vw.panY * dpr);
      for (const ab of st.doc.artboards) {
        ctx.save(); ctx.shadowColor = "rgba(0,0,0,.28)"; ctx.shadowBlur = 24 * dpr / vw.zoom * vw.zoom; ctx.shadowOffsetY = 6;
        ctx.fillStyle = st.doc.background ?? "#ffffff"; ctx.fillRect(ab.x, ab.y, ab.width, ab.height); ctx.restore();
      }
      renderLayers(ctx, withTextPreview(st.doc), { hideLayerId: hiddenWhileEditing(st.doc) });
    });
  }, []);
  useEffect(() => { if (doc) void ensureAssets(doc).then(draw); draw(); }, [doc, view.zoom, view.panX, view.panY, view.rot, size, draw]);
  useEffect(() => onBitmapLoaded(draw), [draw]);
  useEffect(() => useTextEdit.subscribe((t, q) => { if (t.id !== q.id) draw(); }), [draw]);
  useEffect(() => useTextPreview.subscribe(() => draw()), [draw]);

  const fit = useCallback(() => {
    const vp = viewport.current; const d = useApp.getState().doc;
    if (!vp || !d) return;
    const b = artboardBounds(d);
    const i = fitInset(vp);
    if (i.any) {
      const w = vp.clientWidth - i.l - i.r, h = vp.clientHeight - i.t - i.b;
      const z = Math.min((w - 32) / b.width, (h - 32) / b.height, 2);
      return useApp.getState().setView({ rot: 0, zoom: z, panX: i.l + (w - b.width * z) / 2 - b.x * z, panY: i.t + (h - b.height * z) / 2 - b.y * z, fitted: true });
    }
    const zoom = Math.min((vp.clientWidth - 120) / b.width, (vp.clientHeight - 120) / b.height, 2);
    useApp.getState().setView({ rot: 0, zoom, panX: (vp.clientWidth - b.width * zoom) / 2 - b.x * zoom, panY: (vp.clientHeight - b.height * zoom) / 2 - b.y * zoom, fitted: true });
  }, []);
  useEffect(() => { if (doc && useApp.getState().wsUi[workspace].view.fitted) fit(); }, [doc?.id, doc?.width, doc?.height, doc?.artboards.length, workspace, size, fit]);
  useEffect(() => {
    const ro = new ResizeObserver(() => { const vp = viewport.current; if (vp) setSize({ w: vp.clientWidth, h: vp.clientHeight }); });
    if (viewport.current) ro.observe(viewport.current);
    return () => ro.disconnect();
  }, []);

  // selección: limpiar ids que ya no existen
  useEffect(() => {
    if (!doc) return;
    const ok = v.sel.filter((id) => doc.layers.some((l) => l.id === id));
    if (ok.length !== v.sel.length) v.setSel(ok);
  }, [doc]);  

  const toDoc = (e: { clientX: number; clientY: number }): Pt => {
    const q = viewPoint(e, viewport.current!, view.rot);
    return { x: (q.x - view.panX) / view.zoom, y: (q.y - view.panY) / view.zoom };
  };
  const toScr = (p: Pt): Pt => ({ x: p.x * view.zoom + view.panX, y: p.y * view.zoom + view.panY });
  const scrDist = (a: Pt, b: Pt) => Math.hypot((a.x - b.x) * view.zoom, (a.y - b.y) * view.zoom);

  useViewCommands((op) => { if (op === "fit") fit(); else if (viewport.current) zoomAroundCenter(viewport.current, op, 64); });
  const builder = useBuilder();
  const widthPoint = useWidth((s) => s.point);
  const st_showRulers = useApp((a) => a.showRulers);
  /** Imán del arrastre en curso (se crea en el primer movimiento). */
  const snapper = useRef<Snapper | null>(null);
  // Constructor de formas: recalcula las regiones al cambiar la selección o el documento
  useEffect(() => {
    const b = useBuilder.getState();
    if (tool !== "builder" || !doc) { if (b.regions.length || b.picked.length) b.set({ regions: [], ids: [], hover: null, picked: [], trail: [] }); return; }
    const sel = useVector.getState().sel;
    const d = sel.reduce((acc, id) => shapeToPath(acc, id), doc);
    const ps = d.layers.filter((l): l is PathLayer => l.kind === "path" && sel.includes(l.id) && l.visible);
    b.set({ ids: ps.map((l) => l.id), regions: ps.length >= 2 ? builderRegions(ps.map((l) => ({ id: l.id, subpaths: l.subpaths, x: l.x, y: l.y }))) : [], hover: null, picked: [], trail: [] });
  }, [tool, doc, v.sel]);

  const zoomAt = (factor: number, cx: number, cy: number) => {
    const st = useApp.getState(); const vw = st.wsUi[st.workspace].view;
    const z = Math.min(64, Math.max(0.02, vw.zoom * factor)); const k = z / vw.zoom;
    st.setView({ zoom: z, panX: cx - (cx - vw.panX) * k, panY: cy - (cy - vw.panY) * k, fitted: false });
  };
  useEffect(() => {
    const vp = viewport.current; if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const st = useApp.getState(); const vw = st.wsUi[st.workspace].view;
      if (e.ctrlKey || e.metaKey) { const q = viewPoint(e, vp, vw.rot); zoomAt(zoomFactor(e), q.x, q.y); }
      else { const [dx, dy] = wheelDelta(e); const q = viewDelta(dx, dy, vw.rot); st.setView({ panX: vw.panX - q.x, panY: vw.panY - q.y, fitted: false }); }
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, []);

  // ---- pluma ----
  const draftToLayer = (nodes: Anchor[], closed: boolean, label = "Pluma", widths?: WidthPoint[]) => {
    const st = useApp.getState(), vs = useVector.getState();
    if (nodes.length < 2) { vs.setDraft(null); return; }
    const box = boundsOf([{ closed, nodes }]);
    const local: Subpath = { closed, nodes: nodes.map((n) => ({ ...n, x: n.x - box.x, y: n.y - box.y })) };
    const sw = vs.style.strokeWidth || (widths ? 8 : 3);
    const layer = newPathLayer({
      name: closed ? "Forma" : "Trazado", x: box.x, y: box.y, subpaths: [local],
      fill: closed ? vs.style.fill : null,
      stroke: closed ? (vs.style.strokeWidth > 0 ? vs.style.stroke : null) : (vs.style.stroke ?? "#111111"),
      strokeWidth: closed ? vs.style.strokeWidth : sw, cap: "round", join: "round", ...(widths ? { widths } : {}),
    });
    st.commit(label, (d) => addLayer(d, layer, st.activeLayerId));
    vs.setDraft(null); selectIds([layer.id]);
  };
  const finishDraft = (closed = false) => { const d = useVector.getState().draft; if (d) draftToLayer(d, closed); };

  // ---- teclado ----
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      const st = useApp.getState();
      if (st.workspace !== "vector" || st.screen !== "editor") return;
      if (e.code === "Space") { space.current = true; e.preventDefault(); return; }
      const vs = useVector.getState(); const t = st.wsUi.vector.tool; const mod = e.metaKey || e.ctrlKey;
      if (t === "pen" && vs.draft) {
        if (e.key === "Enter") { e.preventDefault(); finishDraft(false); return; }
        if (e.key === "Escape") { e.preventDefault(); vs.draft.length >= 2 ? finishDraft(false) : vs.setDraft(null); return; }
        if (e.key === "Backspace" || e.key === "Delete") { e.preventDefault(); const n = vs.draft.slice(0, -1); vs.setDraft(n.length ? n : null); return; }
      }
      if (e.key === "Escape") { vs.setNodes([]); selectIds([]); return; }
      if (mod) return;
      if (e.shiftKey && e.key.toLowerCase() === "m") { e.preventDefault(); st.setTool("builder"); return; }
      if (e.shiftKey && e.key.toLowerCase() === "w") { e.preventDefault(); st.setTool("width"); return; }
      if (e.shiftKey && e.key.toLowerCase() === "i") { e.preventDefault(); st.setTool("ruler"); return; }
      const next = toolForKey("vector", e.key) as ToolId | null;
      if (next) { if (t === "pen" && next !== "pen") finishDraft(false); st.setTool(next); }
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") space.current = false; };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, []);

  if (!doc) return null;

  const selBox = selectionBox(doc, v.sel);
  const handleAt = (scr: Pt): Handle | null => {
    if (!selBox || tool !== "move") return null;
    for (const h of HANDLES) {
      const p = toScr({ x: selBox.x + h.hx * selBox.width, y: selBox.y + h.hy * selBox.height });
      if (Math.hypot(p.x - scr.x, p.y - scr.y) <= 7) return h;
    }
    return null;
  };
  /** Asa de giro: un círculo sobre el centro superior de la caja de selección. */
  const rotateHandle = (): Pt | null => (selBox && tool === "move" ? toScr({ x: selBox.x + selBox.width / 2, y: selBox.y }) : null);
  const onRotateHandle = (scr: Pt) => { const h = rotateHandle(); return !!h && Math.hypot(h.x - scr.x, h.y - 26 - scr.y) <= 8; };
  const scrOf = (e: { clientX: number; clientY: number }): Pt => viewPoint(e, viewport.current!, view.rot);

  /** Nodo bajo el cursor entre las capas seleccionadas. */
  const nodeAt = (p: Pt, onlySelected = false): NodeRef | null => {
    const st = useApp.getState();
    const layers = pathLayers(st.doc!, useVector.getState().sel).filter((l) => !envelopeOf(l));
    for (const l of layers.slice().reverse()) for (let si = 0; si < l.subpaths.length; si++) {
      const sp = l.subpaths[si];
      for (let i = 0; i < sp.nodes.length; i++) {
        if (scrDist(abs(l, sp.nodes[i]), p) <= 7 && (!onlySelected || useVector.getState().nodes.some((r) => r.layerId === l.id && r.sub === si && r.idx === i))) return { layerId: l.id, sub: si, idx: i };
      }
    }
    return null;
  };
  const handleHit = (p: Pt): { ref: NodeRef; which: "in" | "out" } | null => {
    const st = useApp.getState(); const vs = useVector.getState();
    for (const r of vs.nodes) {
      const l = st.doc!.layers.find((x) => x.id === r.layerId) as PathLayer | undefined; const a = l?.subpaths[r.sub]?.nodes[r.idx];
      if (!l || !a) continue;
      const base = abs(l, a);
      if ((a.outX || a.outY) && scrDist({ x: base.x + a.outX, y: base.y + a.outY }, p) <= 6) return { ref: r, which: "out" };
      if ((a.inX || a.inY) && scrDist({ x: base.x + a.inX, y: base.y + a.inY }, p) <= 6) return { ref: r, which: "in" };
    }
    return null;
  };

  const setSubpathNode = (d: StudioDocument, ref: NodeRef, fn: (a: Anchor) => Anchor): StudioDocument => {
    const l = d.layers.find((x) => x.id === ref.layerId) as PathLayer | undefined; if (!l) return d;
    const subs = l.subpaths.map((s, si) => (si !== ref.sub ? s : { ...s, nodes: s.nodes.map((n, i) => (i === ref.idx ? fn(n) : n)) }));
    return setSubpaths(d, l.id, subs);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const st = useApp.getState(); const vs = useVector.getState();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    if (e.button === 1 || isPenBarrel(e) || (e.button === 0 && (space.current || tool === "hand"))) {
      drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, px: view.panX, py: view.panY }; return;
    }
    if (e.button !== 0) return;
    const p = toDoc(e); const scr = scrOf(e); const doc0 = st.doc!;
    if (st.showRulers) { const g = guideDragFromTarget(e.target, p, true, guideTargets([{ x: 0, y: 0, width: st.doc!.width, height: st.doc!.height }, ...st.doc!.artboards]), view.zoom); if (g) { drag.current = g; return; } }
    const tol = 6 / view.zoom;

    if (tool === "livepaint") {
      let made = false;
      st.commit("Pintar recinto", (d) => { const r = paintRegion(d, vs.sel, p, vs.style.fill ?? "#6d5efc"); made = !!r.id; return r.doc; });
      if (!made) useApp.getState().toast("Ahí no hay un recinto cerrado por los trazos.");
      return;
    }
    if (tool === "direct" && !e.altKey) {
      const hit = gridTargets(doc0, vs.sel).flatMap((t) => t.points.map((q, index) => ({ t, q, index }))).find((h) => Math.hypot(h.q.x - p.x, h.q.y - p.y) <= 9 / view.zoom);
      if (hit) {
        if (hit.t.kind === "mesh") vs.setMeshPoint(hit.index);
        drag.current = { kind: "gridpoint", target: hit.t, index: hit.index, startDoc: doc0 }; return;
      }
    }

    if (tool === "width") {
      const g = grabWidth(doc0, vs.sel, p, (e.pointerType === "mouse" ? 8 : 18) / view.zoom);
      if (g) {
        const changed = (doc0.layers.find((l) => l.id === g.id) as PathLayer).widths !== g.widths;
        selectIds([g.id]); useWidth.getState().set({ point: g.index });
        if (changed) st.preview(() => setPathStyle(doc0, [g.id], { widths: g.widths }));
        drag.current = { kind: "width", g, startDoc: doc0, start: p, changed }; return;
      }
      const hit = pickLayer(doc0, p.x, p.y, tol);
      const layer = doc0.layers.find((l) => l.id === hit);
      selectIds(hit ? [hit] : []);
      if (layer && (layer.kind !== "path" || !layer.stroke || !layer.strokeWidth)) st.toast(layer.kind !== "path" ? "La anchura se edita en trazados. Convierte la forma a trazado." : "Ponle un borde al trazado para cambiar su ancho.", "info");
      return;
    }

    if (tool === "zoom") { zoomAt(e.altKey ? 1 / 1.5 : 1.5, scr.x, scr.y); return; }

    if (tool === "move") {
      if (selBox && v.sel.length && onRotateHandle(scr)) {
        const cx = selBox.x + selBox.width / 2, cy = selBox.y + selBox.height / 2;
        drag.current = { kind: "rotate", ids: vs.sel, cx, cy, a0: Math.atan2(p.y - cy, p.x - cx), startDoc: doc0 }; return;
      }
      const h = handleAt(scr);
      if (h && selBox) { drag.current = { kind: "scale", ids: vs.sel, h, box: selBox, startDoc: doc0, shift: e.shiftKey }; return; }
      const hit = pickLayer(doc0, p.x, p.y, tol);
      if (hit) {
        const group = expandGroups(doc0, [hit]);
        let sel = vs.sel;
        const again = !e.shiftKey && !e.altKey && sel.includes(hit) && sel.length > 1;
        if (e.shiftKey) sel = group.every((id) => sel.includes(id)) ? sel.filter((id) => !group.includes(id)) : [...new Set([...sel, ...group])];
        else if (!sel.includes(hit)) sel = group;
        selectIds(sel);
        if (sel.includes(hit)) {
          // Alt/Opción + arrastrar: duplica la selección en su sitio y mueve las copias (como en Illustrator).
          if (e.altKey) { duplicateSelection(0); sel = useVector.getState().sel; drag.current = { kind: "move", ids: sel, start: p, startDoc: useApp.getState().doc!, moved: false }; }
          else drag.current = { kind: "move", ids: sel, start: p, startDoc: doc0, moved: false, ...(again && vs.alignTo === "key" ? { rekey: hit } : {}) };
        }
      } else {
        if (!e.shiftKey) selectIds([]);
        drag.current = { kind: "marquee", start: p, add: e.shiftKey, base: e.shiftKey ? vs.sel : [] };
      }
      return;
    }

    if (tool === "direct") {
      const hh = handleHit(p);
      if (hh) {
        const l = doc0.layers.find((x) => x.id === hh.ref.layerId) as PathLayer;
        const a = l.subpaths[hh.ref.sub].nodes[hh.ref.idx];
        drag.current = { kind: "handle", ref: hh.ref, which: hh.which, startDoc: doc0, smooth: isSmooth(a) && !e.altKey }; return;
      }
      const n = nodeAt(p);
      if (n) {
        const already = vs.nodes.some((r) => r.layerId === n.layerId && r.sub === n.sub && r.idx === n.idx);
        let refs = vs.nodes;
        if (e.shiftKey) refs = already ? refs.filter((r) => !(r.layerId === n.layerId && r.sub === n.sub && r.idx === n.idx)) : [...refs, n];
        else if (!already) refs = [n];
        vs.setNodes(refs);
        if (!e.shiftKey || !already) drag.current = { kind: "nodes", start: p, startDoc: doc0, refs, moved: false };
        return;
      }
      const hit = pickLayer(doc0, p.x, p.y, tol);
      if (hit && doc0.layers.find((l) => l.id === hit)?.kind === "path") {
        selectIds(e.shiftKey ? [...vs.sel, hit] : [hit]);
      } else {
        vs.setNodes([]);
        drag.current = { kind: "marquee", start: p, add: e.shiftKey, base: [] };
      }
      return;
    }

    if (tool === "text") {
      // Clic sobre un texto existente: se edita. Clic en vacío: texto libre; arrastrar: texto en cuadro.
      const hit = pickLayer(doc0, p.x, p.y, tol);
      if (hit && doc0.layers.find((l) => l.id === hit)?.kind === "text") { e.preventDefault(); editText(hit, (id) => selectIds([id])); return; }
      if (useTextEdit.getState().fromDouble) return; // el clic fuera solo cierra lo abierto con doble clic
      drag.current = { kind: "textbox", x0: p.x, y0: p.y, moved: false }; return;
    }

    if (tool === "shape") {
      const style = vs.style;
      const layer = newShapeFromDrag(vs.shape, p.x, p.y, p.x + 1, p.y + 1,
        { fill: style.fill, stroke: style.strokeWidth > 0 || vs.shape === "line" ? style.stroke : null, strokeWidth: style.strokeWidth }, vs.shapeOpts);
      st.preview((d) => addLayer(d, layer, st.activeLayerId));
      selectIds([layer.id]);
      drag.current = { kind: "shape", id: layer.id, x0: p.x, y0: p.y }; return;
    }

    if (tool === "ruler") { useMeasure.getState().set({ a: { x: p.x, y: p.y }, b: { x: p.x, y: p.y } }); drag.current = { kind: "measure" }; return; }
    if (tool === "builder") {
      const b = useBuilder.getState();
      if (b.ids.length < 2) { st.toast("Selecciona al menos dos formas o trazados para usar el Constructor de formas.", "info"); return; }
      const r = regionAtPoint(b.regions, p);
      b.set({ erase: e.altKey, picked: r ? [r.id] : [], trail: [{ x: p.x, y: p.y }] });
      drag.current = { kind: "builder" }; return;
    }
    if (tool === "pencil") { drag.current = { kind: "pencil", pts: [{ x: p.x, y: p.y, pressure: penPressure(e) }], pen: e.pointerType === "pen" || (tablet.active && e.pointerType === "mouse") }; vs.setDraft([anchor(p.x, p.y)]); return; }

    if (tool === "pen") {
      const draft = vs.draft ?? [];
      if (draft.length >= 2 && scrDist({ x: draft[0].x, y: draft[0].y }, p) <= 9) { draftToLayer(draft, true); return; }
      const nodes = [...draft, anchor(p.x, p.y)];
      vs.setDraft(nodes);
      drag.current = { kind: "pen", index: nodes.length - 1 }; return;
    }

    if (tool === "artboard") {
      const hit = doc0.artboards.slice().reverse().find((a) => p.x >= a.x && p.x <= a.x + a.width && p.y >= a.y && p.y <= a.y + a.height);
      if (hit) { vs.setArtboard(hit.id); drag.current = { kind: "artboard-move", id: hit.id, start: p, ox: hit.x, oy: hit.y, moved: false }; }
      else { vs.setArtboard(null); drag.current = { kind: "artboard-new", start: p }; }
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const p = toDoc(e); const scr = scrOf(e);
    setCursorPt({ x: Math.round(p.x), y: Math.round(p.y) });
    const d = drag.current; const st = useApp.getState(); const vs = useVector.getState();
    if (!d) {
      if (tool === "move") { const h = handleAt(scr); setHover(selBox && onRotateHandle(scr) ? "alias" : h ? CURSORS[`${h.hx},${h.hy}`] : "default"); }
      else if (tool === "direct") setHover(nodeAt(p) || handleHit(p) ? "pointer" : "default");
      else if (tool === "builder") { const b = useBuilder.getState(); const r = regionAtPoint(b.regions, p); if ((r?.id ?? null) !== b.hover) b.set({ hover: r?.id ?? null, erase: e.altKey }); setHover("crosshair"); }
      else if (tool === "pen") { if (vs.draft) vs.setDraft([...vs.draft]); setHover("crosshair"); }
      else setHover("crosshair");
      return;
    }
    if (d.kind === "measure") { const m = useMeasure.getState(); if (m.a) { let b = { x: p.x, y: p.y }; if (e.shiftKey) { const [sx, sy] = snap45(b.x - m.a.x, b.y - m.a.y); b = { x: m.a.x + sx, y: m.a.y + sy }; } m.set({ a: m.a, b }); } return; }
    if (d.kind === "guide") { moveGuideDrag(d, p, !view.rot && (d.axis === "x" ? scr.x < RULER : scr.y < RULER)); return; }
    if (d.kind === "pan") { const q = viewDelta(e.clientX - d.sx, e.clientY - d.sy, view.rot); st.setView({ panX: d.px + q.x, panY: d.py + q.y, fitted: false }); return; }
    if (d.kind === "textbox") {
      if (!d.moved && Math.hypot(p.x - d.x0, p.y - d.y0) * view.zoom < 5) return;
      d.moved = true; useTextEdit.setState({ draft: { x0: d.x0, y0: d.y0, x1: p.x, y1: p.y } });
    } else if (d.kind === "move") {
      let dx = p.x - d.start.x, dy = p.y - d.start.y;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      if (Math.abs(dx) + Math.abs(dy) > 0.5) d.moved = true;
      if (d.moved) viewport.current!.dataset.lift = "";
      if (!snapper.current) {
        const movers = new Set(d.ids);
        const box = movingBox(d.startDoc, movers);
        if (box) snapper.current = createSnapper(box, docTargets(d.startDoc, movers, { canvas: !d.startDoc.artboards.length }));
      }
      if (snapper.current) ({ dx, dy } = snapDrag(snapper.current, dx, dy, view.zoom, e, e.shiftKey ? { x: dx !== 0, y: dy !== 0 } : undefined));
      st.preview(() => translateLayers(d.startDoc, d.ids, dx, dy));
    } else if (d.kind === "scale") {
      const { box, h } = d; const ax = box.x + (1 - h.hx) * box.width, ay = box.y + (1 - h.hy) * box.height;
      const hx = box.x + h.hx * box.width, hy = box.y + h.hy * box.height;
      let sx = h.hx === 0.5 ? 1 : (p.x - ax) / (hx - ax), sy = h.hy === 0.5 ? 1 : (p.y - ay) / (hy - ay);
      if ((e.shiftKey || d.shift) && h.hx !== 0.5 && h.hy !== 0.5) { const k = Math.max(Math.abs(sx), Math.abs(sy)); sx = Math.sign(sx || 1) * k; sy = Math.sign(sy || 1) * k; }
      if (Math.abs(sx) < 0.01) sx = 0.01; if (Math.abs(sy) < 0.01) sy = 0.01;
      st.preview(() => transformAll(d.startDoc, d.ids, scaleAbout(sx, sy, ax, ay)));
    } else if (d.kind === "rotate") {
      let deg = ((Math.atan2(p.y - d.cy, p.x - d.cx) - d.a0) * 180) / Math.PI;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      st.preview(() => transformAll(d.startDoc, d.ids, rotationAbout(deg, d.cx, d.cy)));
    } else if (d.kind === "marquee") {
      setMarquee({ x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), width: Math.abs(p.x - d.start.x), height: Math.abs(p.y - d.start.y) });
    } else if (d.kind === "nodes") {
      let dx = p.x - d.start.x, dy = p.y - d.start.y;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      if (Math.abs(dx) + Math.abs(dy) > 0.3) d.moved = true;
      st.preview(() => d.refs.reduce((acc, r) => setSubpathNode(acc, r, (n) => {
        const orig = (d.startDoc.layers.find((l) => l.id === r.layerId) as PathLayer).subpaths[r.sub].nodes[r.idx];
        return { ...n, x: orig.x + dx, y: orig.y + dy };
      }), d.startDoc));
    } else if (d.kind === "handle") {
      const l = d.startDoc.layers.find((x) => x.id === d.ref.layerId) as PathLayer;
      const a0 = l.subpaths[d.ref.sub].nodes[d.ref.idx];
      const ox = p.x - (l.x + a0.x), oy = p.y - (l.y + a0.y);
      st.preview(() => setSubpathNode(d.startDoc, d.ref, (n) => {
        if (d.which === "out") {
          const next = { ...n, outX: ox, outY: oy };
          if (d.smooth) { const len = Math.hypot(a0.inX, a0.inY), L = Math.hypot(ox, oy) || 1; next.inX = (-ox / L) * len; next.inY = (-oy / L) * len; }
          return next;
        }
        const next = { ...n, inX: ox, inY: oy };
        if (d.smooth) { const len = Math.hypot(a0.outX, a0.outY), L = Math.hypot(ox, oy) || 1; next.outX = (-ox / L) * len; next.outY = (-oy / L) * len; }
        return next;
      }));
    } else if (d.kind === "shape") {
      let x1 = p.x, y1 = p.y, x0 = d.x0, y0 = d.y0;
      const shape = vs.shape;
      if (e.shiftKey) {
        if (shape === "line") { const ang = Math.round(Math.atan2(y1 - y0, x1 - x0) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(x1 - x0, y1 - y0); x1 = x0 + Math.cos(ang) * len; y1 = y0 + Math.sin(ang) * len; }
        else { const m = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); x1 = x0 + Math.sign(x1 - x0 || 1) * m; y1 = y0 + Math.sign(y1 - y0 || 1) * m; }
      }
      if (fromCenter(e) && shape !== "line") { x0 = d.x0 - (x1 - d.x0); y0 = d.y0 - (y1 - d.y0); }
      const nl = newShapeFromDrag(shape, x0, y0, x1, y1, {}, vs.shapeOpts);
      st.preview((doc1) => ({ ...doc1, layers: doc1.layers.map((l) => (l.id === d.id ? { ...l, x: nl.x, y: nl.y, subpaths: nl.subpaths } : l)) }));
    } else if (d.kind === "gridpoint") {
      st.preview(() => moveGridPoint(d.startDoc, d.target, d.index, p));
    } else if (d.kind === "builder") {
      const b = useBuilder.getState(); const r = regionAtPoint(b.regions, p);
      b.set({ trail: [...b.trail, { x: p.x, y: p.y }], picked: r && !b.picked.includes(r.id) ? [...b.picked, r.id] : b.picked });
    } else if (d.kind === "width") {
      if (!d.changed && Math.hypot(p.x - d.start.x, p.y - d.start.y) * view.zoom < 3) return;
      d.changed = true;
      const next = dragWidth(d.startDoc, d.g, p, e.altKey || useWidth.getState().oneSide);
      useWidth.getState().set({ point: next.index });
      st.preview(() => setPathStyle(d.startDoc, [d.g.id], { widths: next.widths }));
    } else if (d.kind === "pencil") {
      const last = d.pts[d.pts.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) * view.zoom >= 2) { d.pts.push({ x: p.x, y: p.y, pressure: penPressure(e) }); vs.setDraft(d.pts.map((q) => anchor(q.x, q.y))); }
    } else if (d.kind === "pen") {
      const draft = vs.draft; if (!draft) return;
      const a = draft[d.index];
      const ox = p.x - a.x, oy = p.y - a.y;
      if (Math.hypot(ox, oy) * view.zoom > 4) {
        const n = draft.slice(); n[d.index] = { ...a, outX: ox, outY: oy, inX: -ox, inY: -oy }; vs.setDraft(n);
      }
    } else if (d.kind === "artboard-new") {
      setGhost({ x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), width: Math.abs(p.x - d.start.x), height: Math.abs(p.y - d.start.y) });
    } else if (d.kind === "artboard-move") {
      const idx = st.doc!.artboards.findIndex((a) => a.id === d.id);
      if (idx === 0) return; // la primera mesa define el lienzo del proyecto
      d.moved = true;
      st.preview((doc1) => updateArtboard(doc1, d.id, { x: Math.round(d.ox + p.x - d.start.x), y: Math.round(d.oy + p.y - d.start.y) }));
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null; if (!d) return;
    delete viewport.current?.dataset.lift;
    const st = useApp.getState(); const vs = useVector.getState(); const p = toDoc(e);
    if (d.kind === "measure") return;
    if (d.kind === "textbox") {
      const dr = useTextEdit.getState().draft; useTextEdit.setState({ draft: null });
      const defaults = { color: typeof vs.style.fill === "string" ? vs.style.fill : "#111111", fontSize: 48 };
      const sel1 = (id: string) => selectIds([id]);
      if (d.moved && dr && Math.abs(dr.x1 - dr.x0) >= MIN_BOX) beginTextAt(Math.min(dr.x0, dr.x1), Math.min(dr.y0, dr.y1), defaults, Math.abs(dr.x1 - dr.x0), sel1);
      else beginTextAt(d.x0, d.y0 - 30, defaults, undefined, sel1);
    }
    else if (d.kind === "guide") endGuideDrag(d);
    else if (d.kind === "move") { snapper.current = null; if (d.moved) st.endPreview("Mover"); else if (d.rekey) useVector.getState().setKey(d.rekey); }
    else if (d.kind === "scale") st.endPreview("Cambiar tamaño");
    else if (d.kind === "pencil") {
      vs.setDraft(null);
      if (d.pts.length < 2) return;
      const sp = fitOpen(d.pts, Math.max(0.5, 2 / view.zoom));
      const closed = e.altKey && sp.nodes.length >= 3;
      draftToLayer(sp.nodes, closed, "Lápiz", d.pen && useWidth.getState().pressure ? widthsFromPressure(d.pts) : undefined);
    }
    else if (d.kind === "width") { if (d.changed) st.endPreview("Ancho del trazo"); }
    else if (d.kind === "builder") {
      const b = useBuilder.getState(); const picked = b.picked; b.set({ picked: [], trail: [] });
      if (!picked.length) return;
      if (!b.erase && picked.length < 2) { st.toast("Arrastra sobre dos o más regiones para unirlas (Alt = borrar).", "info"); return; }
      const ids = b.ids; let created: string[] = [];
      st.commit(b.erase ? "Constructor: borrar regiones" : "Constructor: unir regiones", (doc1) => {
        const prepared = ids.reduce((acc, id) => shapeToPath(acc, id), doc1);
        const r = applyShapeBuilder(prepared, ids, b.erase ? [] : [picked], b.erase ? picked : []); created = r.created; return r.doc;
      });
      selectIds(created);
    }
    else if (d.kind === "rotate") st.endPreview("Girar");
    else if (d.kind === "gridpoint") st.endPreview(d.target.kind === "mesh" ? "Mover punto de malla" : "Mover envoltura");
    else if (d.kind === "nodes") { if (d.moved) st.endPreview("Mover nodos"); }
    else if (d.kind === "handle") st.endPreview("Editar curva");
    else if (d.kind === "shape") {
      const l = st.doc!.layers.find((x) => x.id === d.id) as PathLayer | undefined;
      const b = l && boundsOf(l.subpaths);
      if (l && b && b.width < 3 && b.height < 3) { // clic sin arrastrar: tamaño por defecto centrado
        const sz = vs.shape === "line" ? 0 : 120;
        const nl = newShapeFromDrag(vs.shape, d.x0 - sz / 2, d.y0 - sz / 2, d.x0 + (vs.shape === "line" ? 160 : sz / 2), d.y0 + (vs.shape === "line" ? 0 : sz / 2), {}, vs.shapeOpts);
        st.preview((doc1) => ({ ...doc1, layers: doc1.layers.map((x) => (x.id === d.id ? { ...x, x: nl.x, y: nl.y, subpaths: nl.subpaths } : x)) }));
      }
      st.endPreview(`Forma`);
    } else if (d.kind === "marquee") {
      const box: Box = { x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), width: Math.abs(p.x - d.start.x), height: Math.abs(p.y - d.start.y) };
      setMarquee(null);
      if (box.width < 2 && box.height < 2) return;
      if (tool === "direct") {
        const refs: NodeRef[] = [];
        for (const l of pathLayers(st.doc!, vs.sel)) l.subpaths.forEach((sp, si) => sp.nodes.forEach((n, i) => {
          const q = abs(l, n); if (q.x >= box.x && q.x <= box.x + box.width && q.y >= box.y && q.y <= box.y + box.height) refs.push({ layerId: l.id, sub: si, idx: i });
        }));
        vs.setNodes(refs);
      } else {
        const hit = st.doc!.layers.filter((l) => l.visible && !l.locked).filter((l) => {
          const b = boxOf(l); return b.x < box.x + box.width && b.x + b.width > box.x && b.y < box.y + box.height && b.y + b.height > box.y;
        }).map((l) => l.id);
        selectIds([...new Set([...d.base, ...expandGroups(st.doc!, hit)])]);
      }
    } else if (d.kind === "artboard-new") {
      setGhost(null);
      const w = Math.abs(p.x - d.start.x), h = Math.abs(p.y - d.start.y);
      const rect = w < 8 || h < 8
        ? { x: d.start.x - 200, y: d.start.y - 150, width: 400, height: 300 }
        : { x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), width: w, height: h };
      let created = "";
      st.commit("Nueva mesa", (doc1) => { const r = addArtboard(doc1, rect); created = r.artboard.id; return r.doc; });
      vs.setArtboard(created);
    } else if (d.kind === "artboard-move") { if (d.moved) st.endPreview("Mover mesa"); }
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const st = useApp.getState(); const vs = useVector.getState(); const p = toDoc(e);
    if (tool === "pen") { finishDraft(false); return; }
    if (tool === "move" || tool === "direct") { const hit = pickLayer(st.doc!, p.x, p.y, 6 / view.zoom); const hl = hit ? st.doc!.layers.find((l) => l.id === hit) : null; if (hl?.kind === "text") { editTextByDoubleClick(hl.id, (id) => selectIds([id])); return; } }
    if (tool !== "direct") return;
    const n = nodeAt(p);
    if (n) {
      st.commit("Suavizar nodo", (d) => {
        const l = d.layers.find((x) => x.id === n.layerId) as PathLayer;
        return setSubpaths(d, l.id, l.subpaths.map((s, si) => (si === n.sub ? toggleSmooth(s, n.idx) : s)));
      });
      return;
    }
    for (const l of pathLayers(st.doc!, vs.sel)) for (let si = 0; si < l.subpaths.length; si++) {
      const c = closestOnSubpath(l.subpaths[si], p.x - l.x, p.y - l.y);
      if (c && c.dist * view.zoom <= 7) {
        st.commit("Agregar nodo", (d) => setSubpaths(d, l.id, l.subpaths.map((s, i) => (i === si ? splitSegment(s, c.seg, c.t) : s))));
        vs.setNodes([{ layerId: l.id, sub: si, idx: c.seg + 1 }]);
        return;
      }
    }
  };

  // ---- superposición (coordenadas de pantalla) ----
  const selLayers = pathLayers(doc, v.sel);
  const draft = v.draft;
  const penNext = draft && cursorPt && tool === "pen" ? { x: cursorPt.x, y: cursorPt.y } : null;
  const draftD = draft ? pathToD([{ closed: false, nodes: penNext && !drag.current ? [...draft, anchor(penNext.x, penNext.y)] : draft }]) : "";
  const docT = `translate(${view.panX} ${view.panY}) scale(${view.zoom})`;
  const toolCursor = space.current || tool === "hand" ? "grab" : tool === "zoom" ? "zoom-in" : tool === "move" || tool === "direct" ? hover : "crosshair";

  return (
    <div className="viewport vector-view" ref={viewport} style={{ cursor: toolCursor }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerLeave={() => setCursorPt(null)} onDoubleClick={onDoubleClick}>
      <canvas ref={canvas} className="vcanvas" style={{ width: "100%", height: "100%" }} />
      <div className="view-rot" style={view.rot ? { transform: `rotate(${view.rot}deg)` } : undefined}>
        <TextEditor view={view} showFrame={tool === "text" || tool === "move"} frameId={(() => { const l = v.sel.length === 1 ? doc.layers.find((x) => x.id === v.sel[0]) : null; return l?.kind === "text" ? l.id : null; })()} />
      </div>
      <div className="cm-host" style={view.rot ? { transform: `rotate(${view.rot}deg)` } : undefined}>
        <div style={{ position: "absolute", left: 0, top: 0, transformOrigin: "0 0", transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})` }}>
          <CanvasComments width={doc.width} height={doc.height} zoom={view.zoom} />
        </div>
      </div>
      <svg className="voverlay" width={size.w} height={size.h} data-testid="vector-overlay">
        <g transform={view.rot ? `rotate(${view.rot} ${size.w / 2} ${size.h / 2})` : undefined}>
        {doc.artboards.map((ab) => {
          const p = toScr({ x: ab.x, y: ab.y });
          return (
            <g key={ab.id}>
              <rect x={p.x} y={p.y} width={ab.width * view.zoom} height={ab.height * view.zoom} className={"ab-frame" + (v.artboardId === ab.id ? " on" : "")} />
              <text x={p.x} y={p.y - 7} className="ab-label">{ab.name} · {ab.width}×{ab.height}</text>
            </g>
          );
        })}
        {/* contorno de las capas seleccionadas */}
        <g transform={docT}>
          {selLayers.map((l) => <path key={l.id} d={pathToD(l.subpaths)} transform={`translate(${l.x} ${l.y})`} className="sel-outline" vectorEffect="non-scaling-stroke" />)}
          {tool === "ruler" && <MeasureOverlay zoom={view.zoom} />}
          {st_showRulers && <GuideLines guides={doc.guides ?? []} zoom={view.zoom} />}
          <SnapOverlay snap={snapper.current?.last ?? null} zoom={view.zoom} />
          {draft && <path d={draftD} className="draft-path" vectorEffect="non-scaling-stroke" />}
          {tool === "builder" && builder.regions.map((r) => {
            const on = builder.picked.includes(r.id), hov = builder.hover === r.id && !builder.picked.length;
            if (!on && !hov) return null;
            const d = r.poly.map((ring) => "M" + ring.map(([x, y]) => `${x} ${y}`).join("L") + "Z").join("");
            return <path key={r.id} d={d} fillRule="evenodd" className={"builder-region" + (on ? " picked" : "") + (builder.erase ? " erase" : "")} data-testid={on ? "builder-picked" : "builder-hover"} vectorEffect="non-scaling-stroke" />;
          })}
          {tool === "builder" && builder.trail.length > 1 && <polyline points={builder.trail.map((q) => `${q.x},${q.y}`).join(" ")} className="builder-trail" vectorEffect="non-scaling-stroke" />}
        </g>
        {tool === "move" && keyObject() && (() => {
          const l = doc.layers.find((x) => x.id === keyObject()); if (!l) return null;
          const b = boxOf(l), a = toScr(b);
          return <rect x={a.x} y={a.y} width={b.width * view.zoom} height={b.height * view.zoom} className="bbox" style={{ strokeWidth: 4 }} data-testid="key-object" />;
        })()}
        {tool === "move" && selBox && v.sel.length > 0 && (() => {
          const a = toScr(selBox), w = selBox.width * view.zoom, h = selBox.height * view.zoom;
          return (
            <g>
              <rect x={a.x} y={a.y} width={w} height={h} className="bbox" />
              <line x1={a.x + w / 2} y1={a.y} x2={a.x + w / 2} y2={a.y - 26} className="bbox" />
              <circle cx={a.x + w / 2} cy={a.y - 26} r={6} className="hnd rot" data-testid="rotate-handle" />
              {HANDLES.map((hh) => <rect key={`${hh.hx}${hh.hy}`} x={a.x + hh.hx * w - 4} y={a.y + hh.hy * h - 4} width={8} height={8} className="hnd" />)}
            </g>
          );
        })()}
        {tool === "width" && widthHandles(doc, v.sel).map((h) => {
          const c = toScr(h.c), a = toScr(h.l), b = toScr(h.r), on = widthPoint === h.index;
          return (
            <g key={`${h.layer.id}-${h.sub}-${h.index}`} data-testid="width-handle" className={on ? "width-on" : undefined}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="hline" />
              <circle cx={a.x} cy={a.y} r={on ? 5 : 4} className="hdot" data-width="l" />
              <circle cx={b.x} cy={b.y} r={on ? 5 : 4} className="hdot" data-width="r" />
              <rect x={c.x - 4} y={c.y - 4} width={8} height={8} className={"node" + (on ? " on" : "")} data-width="t" />
            </g>
          );
        })}
        {tool === "direct" && gridTargets(doc, v.sel).map((t) => (
          <g key={t.kind + t.ids.join()} data-testid={`${t.kind}-grid`}>
            {t.points.map((q, i) => {
              const c = toScr(q), right = t.points[i + 1], down = t.points[i + t.cols + 1];
              const line = (o: Pt) => { const b = toScr(o); return <line x1={c.x} y1={c.y} x2={b.x} y2={b.y} className="hline" />; };
              return (
                <g key={i}>
                  {i % (t.cols + 1) < t.cols && line(right)}
                  {down && line(down)}
                  <circle cx={c.x} cy={c.y} r={t.kind === "mesh" && v.meshPoint === i ? 7 : 5} className="hdot" data-grid-point={i} style={t.colors ? { fill: t.colors[i] } : undefined} />
                </g>
              );
            })}
          </g>
        ))}
        {tool === "direct" && selLayers.filter((l) => !envelopeOf(l)).map((l) => l.subpaths.map((sp, si) => (
          <g key={l.id + si}>
            {sp.nodes.map((n, i) => {
              const on = v.nodes.some((r) => r.layerId === l.id && r.sub === si && r.idx === i);
              const c = toScr(abs(l, n));
              const ho = { x: c.x + n.outX * view.zoom, y: c.y + n.outY * view.zoom }, hi = { x: c.x + n.inX * view.zoom, y: c.y + n.inY * view.zoom };
              return (
                <g key={i}>
                  {on && (n.outX || n.outY) ? <><line x1={c.x} y1={c.y} x2={ho.x} y2={ho.y} className="hline" /><circle cx={ho.x} cy={ho.y} r={4} className="hdot" /></> : null}
                  {on && (n.inX || n.inY) ? <><line x1={c.x} y1={c.y} x2={hi.x} y2={hi.y} className="hline" /><circle cx={hi.x} cy={hi.y} r={4} className="hdot" /></> : null}
                  <rect x={c.x - 4} y={c.y - 4} width={8} height={8} className={"node" + (on ? " on" : "")} />
                </g>
              );
            })}
          </g>
        )))}
        {draft && draft.map((n, i) => {
          const c = toScr(n); const ho = { x: c.x + n.outX * view.zoom, y: c.y + n.outY * view.zoom }, hi = { x: c.x + n.inX * view.zoom, y: c.y + n.inY * view.zoom };
          return (
            <g key={i}>
              {(n.outX || n.outY) && <><line x1={hi.x} y1={hi.y} x2={ho.x} y2={ho.y} className="hline" /><circle cx={ho.x} cy={ho.y} r={3.5} className="hdot" /><circle cx={hi.x} cy={hi.y} r={3.5} className="hdot" /></>}
              <rect x={c.x - 4} y={c.y - 4} width={8} height={8} className={"node" + (i === 0 ? " first" : " on")} />
            </g>
          );
        })}
        {marquee && (() => { const a = toScr(marquee); return <rect x={a.x} y={a.y} width={marquee.width * view.zoom} height={marquee.height * view.zoom} className="marquee" />; })()}
        {ghost && (() => { const a = toScr(ghost); return <rect x={a.x} y={a.y} width={ghost.width * view.zoom} height={ghost.height * view.zoom} className="marquee" />; })()}
        </g>
      </svg>
      <RotationChip rot={view.rot} />
      {st_showRulers && !view.rot && <Rulers zoom={view.zoom} panX={view.panX} panY={view.panY} width={doc.width} height={doc.height} free />}
      <div className="statusbar" onPointerDown={(e) => e.stopPropagation()}>
        <span>{doc.artboards.length} mesa{doc.artboards.length === 1 ? "" : "s"}</span>
        <span>{cursorPt ? `${cursorPt.x}, ${cursorPt.y}` : ""}</span>
        <span>{v.sel.length ? `${v.sel.length} seleccionado${v.sel.length === 1 ? "" : "s"}` : ""}</span>
        <span className="grow" />
        <button className="link" onClick={fit}>Ajustar</button>
        <button className="link" onClick={() => { const r = viewport.current!.getBoundingClientRect(); zoomAt(1 / view.zoom, r.width / 2, r.height / 2); }}>100%</button>
        <button className="link" onClick={() => { const r = viewport.current!.getBoundingClientRect(); zoomAt(1 / 1.25, r.width / 2, r.height / 2); }}>−</button>
        <b>{Math.round(view.zoom * 100)}%</b>
        <button className="link" onClick={() => { const r = viewport.current!.getBoundingClientRect(); zoomAt(1.25, r.width / 2, r.height / 2); }}>+</button>
      </div>
      {tool === "pen" && draft && (
        <div className="crop-actions" onPointerDown={(e) => e.stopPropagation()}>
          <button className="btn primary" onClick={() => finishDraft(false)}>Terminar trazado ↵</button>
          {draft.length >= 3 && <button className="btn" onClick={() => finishDraft(true)}>Cerrar forma</button>}
          <button className="btn" onClick={() => useVector.getState().setDraft(null)}>Cancelar</button>
        </div>
      )}
    </div>
  );
}

