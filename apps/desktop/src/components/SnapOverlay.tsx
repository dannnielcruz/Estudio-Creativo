import type { SmartSnap } from "@estudio/document";

/** Guías automáticas y separaciones iguales, en coordenadas del documento (dentro del SVG del lienzo). */
export function SnapOverlay({ snap, zoom }: { snap: Pick<SmartSnap, "lines" | "gaps"> | null; zoom: number }) {
  if (!snap) return null;
  const tick = 5 / zoom;
  return (
    <g className="snap-overlay" pointerEvents="none">
      {snap.lines.map((l) => (
        <line key={`${l.axis}${l.pos}`} className="snap-line" data-guide={l.axis}
          x1={l.axis === "x" ? l.pos : l.a} x2={l.axis === "x" ? l.pos : l.b}
          y1={l.axis === "x" ? l.a : l.pos} y2={l.axis === "x" ? l.b : l.pos} vectorEffect="non-scaling-stroke" />
      ))}
      {snap.gaps.map((g) => {
        const h = g.axis === "x", mid = (g.from + g.to) / 2;
        const d = h
          ? `M${g.from} ${g.at}H${g.to}M${g.from} ${g.at - tick}v${tick * 2}M${g.to} ${g.at - tick}v${tick * 2}`
          : `M${g.at} ${g.from}V${g.to}M${g.at - tick} ${g.from}h${tick * 2}M${g.at - tick} ${g.to}h${tick * 2}`;
        return (
          <g key={`${g.axis}${g.from}`} data-testid="snap-gap">
            <path className="snap-gap" d={d} vectorEffect="non-scaling-stroke" />
            <text className="snap-gap-label" x={h ? mid : g.at + tick * 1.6} y={h ? g.at - tick * 1.6 : mid} fontSize={11 / zoom}
              strokeWidth={3 / zoom} textAnchor={h ? "middle" : "start"} dominantBaseline={h ? "auto" : "middle"}>{Math.round(g.to - g.from)}</text>
          </g>
        );
      })}
    </g>
  );
}
