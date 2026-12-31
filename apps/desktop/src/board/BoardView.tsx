import { useEffect, useRef, useState } from "react";
import "./board.css";
import {
  BOARD_COLORS, addItem, boardBounds, boardItems, boardLines, boardSvg, drawPath, inkOn, isBox, linkPoints, moveItems, newBox, patchItem, removeItems,
  uid, type BoardBox, type BoardEnd, type BoardItem, type StudioDocument,
} from "@estudio/document";
import { useApp } from "../store";
import { typing } from "../shortcuts/keys";
import { wheelDelta, zoomFactor } from "../wheel";
import { useTouchNav, type NavAdapter } from "../touch/touchNav";
import { useTouchGestures } from "../touch/gestures";
import { useViewCommands } from "../viewBus";
import { createCanvas, loadImage } from "../render";
import { saveFile } from "../platform";
import { UiIcon } from "../components/ui/UiIcon";
import { Section } from "../components/Panels";
import { useBoard, type BoardTool } from "./boardStore";

const MIN = 0.05, MAX = 8;
const clampZoom = (z: number) => Math.min(MAX, Math.max(MIN, z));

const boardAdapter: NavAdapter = {
  get: () => { const s = useBoard.getState(); return { zoom: s.zoom, panX: s.panX, panY: s.panY }; },
  set: (v) => useBoard.getState().set(v),
  limits: [MIN, MAX],
  onTap: (n) => { const s = useApp.getState(); if (n === 2) s.undo(); else if (n === 3) s.redo(); },
};

const TOOLS: { id: BoardTool; icon: string; label: string; key: string }[] = [
  { id: "select", icon: "cursor", label: "Mover y seleccionar", key: "V" },
  { id: "hand", icon: "hand", label: "Mano (mover la vista)", key: "H" },
  { id: "note", icon: "frame", label: "Nota adhesiva", key: "N" },
  { id: "rect", icon: "rect", label: "Rectángulo", key: "R" },
  { id: "ellipse", icon: "ellipse", label: "Elipse", key: "O" },
  { id: "text", icon: "type", label: "Texto", key: "T" },
  { id: "link", icon: "arrow", label: "Conector (une elementos)", key: "C" },
  { id: "draw", icon: "line", label: "Dibujar a mano", key: "P" },
];

/** Zoom alrededor de un punto de la ventana. */
function zoomAt(z: number, cx: number, cy: number) {
  const s = useBoard.getState(), next = clampZoom(z), k = next / s.zoom;
  s.set({ zoom: next, panX: cx - (cx - s.panX) * k, panY: cy - (cy - s.panY) * k });
}

function fitBoard(el: HTMLElement | null) {
  const d = useApp.getState().doc; const b = d && boardBounds(boardItems(d));
  if (!el) return;
  if (!b) { useBoard.getState().set({ zoom: 1, panX: el.clientWidth / 2 - 100, panY: el.clientHeight / 2 - 100 }); return; }
  const z = clampZoom(Math.min(1, (el.clientWidth - 64) / b.w, (el.clientHeight - 64) / b.h));
  useBoard.getState().set({ zoom: z, panX: (el.clientWidth - b.w * z) / 2 - b.x * z, panY: (el.clientHeight - b.h * z) / 2 - b.y * z });
}

export async function exportBoardPng() {
  const st = useApp.getState(); const d = st.doc; if (!d) return;
  const out = boardSvg(boardItems(d));
  if (!out) { st.toast("La pizarra está vacía.", "info"); return; }
  try {
    const img = await loadImage("data:image/svg+xml;charset=utf-8," + encodeURIComponent(out.svg));
    const k = Math.min(2, 8000 / Math.max(out.width, out.height));
    const c = createCanvas(out.width * k, out.height * k); c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    if (blob && (await saveFile({ blob, defaultName: `${d.name || "pizarra"}-pizarra.png`, filterName: "PNG", extensions: ["png"] }))) st.toast("Pizarra exportada.");
  } catch { st.toast("No se pudo exportar la pizarra.", "error"); }
}

type Drag =
  | { kind: "pan"; sx: number; sy: number; px: number; py: number }
  | { kind: "move"; ids: string[]; x: number; y: number; base: StudioDocument; moved: boolean; wasSelected: boolean; hit: string }
  | { kind: "resize"; id: string; x: number; y: number; w: number; h: number; base: StudioDocument; moved: boolean }
  | { kind: "create"; id: string; x: number; y: number; base: StudioDocument; sized: boolean }
  | { kind: "draw"; id: string; points: [number, number][]; base: StudioDocument }
  | { kind: "link"; from: BoardEnd; x: number; y: number }
  | { kind: "marquee"; x: number; y: number };

