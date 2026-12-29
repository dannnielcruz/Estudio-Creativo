import { useEffect, useRef } from "react";
import { exitQuickMask, undoQuickStroke, useQuickMask } from "../quickMask";
import { createCanvas } from "../render";
import { maskValueOf } from "../maskOps";
import { isPenBarrel, isPenEraser } from "../touch/penInput";
import { typing } from "../shortcuts/keys";
import { useApp } from "../store";
import { isRaster } from "../workspaces";

type Pt = { x: number; y: number };
interface Stroke { before: ImageData; layer: HTMLCanvasElement; last: Pt; erase: boolean }

/** Velo rojo sobre lo que NO está seleccionado, y el pincel que lo pinta (negro protege, blanco o borrador seleccionan). */
export function QuickMask({ toDoc }: { toDoc: (e: { clientX: number; clientY: number }) => Pt }) {
  const cover = useQuickMask((s) => s.cover); const version = useQuickMask((s) => s.version);
  const view = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<Stroke | null>(null);
  const space = useRef(false);

  const paintView = () => {
    const c = view.current; if (!c || !cover) return;
    const ctx = c.getContext("2d")!;
    ctx.globalCompositeOperation = "source-over"; ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = "rgba(235,40,60,.5)"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.globalCompositeOperation = "destination-out"; ctx.drawImage(cover, 0, 0);
  };
  useEffect(paintView, [cover, version]);

  useEffect(() => {
    if (!cover) return;
    const h = (e: KeyboardEvent) => {
      if (typing(e.target, e)) return;
      if (e.code === "Space") space.current = true;
      if (e.key === "Enter") exitQuickMask(); else if (e.key === "Escape") exitQuickMask(false);
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") undoQuickStroke();
      else return;
      e.preventDefault(); e.stopImmediatePropagation();
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") space.current = false; };
    window.addEventListener("keydown", h, true); window.addEventListener("keyup", up);
    const un = useApp.subscribe((s, prev) => {
      if (s.doc?.id !== prev.doc?.id || s.screen !== "editor") exitQuickMask(false);
      else if (!isRaster(s.workspace)) exitQuickMask();
    });
    return () => { window.removeEventListener("keydown", h, true); window.removeEventListener("keyup", up); un(); };
  }, [cover]);

  if (!cover) return null;

  /** Estampa el pincel a lo largo del tramo y recompone la cobertura con la opacidad del pincel. */
  const paint = (to: Pt) => {
    const s = stroke.current!; const o = useApp.getState().options;
    const size = s.erase ? o.eraserSize : o.brushSize, r = Math.max(0.5, size / 2);
    const hard = s.erase ? 1 : Math.min(0.99, o.brushHardness / 100);
    const lc = s.layer.getContext("2d")!;
    const dist = Math.hypot(to.x - s.last.x, to.y - s.last.y), steps = Math.max(1, Math.ceil(dist / Math.max(1, r / 4)));
    for (let i = 1; i <= steps; i++) {
      const x = s.last.x + ((to.x - s.last.x) * i) / steps, y = s.last.y + ((to.y - s.last.y) * i) / steps;
      const g = lc.createRadialGradient(x, y, r * hard, x, y, r);
      g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
      lc.fillStyle = g; lc.beginPath(); lc.arc(x, y, r, 0, Math.PI * 2); lc.fill();
    }
    s.last = to;
    const ctx = cover.getContext("2d")!;
    ctx.putImageData(s.before, 0, 0);
    ctx.save(); ctx.globalAlpha = o.brushOpacity / 100;
    ctx.globalCompositeOperation = s.erase || maskValueOf(useApp.getState().fg) >= 128 ? "source-over" : "destination-out";
    ctx.drawImage(s.layer, 0, 0); ctx.restore();
    paintView();
  };

  const down = (e: React.PointerEvent) => {
    const st = useApp.getState(); const tool = st.wsUi[st.workspace].tool;
    if (e.button === 1 || isPenBarrel(e) || space.current || tool === "hand" || tool === "zoom") return; // mover y acercar siguen igual
    e.stopPropagation();
    if ((e.button !== 0 && !isPenEraser(e)) || (tool !== "brush" && tool !== "eraser")) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const before = cover.getContext("2d")!.getImageData(0, 0, cover.width, cover.height);
    const p = toDoc(e);
    stroke.current = { before, layer: createCanvas(cover.width, cover.height), last: p, erase: tool === "eraser" || isPenEraser(e) };
    paint(p);
  };
  const end = () => {
    const s = stroke.current; if (!s) return;
    stroke.current = null; s.layer.width = 0;
    useQuickMask.setState((q) => ({ undo: [...q.undo.slice(-9), s.before], version: q.version + 1 }));
  };

  return <canvas ref={view} className="quick-mask" data-testid="quick-mask" width={cover.width} height={cover.height}
    onPointerDown={down} onPointerMove={(e) => { if (stroke.current) { e.stopPropagation(); paint(toDoc(e)); } }} onPointerUp={end} onPointerCancel={end} />;
}
