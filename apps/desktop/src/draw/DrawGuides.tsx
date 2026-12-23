import { useApp } from "../store";
import { useDraw, vanishingPoints } from "./drawStore";

/** Ejes de simetría y puntos de fuga sobre el lienzo, solo en el modo de dibujo. */
export function DrawGuides({ width, height, zoom, toDoc }: { width: number; height: number; zoom: number; toDoc(e: { clientX: number; clientY: number }): { x: number; y: number } }) {
  const s = useDraw();
  const painting = useApp((a) => { const t = a.wsUi[a.workspace].tool; return t === "brush" || t === "eraser"; });
  if (!s.active || !painting) return null;
  const cx = width / 2, cy = height / 2, r = Math.hypot(width, height) / 2;
  const axes: [number, number, number, number][] = [];
  if (s.symmetry === "vertical" || s.symmetry === "both") axes.push([cx, 0, cx, height]);
  if (s.symmetry === "horizontal" || s.symmetry === "both") axes.push([0, cy, width, cy]);
  if (s.symmetry === "radial") for (let i = 0; i < s.spokes; i++) { const a = (2 * Math.PI * i) / s.spokes; axes.push([cx, cy, cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  const vps = vanishingPoints(s, width, height);
  return (
    <g className="draw-guides">
      {axes.map(([x1, y1, x2, y2], i) => <line key={i} className="draw-axis" x1={x1} y1={y1} x2={x2} y2={y2} vectorEffect="non-scaling-stroke" />)}
      {vps.map((v, i) => (
        <g key={i}>
          {Array.from({ length: 12 }, (_, k) => { const a = (Math.PI * k) / 12, l = r * 4; return <line key={k} className="draw-ray" x1={v.x - Math.cos(a) * l} y1={v.y - Math.sin(a) * l} x2={v.x + Math.cos(a) * l} y2={v.y + Math.sin(a) * l} vectorEffect="non-scaling-stroke" />; })}
          <circle className="draw-vp" data-testid={`draw-vp-${i}`} cx={v.x} cy={v.y} r={16 / zoom} vectorEffect="non-scaling-stroke"
            onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerMove={(e) => { e.stopPropagation(); if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const next = vanishingPoints(s, width, height); next[i] = toDoc(e); s.set({ vps: next }); }}
            onPointerUp={(e) => e.stopPropagation()} />
        </g>
      ))}
    </g>
  );
}
