import { CanvasComments } from "../review/surfaces";
import { pixelRatio } from "../uiScale";
import { useSidewaysWheel } from "../wheel";
import { createSnapper, docTargets, snapDrag, visualBounds, type Snapper } from "../snapping";
import { SnapOverlay } from "./SnapOverlay";
import { Rulers, GuideLines } from "./Rulers";
import { guideTargets } from "@estudio/document";
import { endGuideDrag, guideDragFromTarget, moveGuideDrag, type GuideDrag } from "../guideDrag";
import { unionRects, type SnapRect } from "@estudio/document";
import { snap45 } from "../dragMods";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTouchNav, type NavAdapter } from "../touch/touchNav";
import { useTouchGestures } from "../touch/gestures";
import { openCtxAt } from "../touch/ctxMenu";
import {
  applyMatrix, invertMatrix, motionPath, numAt, resolveFrame, solveRig, type Layer, type Matrix, type Resolved,
} from "@estudio/document";
import { useApp } from "../store";
import { ensureAssets, layerBounds, onBitmapLoaded, pickLayer } from "../render";
import { renderMotionFrame, renderOnion } from "../motion/motionRender";
import { compOf, setProps, useMotion } from "../motion/motionStore";
import { Icon } from "./Icon";
import { RigOverlay } from "./MotionRig";

type Drag =
  | { kind: "move"; id: string; p0: { x: number; y: number }; x0: number; y0: number; inv: Matrix | null; snap: Snapper | null }
  | { kind: "scale"; id: string; ad: { x: number; y: number }; d0: number; sx0: number; sy0: number }
  | { kind: "rotate"; id: string; ad: { x: number; y: number }; a0: number; r0: number }
  | { kind: "anchor"; id: string; inv: Matrix | null; dx: number; dy: number; cx: number; cy: number }
  | GuideDrag;

const linearInv = (m: Matrix | null): Matrix | null => (m ? [m[0], m[1], m[2], m[3], 0, 0] : null);