export function BoardView() {
  const doc = useApp((s) => s.doc)!;
  const { tool, color, sel, editing, zoom, panX, panY } = useBoard();
  const set = useBoard((s) => s.set);
  const items = boardItems(doc);
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const space = useRef(false);
  const [rubber, setRubber] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [pending, setPending] = useState<{ from: BoardEnd; x: number; y: number } | null>(null);
  useTouchNav(ref, boardAdapter);
  // Con el dedo en «mover la vista», un toque sigue valiendo como clic (colocar, elegir, escribir).
  useTouchGestures(ref, { through: () => true });
  // Lo escrito queda como un solo paso del historial al dejar de editar.
  const typed = useRef(false);
  useEffect(() => () => {
    if (!typed.current) return;
    typed.current = false; useApp.getState().endPreview("Texto en la pizarra");
  }, [editing]);

  useEffect(() => { set({ sel: [], editing: null }); const t = requestAnimationFrame(() => fitBoard(ref.current)); return () => cancelAnimationFrame(t); }, [doc.id, set]);
  useViewCommands((op) => {
    const el = ref.current; if (!el) return;
    if (op === "fit") fitBoard(el);
    else zoomAt(op === "in" ? zoom * 1.25 : op === "out" ? zoom / 1.25 : 1, el.clientWidth / 2, el.clientHeight / 2);
  });

  useEffect(() => {
    const el = ref.current; if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const s = useBoard.getState();
      if (e.ctrlKey || e.metaKey) { const r = el.getBoundingClientRect(); zoomAt(s.zoom * zoomFactor(e), e.clientX - r.left, e.clientY - r.top); }
      else { const [dx, dy] = wheelDelta(e); s.set({ panX: s.panX - dx, panY: s.panY - dy }); }
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const remove = () => {
    const ids = useBoard.getState().sel; if (!ids.length) return;
    useApp.getState().commit("Borrar de la pizarra", (d) => removeItems(d, ids));
    set({ sel: [], editing: null });
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (typing(e.target as HTMLElement, e)) return;
      const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey;
      const eat = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (e.code === "Space") { space.current = true; e.preventDefault(); return; }
      if (e.key === "Delete" || e.key === "Backspace") { eat(); remove(); return; }
      if (mod && k === "0") { eat(); fitBoard(ref.current); return; }
      if (mod && k === "a") { eat(); const d = useApp.getState().doc; if (d) set({ sel: boardItems(d).map((i) => i.id) }); return; }
      if (mod) return;
      if (e.key === "Escape") { eat(); set({ sel: [], tool: "select" }); return; }
      const t = TOOLS.find((x) => x.key.toLowerCase() === k);
      if (t) { eat(); set({ tool: t.id }); return; }
      const step = e.shiftKey ? 10 : 1;
      const dir = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, [number, number]>)[k];
      const ids = useBoard.getState().sel;
      if (dir && ids.length) { eat(); useApp.getState().commit("Mover en la pizarra", (d) => moveItems(d, ids, dir[0] * step, dir[1] * step)); }
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") space.current = false; };
    window.addEventListener("keydown", down, true); window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down, true); window.removeEventListener("keyup", up); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const point = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect(); const s = useBoard.getState();
    return { x: (e.clientX - r.left - s.panX) / s.zoom, y: (e.clientY - r.top - s.panY) / s.zoom };
  };
  const hitId = (e: React.PointerEvent | React.MouseEvent) => (e.target as Element).closest?.("[data-item]")?.getAttribute("data-item") ?? null;
  /** Caja bajo el punto (la de más arriba), para pegar conectores al soltar. */
  const boxAt = (x: number, y: number) => [...items].reverse().find((i): i is BoardBox => isBox(i) && x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h);
  const startEdit = (id: string) => set({ editing: id, sel: [id], tool: "select" });

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as Element).closest?.("textarea")) return;
    if (e.button !== 0 && e.button !== 1) return;
    set({ editing: null });
    const p = point(e), app = useApp.getState(), base = app.doc!;
    try { ref.current!.setPointerCapture?.(e.pointerId); } catch { /* toque reenviado: no hay puntero que capturar */ }
    if (tool === "hand" || space.current || e.button === 1) { drag.current = { kind: "pan", sx: e.clientX, sy: e.clientY, px: panX, py: panY }; return; }
    const hit = hitId(e);
    if (tool === "select") {
      const handle = (e.target as Element).getAttribute("data-handle");
      if (handle) { const b = items.find((i) => i.id === handle) as BoardBox; drag.current = { kind: "resize", id: b.id, x: p.x, y: p.y, w: b.w, h: b.h, base, moved: false }; return; }
      if (!hit) { set({ sel: [] }); drag.current = { kind: "marquee", x: p.x, y: p.y }; return; }
      const ids = e.shiftKey ? (sel.includes(hit) ? sel.filter((s) => s !== hit) : [...sel, hit]) : sel.includes(hit) ? sel : [hit];
      set({ sel: ids });
      drag.current = { kind: "move", ids, x: p.x, y: p.y, base, moved: false, wasSelected: sel.length === 1 && sel[0] === hit, hit };
      return;
    }
    if (tool === "draw") {
      const id = uid("bd"), points: [number, number][] = [[Math.round(p.x), Math.round(p.y)]];
      drag.current = { kind: "draw", id, points, base };
      app.preview((d) => addItem(d, { id, type: "draw", points, color: color === BOARD_COLORS[0] || color === BOARD_COLORS[6] ? "#111111" : color, width: 4 }));
      return;
    }
    if (tool === "link") {
      const from: BoardEnd = hit && items.some((i) => i.id === hit && isBox(i)) ? { id: hit } : { x: Math.round(p.x), y: Math.round(p.y) };
      drag.current = { kind: "link", from, x: p.x, y: p.y }; setPending({ from, x: p.x, y: p.y });
      return;
    }
    const box = newBox(tool, p.x, p.y, tool === "text" ? "#111111" : color);
    if (tool === "note") { box.x = Math.round(p.x - box.w / 2); box.y = Math.round(p.y - box.h / 2); }
    drag.current = { kind: "create", id: box.id, x: p.x, y: p.y, base, sized: false };
    app.preview((d) => addItem(d, box));
  };

  const onMove = (e: React.PointerEvent) => {
    const g = drag.current; if (!g) return;
    const p = point(e), app = useApp.getState();
    if (g.kind === "pan") set({ panX: g.px + e.clientX - g.sx, panY: g.py + e.clientY - g.sy });
    else if (g.kind === "move") {
      const dx = Math.round(p.x - g.x), dy = Math.round(p.y - g.y);
      if (!g.moved && Math.hypot(dx, dy) * zoom < 4) return;
      g.moved = true; app.preview(() => moveItems(g.base, g.ids, dx, dy));
    } else if (g.kind === "resize") {
      g.moved = true;
      app.preview(() => patchItem(g.base, g.id, { w: Math.max(32, Math.round(g.w + p.x - g.x)), h: Math.max(24, Math.round(g.h + p.y - g.y)) }));
    } else if (g.kind === "create") {
      const w = p.x - g.x, h = p.y - g.y;
      if (Math.hypot(w, h) * zoom < 8 || (tool !== "rect" && tool !== "ellipse")) return;
      g.sized = true;
      app.preview((d) => patchItem(d, g.id, { x: Math.round(Math.min(g.x, p.x)), y: Math.round(Math.min(g.y, p.y)), w: Math.max(32, Math.round(Math.abs(w))), h: Math.max(24, Math.round(Math.abs(h))) }));
    } else if (g.kind === "draw") {
      const q: [number, number] = [Math.round(p.x), Math.round(p.y)], last = g.points[g.points.length - 1];
      if (Math.hypot(q[0] - last[0], q[1] - last[1]) < 2) return;
      g.points = [...g.points, q];
      app.preview((d) => patchItem(d, g.id, { points: g.points } as never));
    } else if (g.kind === "link") setPending({ from: g.from, x: p.x, y: p.y });
    else if (g.kind === "marquee") setRubber({ x: Math.min(g.x, p.x), y: Math.min(g.y, p.y), w: Math.abs(p.x - g.x), h: Math.abs(p.y - g.y) });
  };

  const onUp = (e: React.PointerEvent) => {
    const g = drag.current; drag.current = null; if (!g) return;
    const app = useApp.getState(), p = point(e);
    if (g.kind === "move") {
      if (g.moved) app.endPreview("Mover en la pizarra");
      // Tocar otra vez lo ya elegido escribe en ello (sirve también con el dedo).
      else if (g.wasSelected && items.some((i) => i.id === g.hit && isBox(i))) startEdit(g.hit);
    } else if (g.kind === "resize") { if (g.moved) app.endPreview("Cambiar tamaño en la pizarra"); }
    else if (g.kind === "draw") app.endPreview("Trazo en la pizarra");
    else if (g.kind === "create") {
      app.endPreview("Añadir a la pizarra");
      startEdit(g.id);
    } else if (g.kind === "link") {
      setPending(null);
      const to = boxAt(p.x, p.y);
      const end: BoardEnd = to && !("id" in g.from && g.from.id === to.id) ? { id: to.id } : { x: Math.round(p.x), y: Math.round(p.y) };
      if (!to && Math.hypot(p.x - g.x, p.y - g.y) * zoom < 8) return;
      app.commit("Conectar en la pizarra", (d) => addItem(d, { id: uid("bd"), type: "link", from: g.from, to: end, color: "#111111" }));
    } else if (g.kind === "marquee") {
      if (rubber) {
        const inside = items.filter((i) => { const b = boardBounds([i]) ?? { x: 0, y: 0, w: 0, h: 0 }; return i.type !== "link" && b.x < rubber.x + rubber.w && b.x + b.w > rubber.x && b.y < rubber.y + rubber.h && b.y + b.h > rubber.y; });
        set({ sel: inside.map((i) => i.id) });
      }
      setRubber(null);
    }
  };

  const recolor = (c: string) => {
    set({ color: c });
    const ids = useBoard.getState().sel; if (!ids.length) return;
    useApp.getState().commit("Color en la pizarra", (d) => ids.reduce((acc, id) => patchItem(acc, id, { color: c }), d));
  };

  const ed = editing ? (items.find((i) => i.id === editing && isBox(i)) as BoardBox | undefined) : undefined;
  const single = sel.length === 1 ? (items.find((i) => i.id === sel[0]) as BoardItem | undefined) : undefined;
  const grid = 24 * zoom * (zoom < 0.4 ? 4 : 1);

  return (
    <>
      <aside className="toolbar" aria-label="Herramientas de la pizarra">
        {TOOLS.map((t) => (
          <button key={t.id} className={"tool" + (tool === t.id ? " on" : "")} title={`${t.label} (${t.key})`} aria-pressed={tool === t.id} data-board-tool={t.id} onClick={() => set({ tool: t.id, editing: null })}>
            <UiIcon name={t.icon} size={21} />
          </button>
        ))}
      </aside>
      <div ref={ref} className="board-viewport" data-testid="board-viewport" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onDoubleClick={(e) => { const id = hitId(e); if (id && items.some((i) => i.id === id && isBox(i))) startEdit(id); }}
        style={{ backgroundSize: `${grid}px ${grid}px`, backgroundPosition: `${panX}px ${panY}px`, cursor: tool === "hand" ? "grab" : tool === "select" ? "default" : "crosshair" }}>
        <svg width="100%" height="100%">
          <g transform={`translate(${panX} ${panY}) scale(${zoom})`}>
            {items.map((i) => <Item key={i.id} item={i} items={items} hidden={i.id === editing} />)}
            {items.filter((i) => sel.includes(i.id)).map((i) => { const b = boardBounds([i]) ?? boardBounds(items.filter((x) => x.id === i.id)); if (i.type === "link") { const q = linkPoints(items, i); return <line key={"s" + i.id} x1={q.a.x} y1={q.a.y} x2={q.b.x} y2={q.b.y} stroke="var(--accent, #3b82f6)" strokeWidth={6 / zoom} opacity={0.35} />; } return b && <rect key={"s" + i.id} x={b.x - 4 / zoom} y={b.y - 4 / zoom} width={b.w + 8 / zoom} height={b.h + 8 / zoom} fill="none" stroke="var(--accent, #3b82f6)" strokeWidth={1.5 / zoom} pointerEvents="none" />; })}
            {single && isBox(single) && <circle data-handle={single.id} data-testid="board-resize" cx={single.x + single.w + 4 / zoom} cy={single.y + single.h + 4 / zoom} r={8 / zoom} fill="#fff" stroke="var(--accent, #3b82f6)" strokeWidth={2 / zoom} style={{ cursor: "nwse-resize" }} />}
            {pending && (() => { const q = linkPoints(items, { id: "tmp", type: "link", from: pending.from, to: { x: pending.x, y: pending.y }, color: "" }); return <line x1={q.a.x} y1={q.a.y} x2={q.b.x} y2={q.b.y} stroke="var(--accent, #3b82f6)" strokeWidth={2 / zoom} strokeDasharray={`${6 / zoom}`} />; })()}
            {rubber && <rect x={rubber.x} y={rubber.y} width={rubber.w} height={rubber.h} fill="var(--accent, #3b82f6)" opacity={0.12} />}
          </g>
        </svg>
        {ed && (
          <textarea key={ed.id} className="board-edit" data-testid="board-edit" autoFocus defaultValue={ed.text} aria-label="Texto del elemento"
            style={{ left: panX + ed.x * zoom, top: panY + ed.y * zoom, width: ed.w * zoom, height: ed.h * zoom, fontSize: 16 * zoom, color: ed.type === "text" ? ed.color : inkOn(ed.color), background: ed.type === "text" ? "transparent" : ed.color, borderRadius: ed.type === "ellipse" ? "50%" : 6, textAlign: ed.type === "note" || ed.type === "text" ? "left" : "center", padding: `${12 * zoom}px` }}
            onChange={(e) => { typed.current = true; useApp.getState().preview((d) => patchItem(d, ed.id, { text: e.target.value })); }}
            onBlur={() => { if (useBoard.getState().editing === ed.id) set({ editing: null }); }}
            onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); (e.target as HTMLTextAreaElement).blur(); } }} />
        )}
      </div>
      <aside className="sidepanel board-side" aria-label="Color y acciones">
        <Section title="Pizarra">
        <div className="board-swatches" role="group" aria-label="Color">
          {BOARD_COLORS.map((c) => <button key={c} className={"board-swatch" + (color === c ? " on" : "")} style={{ background: c }} aria-label={`Color ${c}`} aria-pressed={color === c} data-testid="board-color" onClick={() => recolor(c)} />)}
        </div>
        <button className="btn sm" disabled={!sel.length} onClick={remove} data-testid="board-delete"><UiIcon name="minus" size={14} /> Borrar</button>
        <button className="btn sm" onClick={() => fitBoard(ref.current)} data-testid="board-fit"><UiIcon name="fit" size={14} /> Ajustar</button>
        <button className="btn sm" onClick={() => void exportBoardPng()} data-testid="board-export"><UiIcon name="download" size={14} /> PNG</button>
        <span className="hint small" data-testid="board-zoom">{Math.round(zoom * 100)}%</span>
        </Section>
      </aside>
    </>
  );
}

