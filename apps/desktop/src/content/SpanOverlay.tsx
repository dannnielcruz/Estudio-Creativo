import { useRef, type PointerEvent as RPointerEvent } from "react";
import { approxBox, spanLayers, updateLayer, type Artboard, type Carousel, type StudioDocument } from "@estudio/document";
import { useApp } from "../store";

/** Asas sobre los elementos que cruzan: se arrastran en el escenario (ratón, dedo o lápiz). */
export function SpanOverlay({ doc, car, ab, scale }: { doc: StudioDocument; car: Carousel; ab: Artboard; scale: number }) {
  const preview = useApp((s) => s.preview); const endPreview = useApp((s) => s.endPreview);
  const drag = useRef<{ id: number; layer: string; x: number; y: number; lx: number; ly: number; moved: boolean } | null>(null);
  const down = (layer: string, lx: number, ly: number) => (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, layer, x: e.clientX, y: e.clientY, lx, ly, moved: false };
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    d.moved = true;
    const x = Math.round(d.lx + (e.clientX - d.x) / scale), y = Math.round(d.ly + (e.clientY - d.y) / scale);
    preview((doc) => updateLayer(doc, d.layer, { x, y } as never));
  };
  const up = () => { const d = drag.current; drag.current = null; if (d?.moved) endPreview("Mover elemento que cruza"); };
  return (
    <>
      {spanLayers(doc, car).map((l) => {
        const b = approxBox(l);
        const x = Math.max(b.x, ab.x), y = Math.max(b.y, ab.y);
        const w = Math.min(b.x + b.width, ab.x + ab.width) - x, h = Math.min(b.y + b.height, ab.y + ab.height) - y;
        if (w <= 0 || h <= 0) return null;
        return <div key={l.id} className="ct-span" role="button" aria-label={`Mover «${l.name}»`} data-testid="span-handle" style={{ left: (x - ab.x) * scale, top: (y - ab.y) * scale, width: w * scale, height: h * scale }}
          onPointerDown={down(l.id, l.x, l.y)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />;
      })}
    </>
  );
}
