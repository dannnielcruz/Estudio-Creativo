import { useEffect, useRef, useState } from "react";
import { rectifySize, type Quad } from "@estudio/document";
import { activeRaster, usePhotoDialog } from "../photoOps";
import { layerPixels, perspectiveCropActive } from "../warpOps";
import { createCanvas } from "../render";
import { Shell } from "./WarpDialogs";

const close = () => usePhotoDialog.getState().open(null);
/** Esquinas iniciales, en fracción de la imagen. */
const START: Quad = [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]];
const NAMES = ["superior izquierda", "superior derecha", "inferior derecha", "inferior izquierda"];
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Recortar en perspectiva: marcar las cuatro esquinas de un documento, cuadro o fachada y enderezarlo. */
export function PerspCropDialog() {
  const [quad, setQuad] = useState<Quad>(START);
  const [size, setSize] = useState<{ w: number; h: number; lw: number; lh: number } | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ index: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const l = activeRaster(); const px = l && layerPixels(l);
    if (!l || !px) { close(); return; }
    const s = Math.min(6, 420 / Math.max(l.width, l.height));
    setSize({ w: Math.max(1, Math.round(l.width * s)), h: Math.max(1, Math.round(l.height * s)), lw: l.width, lh: l.height });
  }, []);

  useEffect(() => {
    const l = activeRaster(); if (!size || !l || !cv.current) return;
    const px = layerPixels(l); if (!px) return;
    const src = createCanvas(l.width, l.height); src.getContext("2d")!.putImageData(px, 0, 0);
    cv.current.getContext("2d")!.drawImage(src, 0, 0, size.w, size.h);
  }, [size]);

  const inPixels = () => quad.map(([x, y]) => [x * size!.lw, y * size!.lh]) as Quad;
  const movePoint = (index: number, du: number, dv: number) =>
    setQuad((q) => q.map(([x, y], i) => (i === index ? [clamp(x + du), clamp(y + dv)] : [x, y])) as Quad);
  const down = (index: number) => (e: React.PointerEvent) => {
    e.preventDefault(); (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { index, x: e.clientX, y: e.clientY }; setActive(index);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || !size || !svg.current) return;
    const k = size.w / svg.current.getBoundingClientRect().width;
    movePoint(d.index, ((e.clientX - d.x) * k) / size.w, ((e.clientY - d.y) * k) / size.h);
    drag.current = { ...d, x: e.clientX, y: e.clientY };
  };
  const keys = (index: number) => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!d || !size) return;
    e.preventDefault(); movePoint(index, (d[0] * step) / size.lw, (d[1] * step) / size.lh);
  };
  const out = size ? rectifySize(inPixels()) : null;

  return (
    <Shell title="Recortar en perspectiva" id="persp-title" wide onCancel={close} onOk={() => { if (size) perspectiveCropActive(inPixels()); close(); }}>
      <div className="photo-fields">
        {size && (
          <div style={{ position: "relative", width: `min(100%, ${size.w}px)`, alignSelf: "center", aspectRatio: `${size.w} / ${size.h}`, margin: 8 }}>
            <canvas ref={cv} width={size.w} height={size.h} style={{ width: "100%", height: "100%", borderRadius: "var(--r-box)" }} />
            <svg ref={svg} viewBox={`0 0 ${size.w} ${size.h}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", touchAction: "none" }} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
              <polygon points={quad.map(([x, y]) => `${x * size.w},${y * size.h}`).join(" ")} fill="none" stroke="var(--accent, #3b82f6)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              {quad.map(([x, y], i) => (
                <g key={i} data-testid={`persp-point-${i}`} role="button" tabIndex={0} aria-label={`Esquina ${NAMES[i]}`} style={{ cursor: "grab" }} onPointerDown={down(i)} onKeyDown={keys(i)} onFocus={() => setActive(i)}>
                  <circle cx={x * size.w} cy={y * size.h} r={16} fill="transparent" />
                  <circle cx={x * size.w} cy={y * size.h} r={6} fill={active === i ? "var(--accent, #3b82f6)" : "#fff"} stroke="var(--accent, #3b82f6)" strokeWidth={2} />
                </g>
              ))}
            </svg>
          </div>
        )}
        {out && <p className="hint" data-testid="persp-size">Resultado: {out.width} × {out.height} px</p>}
        <div><button className="btn sm" onClick={() => setQuad(START)}>Restablecer</button></div>
        <p className="hint">Lleva cada punto a una esquina del documento, cuadro o fachada (también con las flechas). Se aplica a la capa de pintura activa; si es la única capa, el lienzo toma el mismo tamaño.</p>
      </div>
    </Shell>
  );
}
