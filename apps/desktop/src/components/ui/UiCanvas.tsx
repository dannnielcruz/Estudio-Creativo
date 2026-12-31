import { BoardComments } from "../../review/surfaces";
import { fitInset } from "../../fitInset";
import { createSnapper, snapDrag, type Snapper } from "../../snapping";
import { SnapOverlay } from "../SnapOverlay";
import { type UiNode, guideTargets } from "@estudio/document";
import { useMods } from "../../touch/modifiers";
import { useViewCommands } from "../../viewBus";
import { wheelDelta, zoomFactor } from "../../wheel";
import { isPenBarrel } from "../../touch/penInput";
import { useTouchNav } from "../../touch/touchNav";
import { useTouchGestures } from "../../touch/gestures";
import { uiGestures } from "../../touch/adapters";
import { uiViewAdapter } from "../../touch/adapters";
import { dragBox, fromCenter, snap45 } from "../../dragMods";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  addInteraction, hitTest, moveNode, measureLines, snapBoxEdges, type SnapBox, type SmartSnap, renderLayouts, resizeNode, updateNode, flowEdges, hotspots, startFrame,
  type LNode, type UiData, type UiNodeType, type UiShapeKind, SHAPE_KINDS, UI_SHAPE_NAMES, defaultShape,
} from "@estudio/document";
import { useApp } from "../../store";
import { useUi } from "../../uiStore";
import { commitUi, createNode, duplicateSelection, endPreviewUi, getUi, layoutPage, previewUi } from "../../uiActions";
import { useGuides } from "../../guideStore";
import { Rulers, GuideLines, RULER } from "../Rulers";
import { endGuideDrag, guideDragFromTarget, moveGuideDrag, type GuideDrag } from "../../guideDrag";
import { boundsOfLayouts, findIn, frameAt, isInstanceChild, pathTo } from "../../uiGeometry";

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const HANDLES: { id: Handle; fx: number; fy: number; cursor: string }[] = [
  { id: "nw", fx: 0, fy: 0, cursor: "nwse-resize" }, { id: "n", fx: .5, fy: 0, cursor: "ns-resize" }, { id: "ne", fx: 1, fy: 0, cursor: "nesw-resize" },
  { id: "e", fx: 1, fy: .5, cursor: "ew-resize" }, { id: "se", fx: 1, fy: 1, cursor: "nwse-resize" }, { id: "s", fx: .5, fy: 1, cursor: "ns-resize" },
  { id: "sw", fx: 0, fy: 1, cursor: "nesw-resize" }, { id: "w", fx: 0, fy: .5, cursor: "ew-resize" },
];

type Drag =
  | GuideDrag
  | { kind: "pan"; sx: number; sy: number; px: number; py: number }
  | { kind: "move"; ids: string[]; start: { x: number; y: number }; ui0: UiData; layouts0: LNode[]; moved: boolean }
  | { kind: "resize"; id: string; handle: Handle; start: { x: number; y: number }; ui0: UiData; layouts0: LNode[]; box0: { x: number; y: number; w: number; h: number }; moved: boolean; ratio: number }
  | { kind: "create"; type: UiNodeType; shape?: UiShapeKind; start: { x: number; y: number }; container: LNode | null }
  | { kind: "marquee"; start: { x: number; y: number } }
  | { kind: "connect"; from: string; node: string };

/** Caja que envuelve a los nodos movidos, con el desplazamiento dado. */
function boxOf(ls: LNode[], dx: number, dy: number): SnapBox {
  const x0 = Math.min(...ls.map((l) => l.ax)), y0 = Math.min(...ls.map((l) => l.ay));
  const x1 = Math.max(...ls.map((l) => l.ax + l.w)), y1 = Math.max(...ls.map((l) => l.ay + l.h));
  return { x: x0 + dx, y: y0 + dy, w: x1 - x0, h: y1 - y0 };
}
/** Cajas de todos los nodos de la página salvo los excluidos y sus descendientes (blancos del imán). */
function othersOf(layouts: LNode[], exclude: Set<string>, guides: { axis: "x" | "y"; pos: number }[] = []): SnapBox[] {
  const out: SnapBox[] = guides.map((g) => (g.axis === "x" ? { x: g.pos, y: -1e5, w: 0, h: 2e5 } : { x: -1e5, y: g.pos, w: 2e5, h: 0 }));
  const walk = (l: LNode) => { if (exclude.has(l.id)) return; if (l.node.visible) out.push({ x: l.ax, y: l.ay, w: l.w, h: l.h }); l.children.forEach(walk); };
  layouts.forEach(walk);
  return out;
}