export function MotionCanvas() {
  const doc = useApp((s) => s.doc)!;
  const activeId = useApp((s) => s.activeLayerId);
  const setActive = useApp((s) => s.setActive);
  const t = useMotion((s) => s.t);
  const zoomSetting = useMotion((s) => s.zoom);
  const onion = useMotion((s) => s.onion);
  const playing = useMotion((s) => s.playing);
  const rigMode = useMotion((s) => s.rigMode);
  const comp = compOf(doc)!;

  const wrapRef = useRef<HTMLDivElement>(null);
  useSidewaysWheel(wrapRef);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = wrapRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const fit = Math.max(0.02, Math.min((size.w - 56) / doc.width, (size.h - 56) / doc.height));
  const zoom = zoomSetting === "fit" ? fit : zoomSetting;
  // Gestos táctiles: un dedo desplaza (con «mover la vista»), dos dedos hacen zoom y desplazan; el lienzo se desplaza con su barra.
  const zoomNow = useRef(zoom); zoomNow.current = zoom;
  const adapter = useMemo<NavAdapter>(() => ({
    get: () => ({ zoom: zoomNow.current, panX: -(wrapRef.current?.scrollLeft ?? 0), panY: -(wrapRef.current?.scrollTop ?? 0) }),
    set: (v) => {
      const el = wrapRef.current; if (!el) return;
      const z = Math.min(8, Math.max(0.05, v.zoom));
      const apply = () => { el.scrollLeft = -v.panX; el.scrollTop = -v.panY; };
      if (Math.abs(z - zoomNow.current) > 1e-6) { zoomNow.current = z; useMotion.getState().setZoom(+z.toFixed(4)); requestAnimationFrame(apply); } else apply();
    },
    onTap: (n) => { const s = useApp.getState(); if (n === 2) s.undo(); else if (n === 3) s.redo(); },
  }), []);
  useTouchNav(wrapRef, adapter);
  useTouchGestures(wrapRef, useMemo(() => ({ through: () => true, onLong: (x: number, y: number) => openCtxAt(x, y), onDouble: () => useMotion.getState().setZoom("fit") }), []));
  const dpr = typeof window !== "undefined" ? Math.min(2, pixelRatio()) : 1;
  const bs = Math.min(1, 2200 / Math.max(doc.width, doc.height), Math.max(0.15, zoom * dpr));
  const pw = Math.max(1, Math.round(doc.width * bs)), ph = Math.max(1, Math.round(doc.height * bs));

  const res = useMemo(() => resolveFrame(doc, comp, t, layerBounds), [doc, comp, t]);

  useEffect(() => {
    const draw = () => {
      const c = cvRef.current; if (!c) return;
      if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
      const ctx = c.getContext("2d")!;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, pw, ph);
      ctx.setTransform(pw / doc.width, 0, 0, ph / doc.height, 0, 0);
      renderMotionFrame(ctx, doc, comp, t, { transparent: true });
      if (onion.on && !playing) { ctx.setTransform(1, 0, 0, 1, 0, 0); renderOnion(ctx, doc, comp, t, onion, activeId); }
    };
    void ensureAssets(doc).then(draw); draw();
    return onBitmapLoaded(draw);
  }, [doc, comp, t, pw, ph, onion, playing, activeId]);

  const toDoc = (e: { clientX: number; clientY: number }) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * doc.width, y: ((e.clientY - r.top) / r.height) * doc.height };
  };
  /** Matriz del espacio en el que se mueve una capa: su principal y, si está pegada a un hueso, el giro de este. */
  const parentMatrix = (id: string): Matrix | null => {
    const pid = comp.anims[id]?.parentId; const parent = pid ? res.get(pid)?.matrix ?? null : null;
    const bind = comp.rig?.binds[id];
    const bone = bind?.mode === "rigid" ? solveRig(comp, t).bones.get(bind.boneId) : undefined;
    // Con principal, se toma su matriz sin el hueso: basta para arrastrar.
    return bone && !parent ? bone.matrix : parent;
  };

  /** Caja recta de una capa en el fotograma actual. */
  const frameBox = (id: string): SnapRect | null => {
    const l = doc.layers.find((x) => x.id === id); const r = res.get(id);
    const b = l && r && r.visible && r.opacity > 0 ? visualBounds(l) : null;
    if (!b) return null;
    return unionRects([[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]].map(([x, y]) => ({ ...applyMatrix(r!.matrix, x, y), width: 0, height: 0 })));
  };

  const startDragOnLayer = (id: string, p: { x: number; y: number }) => {
    const a = comp.anims[id];
    if (a?.pathLayerId) { useApp.getState().toast("Esta capa sigue un trazado: anima el recorrido en la línea de tiempo.", "info"); return; }
    // Blancos del imán: el lienzo y la caja de las demás capas tal como se ven en este fotograma.
    const box = frameBox(id);
    const others = doc.layers.flatMap((l) => (l.id === id ? [] : frameBox(l.id) ?? []));
    const targets = docTargets({ ...doc, layers: [], artboards: [] }, new Set());
    const snap = box ? createSnapper(box, { ...targets, ...(targets.canvas ? { objects: others } : {}) }) : null;
    drag.current = { kind: "move", id, p0: p, x0: numAt(a, "x", t), y0: numAt(a, "y", t), inv: invertMatrix(linearInv(parentMatrix(id)) ?? [1, 0, 0, 1, 0, 0]), snap };
  };

  const showRulers = useApp((a) => a.showRulers);
  /** Arrastre desde una regla o una guía existente. */
  const onGuideDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const g = guideDragFromTarget(e.target, toDoc(e), false, guideTargets([{ x: 0, y: 0, width: doc.width, height: doc.height }]), zoom); if (!g) return;
    e.stopPropagation(); svgRef.current?.setPointerCapture(e.pointerId); drag.current = g;
  };
  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const p = toDoc(e);
    if (showRulers && ((e.target as SVGElement).dataset?.guide)) { onGuideDown(e); return; }
    let hit: string | null = null;
    for (let i = doc.layers.length - 1; i >= 0 && !hit; i--) {
      const l = doc.layers[i]; const r = res.get(l.id);
      if (!r || !r.visible || l.locked || r.opacity <= 0) continue;
      const inv = invertMatrix(r.matrix); if (!inv) continue;
      const q = applyMatrix(inv, p.x, p.y);
      if (pickLayer({ ...doc, layers: [l] }, q.x, q.y, 6 / zoom) ) hit = l.id;
    }
    setActive(hit);
    if (hit) { (e.currentTarget as Element).setPointerCapture(e.pointerId); startDragOnLayer(hit, p); }
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const p = toDoc(e);
    if (d.kind === "guide") { const raw = d.axis === "x" ? p.x : p.y; moveGuideDrag(d, p, raw < 0 || raw > (d.axis === "x" ? doc.width : doc.height)); return; }
    if (d.kind === "move") {
      let dx = p.x - d.p0.x, dy = p.y - d.p0.y;
      if (e.shiftKey) [dx, dy] = snap45(dx, dy);
      // El imán trabaja en el lienzo; después se pasa al espacio del padre.
      if (d.snap) ({ dx, dy } = snapDrag(d.snap, dx, dy, zoom, e, e.shiftKey ? { x: dx !== 0, y: dy !== 0 } : undefined));
      const q = d.inv ? { x: d.inv[0] * dx + d.inv[2] * dy, y: d.inv[1] * dx + d.inv[3] * dy } : { x: dx, y: dy };
      const nx = d.x0 + q.x, ny = d.y0 + q.y;
      setProps(d.id, [["x", Math.round(nx)], ["y", Math.round(ny)]], "Mover", true);
    } else if (d.kind === "scale") {
      const f = Math.max(0.01, Math.hypot(p.x - d.ad.x, p.y - d.ad.y) / d.d0);
      setProps(d.id, [["scaleX", Math.round(d.sx0 * f)], ["scaleY", Math.round(d.sy0 * f)]], "Escalar", true);
    } else if (d.kind === "rotate") {
      let rot = d.r0 + ((Math.atan2(p.y - d.ad.y, p.x - d.ad.x) - d.a0) * 180) / Math.PI;
      if (e.shiftKey) rot = Math.round(rot / 15) * 15;
      setProps(d.id, [["rotation", Math.round(rot)]], "Girar", true);
    } else if (d.kind === "anchor") {
      const lp = d.inv ? applyMatrix(d.inv, p.x, p.y) : p;
      setProps(d.id, [["anchorX", Math.round(lp.x - d.dx - d.cx)], ["anchorY", Math.round(lp.y - d.dy - d.cy)]], "Punto de ancla", true);
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null;
    if (d && d.kind === "guide") { (e.currentTarget as Element).releasePointerCapture?.(e.pointerId); endGuideDrag(d); return; }
    if (d) { (e.currentTarget as Element).releasePointerCapture?.(e.pointerId); useApp.getState().endPreview(d.kind === "move" ? "Mover" : d.kind === "scale" ? "Escalar" : d.kind === "rotate" ? "Girar" : "Punto de ancla"); }
  };

  // --- Superposición de la capa activa ---
  const sel: Layer | undefined = doc.layers.find((l) => l.id === activeId);
  const r: Resolved | undefined = sel ? res.get(sel.id) : undefined;
  const handlePx = 1 / zoom; // 1 px de pantalla en unidades de documento
  let overlay: React.ReactNode = null;
  if (sel && r && r.visible && rigMode === "off") {
    const b = layerBounds(sel); const M = r.matrix;
    const corners = [[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]].map(([x, y]) => applyMatrix(M, x, y));
    const ad = applyMatrix(M, r.anchor.x, r.anchor.y);
    const topMid = { x: (corners[0].x + corners[1].x) / 2, y: (corners[0].y + corners[1].y) / 2 };
    const cen = applyMatrix(M, r.center.x, r.center.y);
    const dir = { x: topMid.x - cen.x, y: topMid.y - cen.y }; const dl = Math.hypot(dir.x, dir.y) || 1;
    const rot = { x: topMid.x + (dir.x / dl) * 28 * handlePx, y: topMid.y + (dir.y / dl) * 28 * handlePx };
    const path = motionPath(doc, comp, sel.id, layerBounds, 80);
    const a = comp.anims[sel.id];
    const keyTimes = Array.from(new Set([...(a?.tracks.x ?? []), ...(a?.tracks.y ?? []), ...(a?.tracks.pathT ?? [])].map((k) => k.t)));
    const keyPts = keyTimes.map((kt) => { const rr = resolveFrame(doc, comp, kt, layerBounds).get(sel.id)!; return applyMatrix(rr.matrix, rr.center.x, rr.center.y); });
    const hs = 5 * handlePx;
    const begin = (kind: "scale" | "rotate" | "anchor") => (e: React.PointerEvent) => {
      e.stopPropagation(); if (e.button !== 0) return;
      (svgRef.current as Element).setPointerCapture(e.pointerId);
      const p = toDoc(e);
      if (kind === "scale") drag.current = { kind, id: sel.id, ad, d0: Math.max(1, Math.hypot(p.x - ad.x, p.y - ad.y)), sx0: numAt(a, "scaleX", t), sy0: numAt(a, "scaleY", t) };
      else if (kind === "rotate") drag.current = { kind, id: sel.id, ad, a0: Math.atan2(p.y - ad.y, p.x - ad.x), r0: numAt(a, "rotation", t) };
      else drag.current = { kind, id: sel.id, inv: invertMatrix(parentMatrix(sel.id) ?? [1, 0, 0, 1, 0, 0]), dx: numAt(a, "x", t), dy: numAt(a, "y", t), cx: r.center.x, cy: r.center.y };
    };
    overlay = (
      <g className="mo-overlay">
        {path.length > 1 && <polyline className="mo-path" points={path.map((p) => `${p.x},${p.y}`).join(" ")} strokeWidth={1.5 * handlePx} strokeDasharray={`${5 * handlePx} ${4 * handlePx}`} />}
        {keyPts.map((p, i) => <circle key={i} className="mo-keypt" cx={p.x} cy={p.y} r={3.5 * handlePx} />)}
        <polygon className="mo-box" points={corners.map((c) => `${c.x},${c.y}`).join(" ")} strokeWidth={1.5 * handlePx} />
        <line className="mo-box" x1={topMid.x} y1={topMid.y} x2={rot.x} y2={rot.y} strokeWidth={1.5 * handlePx} />
        {corners.map((c, i) => <rect key={i} className="mo-handle" data-handle="scale" x={c.x - hs} y={c.y - hs} width={hs * 2} height={hs * 2} strokeWidth={1.5 * handlePx} onPointerDown={begin("scale")} />)}
        <circle className="mo-handle round" data-handle="rotate" cx={rot.x} cy={rot.y} r={hs * 1.2} strokeWidth={1.5 * handlePx} onPointerDown={begin("rotate")} />
        <g data-handle="anchor" className="mo-anchor" onPointerDown={begin("anchor")}>
          <circle cx={ad.x} cy={ad.y} r={7 * handlePx} className="mo-anchor-ring" strokeWidth={1.5 * handlePx} />
          <path d={`M${ad.x - 11 * handlePx} ${ad.y}H${ad.x + 11 * handlePx}M${ad.x} ${ad.y - 11 * handlePx}V${ad.y + 11 * handlePx}`} strokeWidth={1.5 * handlePx} />
          <circle cx={ad.x} cy={ad.y} r={12 * handlePx} fill="transparent" stroke="none" />
        </g>
      </g>
    );
  }

  const w = doc.width * zoom, h = doc.height * zoom;
  return (
    <div className="mo-stage" ref={wrapRef}>
      <div className="mo-scroll">
        <div className={"mo-frame" + (doc.background ? "" : " checker")} style={{ width: w, height: h }}>
          {showRulers && <div className="mo-rulers" onPointerDown={onGuideDown}><Rulers zoom={zoom} panX={0} panY={0} width={doc.width} height={doc.height} frame /></div>}
          <canvas ref={cvRef} style={{ width: w, height: h, background: doc.background ?? "transparent" }} />
          <svg ref={svgRef} className="mo-svg" width={w} height={h} viewBox={`0 0 ${doc.width} ${doc.height}`}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
            <rect x={0} y={0} width={doc.width} height={doc.height} fill="transparent" />
            {showRulers && <GuideLines guides={doc.guides ?? []} zoom={zoom} />}
            {overlay}
            {rigMode !== "off" && !playing && <RigOverlay zoom={zoom} toDoc={toDoc} />}
            <SnapOverlay snap={drag.current?.kind === "move" ? drag.current.snap?.last ?? null : null} zoom={zoom} />
          </svg>
          <div style={{ position: "absolute", left: 0, top: 0, transformOrigin: "0 0", transform: `scale(${zoom})` }}>
            <CanvasComments width={doc.width} height={doc.height} zoom={zoom} space="motion" />
          </div>
        </div>
      </div>
      <div className="mo-zoom" role="group" aria-label="Zoom">
        <button className="icon-btn sm" title="Alejar" onClick={() => useMotion.getState().setZoom(Math.max(0.05, +(zoom / 1.25).toFixed(3)))}><Icon name="minus" size={14} /></button>
        <span>{Math.round(zoom * 100)}%</span>
        <button className="icon-btn sm" title="Acercar" onClick={() => useMotion.getState().setZoom(Math.min(8, +(zoom * 1.25).toFixed(3)))}><Icon name="plus" size={14} /></button>
        <button className="icon-btn sm" title="Ajustar a la ventana" onClick={() => useMotion.getState().setZoom("fit")}><Icon name="fit" size={14} /></button>
      </div>
    </div>
  );
}
