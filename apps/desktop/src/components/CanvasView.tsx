import { useCallback, useEffect, useRef, useState } from "react";
import {
  addAsset, addLayer, newShapeLayer, newTextLayer, normalizeRect, updateLayer, cropDocument,
  type RasterLayer,
} from "@estudio/document";
import { useApp, type Rect } from "../store";
import { record } from "../perf";
import { commitVersion, paintState } from "../raster";
import { bucketFill, eyedrop, paintGradient } from "../photoTools";
import { applyShape, currentMask, lassoSelect, marqueeMask, maskInto, modeFromEvent, setMask, wandSelect } from "../selectionOps";
import { maskIsEmpty, type Mask, type MaskMode } from "@estudio/document";
import {
  createCanvas, ensureAssets, getBitmap, layerBounds, onBitmapLoaded, pickLayer, renderDocument,
} from "../render";

type Drag =
  | { kind: "pan"; sx: number; sy: number; px: number; py: number }
  | { kind: "move"; id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean }
  | { kind: "marquee"; x0: number; y0: number; base: Mask | null; mode: MaskMode }
  | { kind: "lasso"; pts: { x: number; y: number }[]; base: Mask | null; mode: MaskMode }
  | { kind: "crop"; x0: number; y0: number }
  | { kind: "gradient"; layerId: string; base: HTMLCanvasElement | null; work: HTMLCanvasElement; parentAsset: string | null; p0: { x: number; y: number }; moved: boolean }
  | { kind: "shape"; id: string; x0: number; y0: number }
  | { kind: "paint"; layerId: string; erase: boolean; stroke: HTMLCanvasElement; base: HTMLCanvasElement | null; work: HTMLCanvasElement; parentAsset: string | null; dirty: Rect | null; last: { x: number; y: number } };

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


const RATIOS: Record<string, number | null> = { free: null, "1:1": 1, "4:5": 4 / 5, "16:9": 16 / 9, "9:16": 9 / 16 };