export function UiCanvas() {
  const doc = useApp((s) => s.doc); const ui = doc?.ui; const showRulers = useApp((s) => s.showRulers);
  const { mode, tool, sel, pageId, zoom, panX, panY, fitTick, showGrids, editing, hover } = useUi();
  const [nameHover, setNameHover] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null); const svgRef = useRef<SVGSVGElement>(null);
  useTouchNav(ref, uiViewAdapter);
  useTouchGestures(ref, uiGestures);
  const drag = useRef<Drag | null>(null); const space = useRef(false);
  const [rubber, setRubber] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [guides, setGuides] = useState<Pick<SmartSnap, "lines" | "gaps"> | null>(null);
  const snapper = useRef<Snapper | null>(null);
  const [altDown, setAltDown] = useState(false);
  // Tablet, «Medir distancias»: sin cursor, se toca la otra capa en vez de pasar por encima.
  const measureMod = useMods((s) => s.active.some((x) => x.id === "measure"));
  useEffect(() => setAltDown(measureMod), [measureMod]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === "Alt") setAltDown(e.type === "keydown"); };
    const off = () => setAltDown(false);
    window.addEventListener("keydown", f); window.addEventListener("keyup", f); window.addEventListener("blur", off);
    return () => { window.removeEventListener("keydown", f); window.removeEventListener("keyup", f); window.removeEventListener("blur", off); };
  }, []);
  const [link, setLink] = useState<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });

  // Al probar una fuente en la lista se pinta con ella, sin tocar el diseño.
  const trying = useTextPreview();
  const shownUi = useMemo(() => (ui && trying.patch ? trying.ids.reduce((u, id) => patchByRid(u, id, trying.patch as Partial<UiNode>), ui) : ui), [ui, trying]);
  const layouts = useMemo(() => (shownUi && pageId ? layoutPage(shownUi, pageId) : []), [shownUi, pageId]);
  const screenTargets = () => guideTargets(layouts.map((l) => ({ x: l.ax, y: l.ay, width: l.w, height: l.h })));
  const markup = useMemo(() => renderLayouts(layouts, { assets: doc?.assets, showGrids: showGrids && mode === "design", idPrefix: "c" }), [layouts, doc?.assets, showGrids, mode]);

  // ---- tamaño del lienzo y ajuste de vista ----
  useEffect(() => {
    const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight }); return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const b = boundsOfLayouts(layouts); if (!b) return;
    const i = ref.current ? fitInset(ref.current) : null;
    const w = size.w - (i ? i.l + i.r : 0), h = size.h - (i ? i.t + i.b : 0), pad = i?.any ? 32 : 120;
    const z = Math.max(0.05, Math.min(1, (w - pad) / b.w, (h - pad) / b.h));
    useUi.getState().setView({ zoom: z, panX: (i?.l ?? 0) + (w - b.w * z) / 2 - b.x * z, panY: (i?.t ?? 0) + (h - b.h * z) / 2 - b.y * z });
    // solo cuando se pide ajustar
     
    // En la tablet en vertical el hueco termina de acomodarse después de montar: se vuelve a ajustar si cambia.
  }, [fitTick, size.w > 0, ref.current?.closest(".app[data-sheet]") ? `${size.w}x${size.h}` : ""]);

  useViewCommands((op) => {
    const u = useUi.getState();
    if (op === "fit") { u.fit(); return; }
    const z = Math.min(8, Math.max(0.05, op === "in" ? u.zoom * 1.25 : op === "out" ? u.zoom / 1.25 : 1)); const cx = size.w / 2, cy = size.h / 2;
    u.setView({ zoom: z, panX: cx - ((cx - u.panX) / u.zoom) * z, panY: cy - ((cy - u.panY) / u.zoom) * z });
  });

  // ---- rueda: desplazar / zoom ----
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault(); const s = useUi.getState();
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect(); const cx = e.clientX - r.left, cy = e.clientY - r.top;
        const z = Math.min(8, Math.max(0.05, s.zoom * zoomFactor(e)));
        s.setView({ zoom: z, panX: cx - ((cx - s.panX) / s.zoom) * z, panY: cy - ((cy - s.panY) / s.zoom) * z });
      } else { const [dx, dy] = wheelDelta(e); s.setView({ panX: s.panX - dx, panY: s.panY - dy }); }
    };
    el.addEventListener("wheel", onWheel, { passive: false }); return () => el.removeEventListener("wheel", onWheel);
  }, []);
  useEffect(() => {
    const dn = (e: KeyboardEvent) => { if (e.code === "Space" && !typing(e.target, e)) { space.current = true; e.preventDefault(); } };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") space.current = false; };
    window.addEventListener("keydown", dn); window.addEventListener("keyup", up); return () => { window.removeEventListener("keydown", dn); window.removeEventListener("keyup", up); };
  }, []);

  if (!ui || !pageId) return <div className="viewport" ref={ref} />;

  const toDoc = (e: { clientX: number; clientY: number }) => { const r = svgRef.current!.getBoundingClientRect(); return { x: (e.clientX - r.left - panX) / zoom, y: (e.clientY - r.top - panY) / zoom }; };
  const setSel = useUi.getState().setSel;

  /** Qué nodo se elige con un clic: nivel superior por defecto, más profundo con doble clic / Ctrl. */
  const pick = (p: { x: number; y: number }, deep: boolean, additive: boolean): string | null => {
    const hit = hitTest(layouts, p.x, p.y, { deep: true, skipLocked: true }); if (!hit) return null;
    if (deep || mode === "inspect") return hit.id;
    const path = pathTo(layouts, hit.id); if (path.length <= 1) return path[0]?.id ?? null;
    // si ya hay algo elegido dentro de este camino, elegir al mismo nivel (hermano)
    const cur = sel[sel.length - 1]; const ci = cur ? path.findIndex((n) => n.id === cur) : -1;
    if (ci >= 1) return path[ci].id;
    const parentIdx = cur ? pathTo(layouts, cur).length - 2 : -1; const curPath = cur ? pathTo(layouts, cur) : [];
    if (parentIdx >= 0 && path[parentIdx] && curPath[parentIdx] && path[parentIdx].id === curPath[parentIdx].id && path[parentIdx + 1]) return path[parentIdx + 1].id;
    void additive; return path[1].id;
  };

  const onDown = (e: React.PointerEvent) => {
    if (editing) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const p = toDoc(e);
    if (e.button === 1 || isPenBarrel(e) || space.current || tool === "hand") { drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, px: panX, py: panY }; return; }
    if (e.button !== 0) return;
    if (showRulers) { const g = guideDragFromTarget(e.target, p, true, screenTargets(), zoom); if (g) { drag.current = g; return; } }
    if (mode === "design" && ["frame", "rect", "ellipse", "line", "arrow", "polygon", "star", "text"].includes(tool)) {
      const hit = hitTest(layouts, p.x, p.y, { deep: true });
      const container = hit ? frameAt(layouts, p.x, p.y) : null;
      if (!container && tool !== "frame") { useApp.getState().toast("Dibuja dentro de una pantalla (frame).", "error"); return; }
      const shape = SHAPE_KINDS.find((k) => k === tool);
      drag.current = { kind: "create", type: shape ? "rect" : (tool as UiNodeType), shape, start: p, container }; setRubber({ x: p.x, y: p.y, w: 0, h: 0 }); return;
    }
    if (measureMod && sel.length === 1) { useUi.getState().setHover(pick(p, true, false)); return; }
    const id = pick(p, e.ctrlKey || e.metaKey, e.shiftKey);
    if (!id) { if (!e.shiftKey) setSel([]); drag.current = { kind: "marquee", start: p }; return; }
    let next = sel;
    if (e.shiftKey) next = sel.includes(id) ? sel.filter((s) => s !== id) : [...sel, id]; else if (!sel.includes(id)) next = [id];
    setSel([...next]); // copia: volver a elegir lo mismo también cuenta (chrome/reveal.ts)
    if (mode === "design" && next.includes(id) && !isInstanceChild(ui, id)) {
      const ids = next.filter((s) => !isInstanceChild(ui, s));
      if (e.altKey && ids.length) {
        // Alt/Opción + arrastrar: duplica y mueve las copias (como en Figma).
        duplicateSelection(0); const ui2 = getUi()!; const copies = useUi.getState().sel;
        drag.current = { kind: "move", ids: copies, start: p, ui0: ui2, layouts0: layoutPage(ui2, pageId!), moved: false };
      } else drag.current = { kind: "move", ids, start: p, ui0: ui, layouts0: layouts, moved: false };
    }
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; const p = toDoc(e);
    const measuring = useMods.getState().active.some((x) => x.id === "measure");
    if (!measuring && e.altKey !== altDown) setAltDown(e.altKey);
    if (!d) { const h = hitTest(layouts, p.x, p.y, { deep: mode === "inspect", skipLocked: false })?.id ?? null; if (h !== hover) useUi.getState().setHover(h); return; }
    if (d.kind === "guide") { const scr = { x: e.clientX - svgRef.current!.getBoundingClientRect().left, y: e.clientY - svgRef.current!.getBoundingClientRect().top }; moveGuideDrag(d, p, d.axis === "x" ? scr.x < RULER : scr.y < RULER); return; }
    if (d.kind === "pan") { useUi.getState().setView({ panX: d.px + e.clientX - d.sx, panY: d.py + e.clientY - d.sy }); return; }
    if (d.kind === "marquee") { setRubber({ x: Math.min(d.start.x, p.x), y: Math.min(d.start.y, p.y), w: Math.abs(p.x - d.start.x), h: Math.abs(p.y - d.start.y) }); return; }
    if (d.kind === "create") { const b = dragBox(d.start, p, e.shiftKey && d.type !== "text", fromCenter(e)); setRubber({ x: Math.min(b.x0, b.x1), y: Math.min(b.y0, b.y1), w: Math.abs(b.x1 - b.x0), h: Math.abs(b.y1 - b.y0) }); return; }
    if (d.kind === "connect") { setLink(p); return; }
    let dx = p.x - d.start.x, dy = p.y - d.start.y;
    if (!d.moved && Math.hypot(dx, dy) * zoom < 3) return; d.moved = true;
    if (d.kind === "move") {
      svgRef.current!.dataset.lift = "";
      if (e.shiftKey) [dx, dy] = snap45(dx, dy);
      const ids = d.ids;
      // guías inteligentes: imán a bordes y centros de otros objetos (Ctrl/⌘ lo desactiva)
      const movers = ids.map((id) => findIn(d.layouts0, id)).filter((l): l is LNode => !!l);
      const free = movers.length === ids.length && ids.every((id) => !(d.ui0.nodes[id]?.parentId && d.ui0.nodes[d.ui0.nodes[id].parentId!]?.layout));
      if (free && movers.length) {
        if (!snapper.current) {
          const all = useApp.getState().snapEdges;
          const marks = showRulers && !useGuides.getState().hidden ? doc?.guides ?? [] : [];
          const box = boxOf(movers, 0, 0);
          snapper.current = createSnapper({ x: box.x, y: box.y, width: box.w, height: box.h }, {
            objects: all ? othersOf(d.layouts0, new Set(ids)).map((o) => ({ x: o.x, y: o.y, width: o.w, height: o.h })) : [],
            guidesX: marks.filter((g) => g.axis === "x").map((g) => g.pos), guidesY: marks.filter((g) => g.axis === "y").map((g) => g.pos),
          });
        }
        ({ dx, dy } = snapDrag(snapper.current, dx, dy, zoom, e, e.shiftKey ? { x: dx !== 0, y: dy !== 0 } : undefined));
        setGuides(snapper.current.last);
      } else setGuides(null);
      previewUi(() => {
        let u = d.ui0;
        for (const id of ids) {
          const n = u.nodes[id]; if (!n) continue;
          const parent = n.parentId ? u.nodes[n.parentId] : null;
          if (parent?.layout && ids.length === 1) {
            // reordenar dentro del auto layout según el puntero
            const pl = findIn(d.layouts0, parent.id); if (!pl) continue; const row = parent.layout.dir === "row";
            const sibs = pl.children.filter((c) => c.id !== id); const pos = row ? p.x : p.y;
            const idx = sibs.filter((c) => (row ? c.ax + c.w / 2 : c.ay + c.h / 2) < pos).length;
            const order = parent.children.filter((c) => c !== id); const before = sibs[idx]?.id;
            order.splice(before ? order.indexOf(before) : order.length, 0, id);
            u = updateNode(u, parent.id, { children: order });
          } else if (!parent?.layout) u = updateNode(u, id, { x: Math.round(n.x + dx), y: Math.round(n.y + dy) });
        }
        return u;
      });
    } else if (d.kind === "resize") {
      const b = d.box0; let { x, y, w, h } = b; const hd = d.handle;
      if (hd.includes("e")) w = b.w + dx; if (hd.includes("s")) h = b.h + dy;
      if (hd.includes("w")) { w = b.w - dx; x = b.x + dx; } if (hd.includes("n")) { h = b.h - dy; y = b.y + dy; }
      if (e.shiftKey && hd.length === 2) { const s = Math.max(w / b.w, h / b.h); w = b.w * s; h = b.h * s; if (hd.includes("w")) x = b.x + b.w - w; if (hd.includes("n")) y = b.y + b.h - h; }
      if (w < 1) { if (hd.includes("w")) x -= 1 - w; w = 1; } if (h < 1) { if (hd.includes("n")) y -= 1 - h; h = 1; }
      {
        const n0 = d.ui0.nodes[d.id], l0 = findIn(d.layouts0, d.id);
        const auto0 = !!(n0?.parentId && d.ui0.nodes[n0.parentId]?.layout);
        if (useApp.getState().snapEdges && n0 && l0 && !auto0 && !(e.shiftKey && hd.length === 2) && !(e.ctrlKey || e.metaKey)) {
          const ox = l0.ax - n0.x, oy = l0.ay - n0.y;
          const sn = snapBoxEdges({ x: x + ox, y: y + oy, w, h }, { l: hd.includes("w"), r: hd.includes("e"), t: hd.includes("n"), b: hd.includes("s") }, othersOf(d.layouts0, new Set([d.id]), showRulers && !useGuides.getState().hidden ? doc?.guides ?? [] : []), 6 / zoom);
          x += sn.l; w += sn.r - sn.l; y += sn.t; h += sn.b - sn.t; setGuides({ lines: sn.guides, gaps: [] });
        } else setGuides(null);
      }
      w = Math.round(w); h = Math.round(h); x = Math.round(x); y = Math.round(y);
      previewUi(() => {
        let u = d.ui0; const n = u.nodes[d.id]; const inAuto = !!(n.parentId && u.nodes[n.parentId]?.layout);
        const cw = w !== b.w, ch = h !== b.h;
        if (!inAuto) u = updateNode(u, d.id, { x, y });
        u = n.type === "frame" && !n.layout ? resizeNode(u, d.id, w, h) : updateNode(u, d.id, { w, h });
        return updateNode(u, d.id, { sizeW: cw ? "fixed" : n.sizeW, sizeH: ch ? "fixed" : n.sizeH });
      });
    }
  };

  const onUp = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null; const p = toDoc(e); setGuides(null); snapper.current = null;
    delete svgRef.current?.dataset.lift;
    (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
    if (!d) return;
    if (d.kind === "guide") { endGuideDrag(d); return; }
    if (d.kind === "marquee") {
      setRubber(null);
      if (Math.hypot(p.x - d.start.x, p.y - d.start.y) * zoom > 4) {
        const x0 = Math.min(d.start.x, p.x), y0 = Math.min(d.start.y, p.y), x1 = Math.max(d.start.x, p.x), y1 = Math.max(d.start.y, p.y);
        setSel(layouts.filter((l) => l.ax < x1 && l.ax + l.w > x0 && l.ay < y1 && l.ay + l.h > y0).map((l) => l.id));
      }
    } else if (d.kind === "create") {
      setRubber(null); const b = dragBox(d.start, p, e.shiftKey && d.type !== "text", fromCenter(e));
      const w = Math.abs(b.x1 - b.x0), h = Math.abs(b.y1 - b.y0); const click = w < 4 && h < 4;
      const x = Math.min(b.x0, b.x1), y = Math.min(b.y0, b.y1); const c = d.container;
      const lx = Math.round(x - (c?.ax ?? 0)), ly = Math.round(y - (c?.ay ?? 0));
      const base = d.type === "text" ? { w: click ? 120 : Math.round(w), h: 24, text: "Texto" } : { w: click ? 100 : Math.round(w), h: click ? 100 : Math.round(h) };
      const extra = d.type === "frame" ? { fill: "#ffffff", name: c ? "Frame" : "Frame", clip: false } : d.type === "ellipse" ? { fill: "#d9d9e3" } : d.type === "rect" ? { fill: "#d9d9e3", radius: 0 } : {};
      // Línea y flecha: caja fina en el sentido del arrastre; la punta queda donde se soltó.
      const stroke = d.shape === "line" || d.shape === "arrow";
      const vertical = stroke && !click && h > w;
      const shaped = d.shape ? {
        name: UI_SHAPE_NAMES[d.shape], fill: stroke ? "#3b3f4a" : "#d9d9e3",
        shape: { ...defaultShape(d.shape), ...(stroke && !click && (vertical ? p.y < d.start.y : p.x < d.start.x) ? { reverse: true } : {}) },
        ...(stroke ? (vertical ? { w: 32, h: Math.round(h) } : { w: click ? 100 : Math.round(w), h: 32 }) : {}),
        ...(stroke && !click ? (vertical ? { x: Math.round(d.start.x - 16 - (c?.ax ?? 0)) } : { y: Math.round(d.start.y - 16 - (c?.ay ?? 0)) }) : {}),
      } : {};
      const id = createNode(d.type, c?.id && !c.rn.inInstance ? c.id : null, { x: lx, y: ly, ...base, ...extra, ...(d.type === "text" ? { sizeW: click ? "hug" : "fixed" } : {}), ...shaped });
      setSel([id]); useUi.getState().setTool("move"); if (d.type === "text") setTimeout(() => useUi.getState().setEditing(id), 30);
    } else if (d.kind === "connect") {
      setLink(null); const hit = hitTest(layouts, p.x, p.y, { deep: false }); const target = hit ? pathTo(layouts, hit.id)[0]?.id : null;
      if (target && target !== pathTo(layouts, d.node)[0]?.id) {
        commitUi("Conectar pantallas", (u) => addInteraction(u, d.node.includes("/") ? d.node.split("/")[0] : d.node, { target }).ui);
        useApp.getState().toast("Conexión creada. Ajusta la transición en el panel.");
      }
    } else if (d.kind === "move") {
      if (!d.moved) return;
      // soltar dentro de otro frame
      const ids = d.ids; let done = false;
      if (ids.length === 1) {
        const n = d.ui0.nodes[ids[0]]; const exclude = new Set([ids[0]]);
        const target = frameAt(d.layouts0, p.x, p.y, exclude);
        const cur = n.parentId;
        if (n.parentId && (!target || target.id !== cur) && !(n.type !== "frame" && !target)) {
          const l0 = findIn(d.layouts0, ids[0])!; const nx = Math.round(l0.ax + (p.x - d.start.x) - (target?.ax ?? 0)), ny = Math.round(l0.ay + (p.y - d.start.y) - (target?.ay ?? 0));
          commitUi("Mover a otro frame", (u) => { const base = d.ui0; const out = moveNode(base, ids[0], target && !target.rn.inInstance ? target.id : null); return out === base ? u : updateNode(out, ids[0], { x: nx, y: ny }); });
          done = true;
        }
      }
      if (!done) endPreviewUi(ids.length > 1 ? "Mover selección" : "Mover");
    } else if (d.kind === "resize") { if (d.moved) endPreviewUi("Cambiar tamaño"); }
  };

  const onDouble = (e: React.MouseEvent) => {
    if (mode !== "design") return; const p = toDoc(e);
    const hit = hitTest(layouts, p.x, p.y, { deep: true, skipLocked: true }); if (!hit) return;
    if (hit.node.type === "text") {
      setSel([hit.id]); if (tool !== "hand") useUi.getState().setTool("text"); useUi.getState().setEditing(hit.id);
    } else setSel([hit.id]);
  };

  const startResize = (e: React.PointerEvent, handle: Handle, l: LNode) => {
    e.stopPropagation(); (svgRef.current as Element).setPointerCapture?.(e.pointerId);
    const n = ui.nodes[l.id]; if (!n) return;
    drag.current = { kind: "resize", id: l.id, handle, start: toDoc(e), ui0: ui, layouts0: layouts, box0: { x: n.x, y: n.y, w: Math.round(l.w), h: Math.round(l.h) }, moved: false, ratio: l.w / Math.max(1, l.h) };
  };

  const selNodes = sel.map((id) => findIn(layouts, id)).filter((l): l is LNode => !!l);
  const single = selNodes.length === 1 ? selNodes[0] : null;
  const k = 1 / zoom;
  const accent = "var(--accent)";
  const canResize = mode === "design" && single && !isInstanceChild(ui, single.id) && !single.node.locked;

  // conexiones del prototipo
  const edges = mode === "prototype" ? flowEdges(ui) : [];
  const start = startFrame(ui);
  const spotCache = new Map<string, { x: number; y: number; w: number; h: number }>();
  if (mode === "prototype") for (const l of layouts) for (const h of hotspots(l, ui)) spotCache.set(h.interaction.id, { x: l.ax + h.x, y: l.ay + h.y, w: h.w, h: h.h });

  const editL = editing ? findIn(layouts, editing) : null;

  return (
    <div className={"viewport ui-viewport" + (tool === "hand" ? " grab" : "") + (mode !== "design" ? ` mode-${mode}` : "")} ref={ref} data-testid="ui-canvas">
      <div className="cm-host">
        <div style={{ position: "absolute", left: 0, top: 0, transformOrigin: "0 0", transform: `translate(${panX}px, ${panY}px) scale(${zoom})` }}>
          <BoardComments zoom={zoom} />
        </div>
      </div>
      <svg ref={svgRef} width={size.w} height={size.h} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onDoubleClick={onDouble}
        onPointerLeave={() => !drag.current && hover && useUi.getState().setHover(null)} style={{ cursor: tool === "hand" ? "grab" : tool !== "move" ? "crosshair" : "default" }}>
        <defs><pattern id="ui-dots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="var(--border-strong)" opacity=".5" /></pattern></defs>
        <rect width="100%" height="100%" fill="url(#ui-dots)" />
        <g transform={`translate(${panX} ${panY}) scale(${zoom})`}>
          <defs dangerouslySetInnerHTML={{ __html: markup.defs }} />
          {showRulers && <GuideLines guides={doc?.guides ?? []} zoom={zoom} />}
          <g dangerouslySetInnerHTML={{ __html: markup.body }} />
          {/* nombres de las pantallas */}
          {layouts.map((l) => {
            const full = (l.node.componentId ? "◆ " : "") + l.node.name + (l.node.flowStart && mode === "prototype" ? "  ▶ inicio" : "");
            // El nombre no pasa del ancho de su marco (≈6,8 px por letra en pantalla), así no se encima con el vecino.
            const max = Math.floor(l.w / (6.8 * k));
            return (
              <g key={"lb" + l.id} className="frame-label" onPointerEnter={() => setNameHover(l.id)} onPointerLeave={() => setNameHover(null)} onPointerDown={(e) => { e.stopPropagation(); if (tool === "move") setSel([l.id]); }} style={{ cursor: "pointer" }}>
                <title>{full}</title>
                <text x={l.ax} y={l.ay - 8 * k} fontSize={12 * k} fontWeight={600} fill={sel.includes(l.id) ? accent : "var(--muted)"}>
                  {full.length <= max || sel.includes(l.id) || hover === l.id || nameHover === l.id ? full : max > 3 ? full.slice(0, max - 1).trimEnd() + "…" : l.node.componentId ? "◆" : ""}
                </text>
              </g>
            );
          })}
          {/* padding y espacio de auto layout */}
          {mode === "design" && single && single.node.layout && !single.rn.inInstance && (() => {
            const L = single.node.layout; const x = single.ax, y = single.ay; const kids = single.children;
            return (
              <g pointerEvents="none" fill={accent} opacity=".16">
                <rect x={x} y={y} width={single.w} height={L.padT} /><rect x={x} y={y + single.h - L.padB} width={single.w} height={L.padB} />
                <rect x={x} y={y + L.padT} width={L.padL} height={single.h - L.padT - L.padB} /><rect x={x + single.w - L.padR} y={y + L.padT} width={L.padR} height={single.h - L.padT - L.padB} />
                {kids.slice(0, -1).map((c, i) => { const n = kids[i + 1]; return L.dir === "row" ? <rect key={c.id} x={c.ax + c.w} y={c.ay} width={Math.max(0, n.ax - c.ax - c.w)} height={c.h} /> : <rect key={c.id} x={c.ax} y={c.ay + c.h} width={c.w} height={Math.max(0, n.ay - c.ay - c.h)} />; })}
              </g>
            );
          })()}
          {/* hover */}
          {hover && !sel.includes(hover) && (() => { const l = findIn(layouts, hover); return l ? <rect x={l.ax} y={l.ay} width={l.w} height={l.h} fill="none" stroke={accent} strokeWidth={1.5 * k} opacity=".7" pointerEvents="none" /> : null; })()}
          {/* selección */}
          {selNodes.map((l) => <rect key={"s" + l.id} x={l.ax} y={l.ay} width={l.w} height={l.h} fill="none" stroke={isInstanceChild(ui, l.id) || l.rn.inInstance ? "#a855f7" : accent} strokeWidth={1.5 * k} pointerEvents="none" data-sel={l.id} />)}
          {canResize && single && HANDLES.map((h) => (
            <rect key={h.id} x={single.ax + single.w * h.fx - 4 * k} y={single.ay + single.h * h.fy - 4 * k} width={8 * k} height={8 * k} rx={2 * k} fill="#fff" stroke={accent} strokeWidth={1.5 * k}
              style={{ cursor: h.cursor }} onPointerDown={(e) => startResize(e, h.id, single)} data-handle={h.id} />
          ))}
          {single && mode === "design" && (
            <g pointerEvents="none"><rect x={single.ax + single.w / 2 - 34 * k} y={single.ay + single.h + 10 * k} width={68 * k} height={18 * k} rx={9 * k} fill={accent} />
              <text x={single.ax + single.w / 2} y={single.ay + single.h + 23 * k} fontSize={11 * k} textAnchor="middle" fill="#fff" fontWeight={600}>{Math.round(single.w)} × {Math.round(single.h)}</text></g>
          )}
          {/* medidas (inspección) */}
          {mode === "inspect" && single && (() => {
            const path = pathTo(layouts, single.id); const par = path.length > 1 ? path[path.length - 2] : null; if (!par) return null;
            const m = { l: single.ax - par.ax, t: single.ay - par.ay, r: par.ax + par.w - (single.ax + single.w), b: par.ay + par.h - (single.ay + single.h) };
            const cx = single.ax + single.w / 2, cy = single.ay + single.h / 2; const lab = (x: number, y: number, v: number) => <g key={x + "," + y}><rect x={x - 14 * k} y={y - 8 * k} width={28 * k} height={16 * k} rx={4 * k} fill="#ef4444" /><text x={x} y={y + 4 * k} fontSize={10 * k} textAnchor="middle" fill="#fff" fontWeight={600}>{Math.round(v)}</text></g>;
            return (<g pointerEvents="none" stroke="#ef4444" strokeWidth={1 * k}>
              <rect x={par.ax} y={par.ay} width={par.w} height={par.h} fill="none" strokeDasharray={`${4 * k} ${3 * k}`} opacity=".6" />
              <line x1={par.ax} y1={cy} x2={single.ax} y2={cy} /><line x1={single.ax + single.w} y1={cy} x2={par.ax + par.w} y2={cy} />
              <line x1={cx} y1={par.ay} x2={cx} y2={single.ay} /><line x1={cx} y1={single.ay + single.h} x2={cx} y2={par.ay + par.h} />
              {lab(par.ax + m.l / 2, cy, m.l)}{lab(single.ax + single.w + m.r / 2, cy, m.r)}{lab(cx, par.ay + m.t / 2, m.t)}{lab(cx, single.ay + single.h + m.b / 2, m.b)}
            </g>);
          })()}
          {/* prototipo: flechas */}
          {mode === "prototype" && edges.map((e) => {
            const s = spotCache.get(e.interactionId); const t = layouts.find((l) => l.id === e.to); if (!s || !t) return null;
            const from = layouts.find((l) => l.id === e.from)!; const right = t.ax >= from.ax;
            const x1 = right ? s.x + s.w : s.x, y1 = s.y + s.h / 2, x2 = right ? t.ax : t.ax + t.w, y2 = t.ay + 60;
            const dx = Math.max(40, Math.abs(x2 - x1) / 2) * (right ? 1 : -1);
            return <g key={e.interactionId} pointerEvents="none"><path d={`M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2} ${y2}`} fill="none" stroke={accent} strokeWidth={2 * k} />
              <circle cx={x1} cy={y1} r={4 * k} fill={accent} /><path d={`M${x2} ${y2} l${(right ? -9 : 9) * k} ${-5 * k} v${10 * k}z`} fill={accent} /></g>;
          })}
          {mode === "prototype" && start && (() => { const l = layouts.find((x) => x.id === start.id); return l ? <g pointerEvents="none"><circle cx={l.ax - 14 * k} cy={l.ay + 24 * k} r={10 * k} fill={accent} /><path d={`M${l.ax - 17 * k} ${l.ay + 19 * k} l${9 * k} ${5 * k} l${-9 * k} ${5 * k}z`} fill="#fff" /></g> : null; })()}
          {mode === "prototype" && single && !isInstanceChild(ui, single.id) && (
            <circle cx={single.ax + single.w} cy={single.ay + single.h / 2} r={7 * k} fill="#fff" stroke={accent} strokeWidth={2 * k} style={{ cursor: "crosshair" }} data-connect
              onPointerDown={(e) => { e.stopPropagation(); (svgRef.current as Element).setPointerCapture?.(e.pointerId); drag.current = { kind: "connect", from: single.id, node: single.id }; }} />
          )}
          {link && single && <path d={`M${single.ax + single.w} ${single.ay + single.h / 2} L${link.x} ${link.y}`} stroke={accent} strokeWidth={2 * k} strokeDasharray={`${5 * k} ${4 * k}`} pointerEvents="none" />}
          {altDown && !drag.current && single && hover && hover !== single.id && (() => {
            const o = findIn(layouts, hover); if (!o) return null;
            return measureLines({ x: single.ax, y: single.ay, w: single.w, h: single.h }, { x: o.ax, y: o.ay, w: o.w, h: o.h }).map((m, i) => {
              const cx = (m.x1 + m.x2) / 2, cy = (m.y1 + m.y2) / 2, txt = String(m.value), tw = (txt.length * 6.5 + 8) * k;
              return (
                <g key={"m" + i} data-measure={m.axis} data-value={m.value} pointerEvents="none">
                  <line x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} stroke="#ff3d71" strokeWidth={1 * k} />
                  {m.axis === "x" ? <><line x1={m.x1} y1={m.y1 - 4 * k} x2={m.x1} y2={m.y1 + 4 * k} stroke="#ff3d71" strokeWidth={1 * k} /><line x1={m.x2} y1={m.y2 - 4 * k} x2={m.x2} y2={m.y2 + 4 * k} stroke="#ff3d71" strokeWidth={1 * k} /></>
                    : <><line x1={m.x1 - 4 * k} y1={m.y1} x2={m.x1 + 4 * k} y2={m.y1} stroke="#ff3d71" strokeWidth={1 * k} /><line x1={m.x2 - 4 * k} y1={m.y2} x2={m.x2 + 4 * k} y2={m.y2} stroke="#ff3d71" strokeWidth={1 * k} /></>}
                  <rect x={cx - tw / 2} y={cy - 8 * k - (m.axis === "x" ? 10 * k : 0)} width={tw} height={16 * k} rx={3 * k} fill="#ff3d71" />
                  <text x={cx} y={cy + 4 * k - (m.axis === "x" ? 10 * k : 0)} fontSize={11 * k} fill="#fff" textAnchor="middle" fontFamily="system-ui, sans-serif">{txt}</text>
                </g>
              );
            });
          })()}
          <SnapOverlay snap={guides} zoom={zoom} />
          {rubber && <rect x={rubber.x} y={rubber.y} width={rubber.w} height={rubber.h} fill="var(--accent-soft)" stroke={accent} strokeWidth={1 * k} pointerEvents="none" />}
        </g>
      </svg>
      {showRulers && <div className="ui-rulers" onPointerDown={(e) => { if (e.button !== 0) return; const g = guideDragFromTarget(e.target, toDoc(e), true, screenTargets(), zoom); if (!g) return; svgRef.current?.setPointerCapture(e.pointerId); drag.current = g; }}><Rulers zoom={zoom} panX={panX} panY={panY} width={0} height={0} free /></div>}
      {editL && <TextEditor l={editL} zoom={zoom} panX={panX} panY={panY} />}
      {layouts.length === 0 && <div className="ui-empty"><b>Esta página está vacía</b><span>Elige la herramienta Frame (F) y dibuja una pantalla, o inserta un dispositivo desde el panel derecho.</span></div>}
    </div>
  );
}

