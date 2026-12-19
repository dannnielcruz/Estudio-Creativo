import { useMeasure, measureText } from "../measureStore";

/** Línea de medida de la herramienta Regla, en coordenadas del documento (dentro de un grupo con la vista aplicada). */
export function MeasureOverlay({ zoom }: { zoom: number }) {
  const { a, b } = useMeasure();
  if (!a || !b || (a.x === b.x && a.y === b.y)) return null;
  const k = 1 / zoom;
  return (
    <g className="measure" data-testid="measure-line" pointerEvents="none">
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="measure-line" vectorEffect="non-scaling-stroke" />
      <circle cx={a.x} cy={a.y} r={4 * k} className="measure-dot" />
      <circle cx={b.x} cy={b.y} r={4 * k} className="measure-dot" />
      <text x={b.x + 8 * k} y={b.y - 8 * k} fontSize={12 * k} className="measure-label">{measureText(a, b)}</text>
    </g>
  );
}