export function CanvasView() {
  const s = useApp();
  const { doc, workspace, wsUi } = s;
  const ui = wsUi[workspace];
  const tool = ui.tool, view = ui.view;
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const live = useRef(new Map<string, HTMLCanvasElement>());
  const space = useRef(false);
  const [, force] = useState(0);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const raf = useRef(0);

  const pendingDirty = useRef<Rect | null>(null);
  const fullRedraw = useRef(true);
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
      renderDocument(c.getContext("2d")!, st.doc, { live: live.current, transparent: false, clip });
    });
  }, []);

  useEffect(() => { if (doc) void ensureAssets(doc).then(() => draw()); draw(); }, [doc, draw]);
  useEffect(() => onBitmapLoaded(() => draw()), [draw]);

  // Ajustar a la ventana
  const fit = useCallback(() => {
    const vp = viewport.current; const d = useApp.getState().doc;
    if (!vp || !d) return;
    const zoom = Math.min((vp.clientWidth - 80) / d.width, (vp.clientHeight - 128) / d.height, 1);
    useApp.getState().setView({ zoom, panX: (vp.clientWidth - d.width * zoom) / 2, panY: (vp.clientHeight - 48 - d.height * zoom) / 2, fitted: true });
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
    const r = viewport.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.panX) / view.zoom, y: (e.clientY - r.top - view.panY) / view.zoom };
  };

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
      const r = vp.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        const f = Math.exp(-e.deltaY * 0.01);
        const z = Math.min(32, Math.max(0.02, v.zoom * f)); const k = z / v.zoom;
        const cx = e.clientX - r.left, cy = e.clientY - r.top;
        st.setView({ zoom: z, panX: cx - (cx - v.panX) * k, panY: cy - (cy - v.panY) * k, fitted: false });
      } else st.setView({ panX: v.panX - e.deltaX, panY: v.panY - e.deltaY, fitted: false });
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
    if (!l || l.kind !== "raster") { const id = st.addPaintLayer(); l = useApp.getState().doc!.layers.find((x) => x.id === id); }
    return (l as RasterLayer) ?? null;
  };

  const stamp = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, hard: number, color: string) => {
    const r = size / 2;
    if (hard >= 99) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); return; }
    const g = ctx.createRadialGradient(x, y, r * (hard / 100), x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, withAlpha(color, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  };

  const paintTo = (d: Extract<Drag, { kind: "paint" }>, lx: number, ly: number) => {
    const t0 = performance.now();
    const st = useApp.getState(); const o = st.options;
    const size = d.erase ? o.eraserSize : o.brushSize;
    const hard = d.erase ? 80 : o.brushHardness;
    const sctx = d.stroke.getContext("2d")!;
    const dx = lx - d.last.x, dy = ly - d.last.y; const dist = Math.hypot(dx, dy);
    const step = Math.max(1, size * 0.12); const n = Math.max(1, Math.ceil(dist / step));
    for (let i = 1; i <= n; i++) stamp(sctx, d.last.x + (dx * i) / n, d.last.y + (dy * i) / n, size, hard, d.erase ? "#000" : st.fg);
    // Zona tocada por este movimiento (segmento + radio del pincel), limitada a la capa.
    const pad = Math.ceil(size / 2) + 2;
    const W = d.work.width, H = d.work.height;
    const x0 = Math.max(0, Math.floor(Math.min(d.last.x, lx) - pad)), y0 = Math.max(0, Math.floor(Math.min(d.last.y, ly) - pad));
    const x1 = Math.min(W, Math.ceil(Math.max(d.last.x, lx) + pad)), y1 = Math.min(H, Math.ceil(Math.max(d.last.y, ly) + pad));
    d.last = { x: lx, y: ly };
    if (x1 > x0 && y1 > y0) {
      const r = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
      d.dirty = union(d.dirty, r);
      const w = d.work.getContext("2d")!;
      const layer = st.doc!.layers.find((l) => l.id === d.layerId)!;
      w.save(); w.globalCompositeOperation = "source-over"; w.globalAlpha = 1;
      w.beginPath(); w.rect(r.x, r.y, r.width, r.height); w.clip();
      w.clearRect(r.x, r.y, r.width, r.height);
      if (d.base) w.drawImage(d.base, 0, 0, W, H);
      const sel = st.selection, sm = st.selMask;
      if (sel && !sm) { w.beginPath(); w.rect(sel.x - layer.x, sel.y - layer.y, sel.width, sel.height); w.clip(); }
      w.globalAlpha = o.brushOpacity / 100;
      if (d.erase) w.globalCompositeOperation = "destination-out";
      if (sm) {
        // Selección con forma: el trazo de esta zona se recorta con la máscara antes de componerse.
        const tmp = createCanvas(r.width, r.height); const tctx = tmp.getContext("2d")!;
        tctx.drawImage(d.stroke, r.x, r.y, r.width, r.height, 0, 0, r.width, r.height);
        maskInto(tctx, sm, layer.x + r.x, layer.y + r.y);
        w.drawImage(tmp, r.x, r.y); tmp.width = 0;
      } else w.drawImage(d.stroke, 0, 0);
      w.restore();
      live.current.set(d.layerId, d.work);
      draw({ x: layer.x + r.x, y: layer.y + r.y, width: r.width, height: r.height });
    }
    record("stroke:move", performance.now() - t0);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 1 || (e.button === 0 && (space.current || tool === "hand"))) {
      drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, px: view.panX, py: view.panY };
      (e.target as Element).setPointerCapture(e.pointerId); return;
    }
    if (e.button !== 0) return;
    const p = toDoc(e); const st = useApp.getState(); const o = st.options;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);

    if (tool === "zoom") {
      const r = viewport.current!.getBoundingClientRect();
      zoomAt(e.altKey ? 1 / 1.5 : 1.5, e.clientX - r.left, e.clientY - r.top); return;
    }
    if (tool === "move") {
      let id = st.activeLayerId;
      if (o.autoSelect || !id) { const hit = pickLayer(st.doc!, p.x, p.y); if (hit) { id = hit; st.setActive(hit); } }
      const l = st.doc!.layers.find((x) => x.id === id);
      if (!l) return;
      if (l.locked) { st.toast("La capa está bloqueada.", "error"); return; }
      drag.current = { kind: "move", id: l.id, sx: p.x, sy: p.y, ox: l.x, oy: l.y, moved: false };
    } else if (tool === "marquee") {
      const mode = modeFromEvent(e);
      drag.current = { kind: "marquee", x0: p.x, y0: p.y, base: mode === "replace" ? null : currentMask(), mode };
      if (mode === "replace") st.setSelection(null);
    } else if (tool === "lasso") {
      const mode = modeFromEvent(e);
      drag.current = { kind: "lasso", pts: [{ x: p.x, y: p.y }], base: mode === "replace" ? null : currentMask(), mode };
      if (mode === "replace") st.setSelection(null);
    } else if (tool === "wand") {
      if (canvas.current) wandSelect(canvas.current, p.x, p.y, modeFromEvent(e));
    } else if (tool === "crop") { drag.current = { kind: "crop", x0: p.x, y0: p.y }; st.setCropRect({ x: p.x, y: p.y, width: 0, height: 0 }); }
    else if (tool === "brush" || tool === "eraser") {
      const layer = ensureRaster(); if (!layer) return;
      const tDown = performance.now();
      const base = getBitmap(layer.assetId) ?? null; // versión anterior: inmutable, no se copia
      const work = createCanvas(layer.width, layer.height);
      if (base) work.getContext("2d")!.drawImage(base, 0, 0, layer.width, layer.height);
      paintState.active = true;
      const d: Extract<Drag, { kind: "paint" }> = { kind: "paint", layerId: layer.id, erase: tool === "eraser",
        stroke: takeStrokeCanvas(layer.width, layer.height), base, work, parentAsset: layer.assetId, dirty: null, last: { x: p.x - layer.x, y: p.y - layer.y } };
      drag.current = d; paintTo(d, p.x - layer.x, p.y - layer.y);
      record("stroke:down", performance.now() - tDown);
    } else if (tool === "eyedropper") {
      if (canvas.current) eyedrop(canvas.current, p.x, p.y, e.altKey);
    } else if (tool === "bucket") {
      const layer = ensureRaster(); if (layer) bucketFill(layer, p.x, p.y);
    } else if (tool === "gradient") {
      const layer = ensureRaster(); if (!layer) return;
      const base = getBitmap(layer.assetId) ?? null;
      const work = createCanvas(layer.width, layer.height);
      paintState.active = true;
      drag.current = { kind: "gradient", layerId: layer.id, base, work, parentAsset: layer.assetId, p0: { x: p.x - layer.x, y: p.y - layer.y }, moved: false };
    } else if (tool === "text") {
      const l = newTextLayer({ x: Math.round(p.x), y: Math.round(p.y), text: "Escribe aquí", color: st.fg,
        fontFamily: o.fontFamily, fontSize: o.fontSize, bold: o.bold, italic: o.italic });
      st.commit("Texto", (d) => addLayer(d, l, st.activeLayerId));
      useApp.setState({ activeLayerId: l.id, focusTextTick: st.focusTextTick + 1 });
      st.setTool("move");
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
    const d = drag.current; if (!d) return;
    const st = useApp.getState();
    if (d.kind === "pan") st.setView({ panX: d.px + e.clientX - d.sx, panY: d.py + e.clientY - d.sy, fitted: false });
    else if (d.kind === "move") {
      const nx = Math.round(d.ox + p.x - d.sx), ny = Math.round(d.oy + p.y - d.sy);
      if (nx !== d.ox || ny !== d.oy) d.moved = true;
      st.preview((doc0) => updateLayer(doc0, d.id, { x: nx, y: ny }));
    } else if (d.kind === "marquee") {
      const r = normalizeRect(d.x0, d.y0, p.x, p.y);
      const shape = st.options.marqueeShape;
      if (d.mode === "replace" && shape === "rect") {
        const cr = clampRect(r, st.doc!.width, st.doc!.height);
        st.setSelection(cr.width > 1 && cr.height > 1 ? cr : null);
      } else if (r.width > 1 && r.height > 1) applyShape(d.base, marqueeMask(shape, r, st.doc!.width, st.doc!.height), d.mode);
    } else if (d.kind === "lasso") {
      d.pts.push({ x: p.x, y: p.y }); force((n) => n + 1);
    } else if (d.kind === "crop") {
      let r = normalizeRect(d.x0, d.y0, p.x, p.y);
      const ratio = RATIOS[st.options.cropRatio];
      if (ratio) { const w = Math.abs(p.x - d.x0), h = w / ratio; r = normalizeRect(d.x0, d.y0, d.x0 + (p.x < d.x0 ? -w : w), d.y0 + (p.y < d.y0 ? -h : h)); }
      st.setCropRect(r);
    } else if (d.kind === "shape") {
      let w = p.x - d.x0, h = p.y - d.y0;
      const lay = st.doc!.layers.find((l) => l.id === d.id);
      if (e.shiftKey && lay && (lay as any).shape !== "line") { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
      st.preview((doc0) => updateLayer(doc0, d.id, { width: Math.round(w) || 1, height: Math.round(h) || 1 } as any));
    } else if (d.kind === "paint") {
      const l = st.doc!.layers.find((x) => x.id === d.layerId)!;
      paintTo(d, p.x - l.x, p.y - l.y);
    } else if (d.kind === "gradient") {
      const l = st.doc!.layers.find((x) => x.id === d.layerId) as RasterLayer;
      const p1 = { x: p.x - l.x, y: p.y - l.y };
      if (!d.moved && Math.hypot(p1.x - d.p0.x, p1.y - d.p0.y) < 3) return;
      d.moved = true;
      paintGradient(d.work, d.base, l, d.p0, p1);
      live.current.set(d.layerId, d.work);
      draw({ x: l.x, y: l.y, width: l.width, height: l.height });
    }
  };

  const onPointerUp = () => {
    const d = drag.current; drag.current = null; if (!d) return;
    const st = useApp.getState();
    if (d.kind === "move") { if (d.moved) st.endPreview("Mover"); }
    else if (d.kind === "shape") {
      const lay = st.doc!.layers.find((l) => l.id === d.id) as any;
      if (lay && Math.abs(lay.width) < 3 && Math.abs(lay.height) < 3) st.patchLayer(d.id, { width: 240, height: lay.shape === "line" ? 0 : 160 } as any, "Forma", true);
      st.endPreview("Forma");
    } else if (d.kind === "paint") {
      const tUp = performance.now();
      const layer = st.doc!.layers.find((l) => l.id === d.layerId) as RasterLayer;
      live.current.delete(d.layerId);
      paintState.active = false;
      giveStrokeCanvas(d.stroke, d.dirty);
      if (d.dirty) {
        // Sin PNG completo: solo el parche de la zona tocada. El PNG se genera al guardar (materializeSources).
        const asset = commitVersion(d.parentAsset, d.work, d.dirty);
        st.commit(d.erase ? "Borrador" : "Pincel", (doc0) => updateLayer(addAsset(doc0, asset), layer.id, { assetId: asset.id } as any));
      }
      draw();
      record("stroke:up", performance.now() - tUp);
    } else if (d.kind === "lasso") {
      if (d.pts.length > 2) lassoSelect(d.base, d.pts, d.mode); else if (d.mode === "replace") setMask(null);
      force((n) => n + 1);
    } else if (d.kind === "gradient") {
      live.current.delete(d.layerId); paintState.active = false;
      if (d.moved) {
        const asset = commitVersion(d.parentAsset, d.work, { x: 0, y: 0, width: d.work.width, height: d.work.height });
        st.commit("Degradado", (doc0) => updateLayer(addAsset(doc0, asset), d.layerId, { assetId: asset.id } as any));
      }
      draw();
    } else if (d.kind === "crop") {
      const r = st.cropRect; if (!r || r.width < 4 || r.height < 4) st.setCropRect(null);
    }
  };

  const applyCrop = () => {
    const st = useApp.getState(); const r = st.cropRect; if (!r || !st.doc) return;
    const cr = clampRect(r, st.doc.width, st.doc.height);
    if (cr.width < 2 || cr.height < 2) return;
    st.commit("Recortar", (d) => cropDocument(d, cr));
    st.setCropRect(null); st.setView({ fitted: true }); st.setTool("move");
  };
  (window as any).__applyCrop = applyCrop;

  const sel = s.selection, crop = s.cropRect;
  const activeLayer = doc.layers.find((l) => l.id === s.activeLayerId);
  const ab = activeLayer && tool === "move" ? layerBounds(activeLayer) : null;
  const toolCursor = space.current || tool === "hand" ? "grab" : tool === "zoom" ? "zoom-in" : tool === "move" ? "default" : tool === "text" ? "text" : "crosshair";

  return (
    <div className="viewport" ref={viewport} style={{ cursor: toolCursor }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerLeave={() => setCursor(null)}
      onDoubleClick={() => { if (tool === "move" && activeLayer?.kind === "text") useApp.setState({ focusTextTick: s.focusTextTick + 1 }); }}>
      <div className="stage" style={{ width: doc.width, height: doc.height, transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})` }}>
        <div className="checker" />
        <canvas ref={canvas} width={doc.width} height={doc.height} />
        {s.selMask && <SelectionShape mask={s.selMask} />}
        <svg className="overlay" width={doc.width} height={doc.height} viewBox={`0 0 ${doc.width} ${doc.height}`} style={{ overflow: "visible" }}>
          {ab && <rect x={ab.x} y={ab.y} width={ab.width} height={ab.height} className="bounds" vectorEffect="non-scaling-stroke" />}
          {sel && !s.selMask && <rect x={sel.x} y={sel.y} width={sel.width} height={sel.height} className="ants" vectorEffect="non-scaling-stroke" />}
          {drag.current?.kind === "lasso" && <polyline points={drag.current.pts.map((q) => `${q.x},${q.y}`).join(" ")} className="ants" vectorEffect="non-scaling-stroke" />}
          {crop && (
            <g>
              <path fillRule="evenodd" className="crop-dim"
                d={`M-5000 -5000H${doc.width + 5000}V${doc.height + 5000}H-5000Z M${crop.x} ${crop.y}h${crop.width}v${crop.height}h${-crop.width}Z`} />
              <rect x={crop.x} y={crop.y} width={crop.width} height={crop.height} className="crop-box" vectorEffect="non-scaling-stroke" />
            </g>
          )}
        </svg>
      </div>
      <div className="statusbar">
        <span>{doc.width} × {doc.height} px</span>
        <span>{cursor ? `${cursor.x}, ${cursor.y}` : ""}</span>
        <span className="grow" />
        <button className="link" onClick={fit}>Ajustar</button>
        <button className="link" onClick={() => { const r = viewport.current!.getBoundingClientRect(); zoomAt(1 / view.zoom, r.width / 2, r.height / 2); }}>100%</button>
        <button className="link" onClick={() => { const r = viewport.current!.getBoundingClientRect(); zoomAt(1 / 1.25, r.width / 2, r.height / 2); }}>−</button>
        <b>{Math.round(view.zoom * 100)}%</b>
        <button className="link" onClick={() => { const r = viewport.current!.getBoundingClientRect(); zoomAt(1.25, r.width / 2, r.height / 2); }}>+</button>
      </div>
      {tool === "crop" && crop && crop.width > 3 && (
        <div className="crop-actions" onPointerDown={(e) => e.stopPropagation()}>
          <button className="btn primary" onClick={applyCrop}>Aplicar recorte ↵</button>
          <button className="btn" onClick={() => s.setCropRect(null)}>Cancelar</button>
        </div>
      )}
      {void force}
    </div>
  );
}

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
}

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