function Item({ item: i, items, hidden }: { item: BoardItem; items: BoardItem[]; hidden: boolean }) {
  if (i.type === "draw") return <g data-item={i.id}><path d={drawPath(i)} fill="none" stroke="transparent" strokeWidth={i.width + 16} /><path d={drawPath(i)} fill="none" stroke={i.color} strokeWidth={i.width} strokeLinecap="round" strokeLinejoin="round" /></g>;
  if (i.type === "link") {
    const { a, b } = linkPoints(items, i);
    const ang = Math.atan2(b.y - a.y, b.x - a.x), h = 12;
    return (
      <g data-item={i.id}>
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={20} />
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={i.color} strokeWidth={2} />
        <polygon points={`${b.x},${b.y} ${b.x - h * Math.cos(ang - 0.45)},${b.y - h * Math.sin(ang - 0.45)} ${b.x - h * Math.cos(ang + 0.45)},${b.y - h * Math.sin(ang + 0.45)}`} fill={i.color} />
      </g>
    );
  }
  const lines = hidden ? [] : boardLines(i.text, i.w - 24);
  const start = i.type === "note" || i.type === "text";
  const top = i.type === "note" ? i.y + 28 : i.y + i.h / 2 - ((lines.length - 1) * 20) / 2 + 6;
  return (
    <g data-item={i.id} data-testid="board-item" data-type={i.type}>
      {i.type === "ellipse" ? <ellipse cx={i.x + i.w / 2} cy={i.y + i.h / 2} rx={i.w / 2} ry={i.h / 2} fill={i.color} stroke="#00000022" />
        : <rect x={i.x} y={i.y} width={i.w} height={i.h} rx={i.type === "note" ? 6 : 12} fill={i.type === "text" ? "transparent" : i.color} stroke={i.type === "text" ? "none" : "#00000022"} />}
      {lines.map((t, n) => <text key={n} x={start ? i.x + 12 : i.x + i.w / 2} y={top + n * 20} textAnchor={start ? "start" : "middle"} fontSize={16} fill={i.type === "text" ? i.color : inkOn(i.color)} style={{ userSelect: "none" }}>{t}</text>)}
    </g>
  );
}
