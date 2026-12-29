import { useRef, useState } from "react";
import { rotatedRect } from "@estudio/document";
import { createSnapper, docTargets, snapDrag, type Snapper } from "../snapping";
import { useApp } from "../store";
import { SnapOverlay } from "./SnapOverlay";
import { dragHandle, moveBox, rotateTo, toDoc as boxToDoc, type TBox, type THandle } from "../transformMath";
import { pushTransformStep, setTransformBox, useTransform } from "../transformOps";

const HANDLES: THandle[] = [
  { hx: -1, hy: -1 }, { hx: 0, hy: -1 }, { hx: 1, hy: -1 }, { hx: 1, hy: 0 }, { hx: 1, hy: 1 }, { hx: 0, hy: 1 }, { hx: -1, hy: 1 }, { hx: -1, hy: 0 },
];
const CURSORS: Record<string, string> = { "-1,-1": "nwse-resize", "1,1": "nwse-resize", "1,-1": "nesw-resize", "-1,1": "nesw-resize", "0,-1": "ns-resize", "0,1": "ns-resize", "1,0": "ew-resize", "-1,0": "ew-resize" };

type Drag = { kind: "handle"; h: THandle; box: TBox } | { kind: "rotate"; box: TBox; a0: number } | { kind: "move"; box: TBox; x0: number; y0: number };

/**
 * Cuadro de transformación libre sobre la capa activa. Tiradores: esquinas y bordes (estirar), fuera de las esquinas (girar), dentro (mover).
 * Mayús = mantener proporción (o soltar si la casilla de la barra está activa), Alt = desde el centro, Mayús al girar = de 15° en 15°.
 */
export function FreeTransform({ zoom, toDoc }: { zoom: number; toDoc(e: { clientX: number; clientY: number }): { x: number; y: number } }) {
  const box = useTransform((s) => s.box); const active = useTransform((s) => s.active);
  const drag = useRef<Drag | null>(null);
  const snapper = useRef<Snapper | null>(null);
  const [, setEnded] = useState(0);
  if (!active || !box) return null;
  const u = 1 / zoom; // tamaño constante en pantalla
  const hs = 5 * u, rotR = 26 * u;
  const corners = [boxToDoc(box, -box.w / 2, -box.h / 2), boxToDoc(box, box.w / 2, -box.h / 2), boxToDoc(box, box.w / 2, box.h / 2), boxToDoc(box, -box.w / 2, box.h / 2)];
  const start = (d: Drag) => (e: React.PointerEvent) => { e.stopPropagation(); e.preventDefault(); (e.currentTarget as Element).setPointerCapture(e.pointerId); pushTransformStep(); drag.current = d; };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return; e.stopPropagation();
    const p = toDoc(e); const keepDefault = useTransform.getState().keep;
    if (d.kind === "handle") setTransformBox(dragHandle(d.box, d.h, p.x, p.y, { keep: e.shiftKey ? !keepDefault : keepDefault, center: e.altKey }));
    else if (d.kind === "rotate") setTransformBox(rotateTo(d.box, d.a0, d.box.rot, p.x, p.y, e.shiftKey));
    else {
      let dx = p.x - d.x0, dy = p.y - d.y0;
      const t = useTransform.getState();
      if (!snapper.current && t.layerId) {
        const doc = useApp.getState().doc!;
        const b = d.box;
        snapper.current = createSnapper(rotatedRect({ x: b.cx - b.w / 2, y: b.cy - b.h / 2, width: b.w, height: b.h }, b.rot), docTargets(doc, new Set([t.layerId]), { grid: useApp.getState().gridSize }));
      }
      if (snapper.current) ({ dx, dy } = snapDrag(snapper.current, dx, dy, zoom, e));
      setTransformBox(moveBox(d.box, dx, dy));
    }
  };
  const end = (e: React.PointerEvent) => { if (drag.current) { e.stopPropagation(); drag.current = null; snapper.current = null; setEnded((n) => n + 1); } };
  const poly = corners.map((c) => `${c.x},${c.y}`).join(" ");
  return (
    <svg className="overlay free-transform" data-testid="free-transform" width="100%" height="100%" style={{ overflow: "visible", position: "absolute", left: 0, top: 0, pointerEvents: "none" }}
      onPointerMove={onMove} onPointerUp={end} onPointerCancel={end}>
      <polygon points={poly} className="ft-box" fill="rgba(0,0,0,0.001)" style={{ pointerEvents: "all", cursor: "move" }} vectorEffect="non-scaling-stroke" data-testid="ft-body"
        onPointerDown={(e) => { const p = toDoc(e); start({ kind: "move", box, x0: p.x, y0: p.y })(e); }} />
      {corners.map((c, i) => (
        <circle key={"r" + i} cx={c.x} cy={c.y} r={rotR} fill="rgba(0,0,0,0.001)" style={{ pointerEvents: "all", cursor: "alias" }} data-testid="ft-rotate"
          onPointerDown={(e) => { const p = toDoc(e); start({ kind: "rotate", box, a0: Math.atan2(p.y - box.cy, p.x - box.cx) })(e); }} />
      ))}
      {HANDLES.map((h) => {
        const c = boxToDoc(box, (h.hx * box.w) / 2, (h.hy * box.h) / 2);
        return <rect key={`${h.hx},${h.hy}`} x={c.x - hs} y={c.y - hs} width={hs * 2} height={hs * 2} className="ft-handle" data-handle={`${h.hx},${h.hy}`} vectorEffect="non-scaling-stroke"
          transform={`rotate(${box.rot} ${c.x} ${c.y})`} style={{ pointerEvents: "all", cursor: CURSORS[`${h.hx},${h.hy}`] }}
          onPointerDown={start({ kind: "handle", h, box })} />;
      })}
      <SnapOverlay snap={snapper.current?.last ?? null} zoom={zoom} />
    </svg>
  );
}
