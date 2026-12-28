import { useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { approxBox, carouselSlides, spanLayers, updateLayer, type Artboard, type Carousel, type StudioDocument } from "@estudio/document";
import { useApp } from "../store";
import { createSnapper, snapDrag, type Snapper } from "../snapping";
import { SnapOverlay } from "../components/SnapOverlay";

/** Asas sobre los elementos que cruzan: se arrastran en el escenario (ratón, dedo o lápiz). */
export function SpanOverlay({ doc, car, ab, scale }: { doc: StudioDocument; car: Carousel; ab: Artboard; scale: number }) {
  const [, setEnded] = useState(0);
  const preview = useApp((s) => s.preview); const endPreview = useApp((s) => s.endPreview);
  const drag = useRef<{ id: number; layer: string; x: number; y: number; lx: number; ly: number; moved: boolean; snap: Snapper } | null>(null);
  const down = (layer: string, lx: number, ly: number) => (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
    // Blancos del imán: las láminas (bordes y centro) y los demás elementos visibles.
    const slides = carouselSlides(doc, car).map((a) => ({ x: a.x, y: a.y, width: a.width, height: a.height }));
    const target = doc.layers.find((l) => l.id === layer)!;
    const objects = doc.layers.filter((l) => l.id !== layer && l.visible).map((l) => approxBox(l)).filter((b) => !slides.some((a) => b.width >= a.width * 0.98 && b.height >= a.height * 0.98));
    const all = useApp.getState().snapEdges;
    drag.current = { id: e.pointerId, layer, x: e.clientX, y: e.clientY, lx, ly, moved: false, snap: createSnapper(approxBox(target), all ? { canvas: slides, objects } : {}) };
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    d.moved = true;
    const r = snapDrag(d.snap, (e.clientX - d.x) / scale, (e.clientY - d.y) / scale, scale, e);
    const x = Math.round(d.lx + r.dx), y = Math.round(d.ly + r.dy);
    preview((doc) => updateLayer(doc, d.layer, { x, y } as never));
  };
  const up = () => { const d = drag.current; drag.current = null; setEnded((n) => n + 1); if (d?.moved) endPreview("Mover elemento que cruza"); };
  return (
    <>
      <svg className="ct-snap" viewBox={`${ab.x} ${ab.y} ${ab.width} ${ab.height}`} width={ab.width * scale} height={ab.height * scale}>
        <SnapOverlay snap={drag.current?.snap.last ?? null} zoom={scale} />
      </svg>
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