function TextEditor({ l, zoom, panX, panY }: { l: LNode; zoom: number; panX: number; panY: number }) {
  const ref = useRef<HTMLTextAreaElement>(null); const rich = useRef<HTMLDivElement>(null); const n = l.node;
  const [draft, setDraft] = useState<StyledText>(() => uiStyled(n));
  const [sel, setSel] = useState({ start: 0, end: 0 });
  const latest = useRef(draft); latest.current = draft;
  const closed = useRef(false);
  const styled = isRich(draft);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  useEffect(() => {
    const track = () => {
      const el = ref.current, box = rich.current;
      const range = el && document.activeElement === el ? { start: el.selectionStart, end: el.selectionEnd } : box && document.activeElement === box ? selectedRange(box) : null;
      if (range) setSel((p) => (p.start === range.start && p.end === range.end ? p : range));
    };
    document.addEventListener("selectionchange", track);
    return () => document.removeEventListener("selectionchange", track);
  }, []);
  // El panel derecho trabaja sobre este borrador mientras se escribe.
  useEffect(() => {
    useUiText.setState({
      rid: l.id, draft, sel,
      setRuns: (runs) => setDraft((d) => ({ ...d, runs })),
      flush: () => {
        const { text, runs } = latest.current;
        commitUi("Editar texto", (u) => patchByRid(u, l.id, { text, runs: runs ?? [] }));
      },
    });
  }, [draft, sel, l.id]);
  useEffect(() => () => useUiText.setState({ rid: null, draft: null }), []);
  // Un cambio a todo el nodo (desde el panel) rehace el borrador.
  const nodeKey = JSON.stringify(uiStyled(n));
  const seen = useRef(nodeKey);
  useEffect(() => {
    if (seen.current === nodeKey) return;
    seen.current = nodeKey;
    setDraft(uiStyled(n));
  }, [nodeKey, n]);
  const done = (cancel = false) => {
    if (closed.current) return; closed.current = true;
    useUi.getState().setEditing(null);
    if (useUi.getState().tool === "text") useUi.getState().setTool("move");
    const { text, runs } = latest.current;
    const restyled = JSON.stringify(runs ?? []) !== JSON.stringify(n.runs ?? []);
    if (!cancel && (text !== n.text || restyled)) commitUi("Editar texto", (u) => patchByRid(u, l.id, restyled ? { text, runs: runs ?? [] } : { text }));
  };
  const [tryFont, setTryFont] = useState<string | null>(null);
  const restyle = (patch: TextRunStyle) => setDraft((d) => ({ ...d, runs: styleRange(d, sel.start, sel.end, patch) }));
  const color = sel.end > sel.start ? rangeStyle(draft, sel.start, sel.end).color ?? draft.color : null;
  const apply = useRef(restyle); apply.current = restyle;
  useEffect(() => {
    if (color === null) return;
    const target: TextColorTarget = { id: l.id, color, set: (c) => apply.current({ color: c }), end: () => {} };
    useTextSelection.setState({ target });
    return () => { if (useTextSelection.getState().target === target) useTextSelection.setState({ target: null }); };
  }, [l.id, color]);
  const type = (text: string) => setDraft((d) => patchStyled(d, { text }));
  const focus = () => {
    if (ref.current) { ref.current.focus(); ref.current.setSelectionRange(sel.start, sel.end); }
    else if (rich.current) { rich.current.focus(); selectIn(rich.current, sel.start, sel.end); }
  };
  const picked = useRef(sel); picked.current = sel;
  const keeps = () => (picked.current.end > picked.current.start ? TEXT_CONTROLS : "[data-text-style],.color-window,.color-dropper");
  // Si el foco se quedó en la barra o en el selector de color, pulsar fuera no produce «blur»: se termina aquí.
  const finish = useRef(done); finish.current = done;
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Element;
      if (t !== ref.current && !rich.current?.contains(t) && !t.closest(keeps())) finish.current();
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, []);
  const shared = {
    className: "ui-text-editor", "aria-label": "Escribir sobre el lienzo",
    onBlur: (e: React.FocusEvent) => { const to = e.relatedTarget instanceof HTMLElement ? e.relatedTarget : null; if (!to?.closest(keeps())) done(); },
    onKeyDown: (e: React.KeyboardEvent) => { e.stopPropagation(); if (e.key === "Escape") done(true); if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) done(); },
    onPointerDown: (e: React.PointerEvent) => e.stopPropagation(),
    onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
  };
  const base: React.CSSProperties = { left: panX + l.ax * zoom, top: panY + l.ay * zoom, fontFamily: n.fontFamily, fontWeight: n.fontWeight, lineHeight: n.lineHeight, textAlign: n.textAlign, color: draft.color };
  // Fuente que se está probando en la lista de la selección: solo se ve, no entra en el borrador.
  const shown = tryFont ? { ...draft, runs: styleRange(draft, sel.start, sel.end, { fontFamily: tryFont }) } : draft;
  return (<>
    <StyleBar layer={draft} sel={sel} onStyle={restyle} onRefocus={focus} onPreview={setTryFont} />
    {styled
      ? <RichTextInput ref={rich} paint layer={shown} initial={sel} onText={type} {...shared} style={{ ...base, width: n.sizeW === "hug" ? "max-content" : l.w, minWidth: 60, minHeight: l.h, fontSize: n.fontSize, letterSpacing: n.letterSpacing, whiteSpace: n.sizeW === "hug" ? "pre" : "pre-wrap", transform: `scale(${zoom})` }} />
      : <textarea ref={ref} data-trying={tryFont ? true : undefined} value={draft.text} onChange={(e) => type(e.target.value)} {...shared}
          style={{ ...base, width: Math.max(60, l.w * zoom + 8), minHeight: l.h * zoom, fontSize: n.fontSize * zoom, letterSpacing: n.letterSpacing * zoom, ...(tryFont ? { color: "transparent" } : {}) }} />}
    {/* Cambiar el cuadro por el de varios estilos le quitaría el foco: la prueba se pinta encima. */}
    {!styled && tryFont && (
      <div aria-hidden data-testid="ui-font-try" className="ui-text-editor" style={{ ...base, width: n.sizeW === "hug" ? "max-content" : l.w, minHeight: l.h, fontSize: n.fontSize, letterSpacing: n.letterSpacing, whiteSpace: n.sizeW === "hug" ? "pre" : "pre-wrap", transform: `scale(${zoom})`, pointerEvents: "none", background: "transparent" }}>
        {layoutRuns({ ...shown, text: shown.text.replace(/\n/g, "\u2028"), boxWidth: undefined }, () => 0)[0].segments.map((s) => <span key={s.start} style={{ font: runFont(s.style), color: s.style.color }}>{s.text.replace(/\u2028/g, "\n")}</span>)}
      </div>
    )}
  </>);
}
import { layoutRuns, patchByRid, patchStyled, styleRange, uiStyled, type StyledText, isRich } from "@estudio/document";
import { RichTextInput, select as selectIn, selectedRange } from "../RichTextInput";
import { StyleBar } from "../TextStyleBar";
import { runFont } from "../../render";
import { useTextPreview } from "../../textPreview";
import { useUiText } from "../../uiStore";
import { useTextSelection, type TextColorTarget } from "../../textColor";
import { TEXT_CONTROLS } from "../../textFocus";
import { rangeStyle, type TextRunStyle } from "@estudio/document";
import { typing } from "../../shortcuts/keys";
