import type { DocGuide } from "@estudio/document";

export const RULER = 20;

/** Paso de marcas (en px del documento) para que haya al menos ~60 px de pantalla entre etiquetas. */
export function rulerStep(zoom: number): number {
  const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
  return steps.find((s) => s * zoom >= 60) ?? 10000;
}

/** Reglas superior e izquierda. Arrastrar desde una regla crea una guía (lo gestiona CanvasView por `data-ruler`). */
export function Rulers({ zoom, panX, panY, width, height }: { zoom: number; panX: number; panY: number; width: number; height: number }) {
  const step = rulerStep(zoom);
  const marks = (pan: number, len: number, extent: number) => {
    const out: number[] = [];
    const from = Math.max(0, Math.floor((-pan / zoom) / step) * step), to = Math.min(extent, (len - pan) / zoom);
    for (let v = from; v <= to && out.length < 200; v += step) out.push(v);
    return out;
  };
  const vw = typeof window === "undefined" ? 4000 : window.innerWidth, vh = typeof window === "undefined" ? 4000 : window.innerHeight;
  return (
    <>
      <div className="ruler ruler-h" data-ruler="y" data-testid="ruler-h" aria-hidden>
        {marks(panX, vw, width).map((v) => <span key={v} style={{ left: panX + v * zoom }}>{v}</span>)}
      </div>
      <div className="ruler ruler-v" data-ruler="x" data-testid="ruler-v" aria-hidden>
        {marks(panY, vh, height).map((v) => <span key={v} style={{ top: panY + v * zoom }}>{v}</span>)}
      </div>
    </>
  );
}

export const guideKey = (g: DocGuide) => `${g.axis}-${g.id}`;
