import type { DocGuide } from "@estudio/document";
import { useGuides } from "../guideStore";

export const RULER = 20;

/** Paso de marcas (en px del documento) para que haya al menos ~60 px de pantalla entre etiquetas. */
export function rulerStep(zoom: number): number {
  const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
  return steps.find((s) => s * zoom >= 60) ?? 10000;
}

/** Reglas superior e izquierda. Arrastrar desde una regla crea una guía (lo gestiona CanvasView por `data-ruler`). */
export function Rulers({ zoom, panX, panY, width, height, free = false, frame = false }: { zoom: number; panX: number; panY: number; width: number; height: number; free?: boolean; frame?: boolean }) {
  const step = rulerStep(zoom);
  const marks = (pan: number, len: number, extent: number) => {
    const out: number[] = [];
    const from = free ? Math.floor(-pan / zoom / step) * step : Math.max(0, Math.floor(-pan / zoom / step) * step);
    const to = free ? (len - pan) / zoom : Math.min(extent, (len - pan) / zoom);
    for (let v = from; v <= to && out.length < 200; v += step) out.push(v);
    return out;
  };
  const vw = frame ? width * zoom : typeof window === "undefined" ? 4000 : window.innerWidth, vh = frame ? height * zoom : typeof window === "undefined" ? 4000 : window.innerHeight;
  return (
    <>
      <div className={"ruler ruler-h" + (frame ? " ruler-frame" : "")} data-ruler="y" data-testid="ruler-h" aria-hidden>
        {marks(panX, vw, width).map((v) => <span key={v} style={{ left: panX + v * zoom }}>{v}</span>)}
      </div>
      <div className={"ruler ruler-v" + (frame ? " ruler-frame" : "")} data-ruler="x" data-testid="ruler-v" aria-hidden>
        {marks(panY, vh, height).map((v) => <span key={v} style={{ top: panY + v * zoom }}>{v}</span>)}
      </div>
    </>
  );
}

export const guideKey = (g: DocGuide) => `${g.axis}-${g.id}`;

/** Guías dibujadas en coordenadas del documento (dentro de un grupo con la transformación de la vista). */
export function GuideLines({ guides, zoom }: { guides: DocGuide[]; zoom: number }) {
  const E = 50000;
  const { hidden, locked } = useGuides();
  if (hidden) return null;
  return (
    <>
      {guides.map((g) => g.axis === "x"
        ? <g key={guideKey(g)}><line className="guide-line" x1={g.pos} x2={g.pos} y1={-E} y2={E} vectorEffect="non-scaling-stroke" />
            <line className="guide-hit" data-guide={locked ? undefined : g.id} data-testid="guide" x1={g.pos} x2={g.pos} y1={-E} y2={E} strokeWidth={8 / zoom} style={{ cursor: locked ? "default" : "col-resize", pointerEvents: locked ? "none" : undefined }} /></g>
        : <g key={guideKey(g)}><line className="guide-line" y1={g.pos} y2={g.pos} x1={-E} x2={E} vectorEffect="non-scaling-stroke" />
            <line className="guide-hit" data-guide={locked ? undefined : g.id} data-testid="guide" y1={g.pos} y2={g.pos} x1={-E} x2={E} strokeWidth={8 / zoom} style={{ cursor: locked ? "default" : "row-resize", pointerEvents: locked ? "none" : undefined }} /></g>)}
    </>
  );
}
