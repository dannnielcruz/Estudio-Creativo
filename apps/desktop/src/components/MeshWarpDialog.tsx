import { useEffect, useRef, useState } from "react";
import { ENVELOPE_PRESETS, defaultWarp, gridPoint, meshWarp, regularGrid, warpMesh, type EnvelopePreset, type EnvelopeWarp } from "@estudio/document";
import { activeRaster, usePhotoDialog } from "../photoOps";
import { layerPixels, meshFunction, meshWarpActive } from "../warpOps";
import { createCanvas } from "../render";
import { Range, Shell } from "./WarpDialogs";

const close = () => usePhotoDialog.getState().open(null);
/** Margen alrededor de la imagen para poder sacar los puntos fuera. */
const PAD = 56;
const DIVISIONS = [2, 3, 4, 5];
const freeMesh = (n: number, points: { x: number; y: number }[]): EnvelopeWarp => ({ type: "mesh", cols: n, rows: n, points });
const clamp = (v: number) => Math.min(1.5, Math.max(-0.5, v));

/** Deformar con malla: arrastrar puntos de una rejilla o usar una forma prediseñada. */
export function MeshWarpDialog() {
  const [warp, setWarp] = useState<EnvelopeWarp>(() => meshWarp(3, 3));
  const [thumb, setThumb] = useState<{ data: Uint8ClampedArray; w: number; h: number } | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ index: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const l = activeRaster(); if (!l) { close(); return; }
    const px = layerPixels(l); if (!px) { close(); return; }
    const s = Math.min(1, 320 / Math.max(l.width, l.height)); const tw = Math.max(1, Math.round(l.width * s)), th = Math.max(1, Math.round(l.height * s));
    const src = createCanvas(l.width, l.height); src.getContext("2d")!.putImageData(px, 0, 0);
    const t = createCanvas(tw, th); const tctx = t.getContext("2d", { willReadFrequently: true })!; tctx.drawImage(src, 0, 0, tw, th);
    setThumb({ data: tctx.getImageData(0, 0, tw, th).data, w: tw, h: th });
  }, []);

  const W = (thumb?.w ?? 200) + PAD * 2, H = (thumb?.h ?? 140) + PAD * 2;

  useEffect(() => {
    if (!thumb || !cv.current) return;
    const ctx = cv.current.getContext("2d")!;
    ctx.clearRect(0, 0, cv.current.width, cv.current.height);
    const r = warpMesh(thumb.data, thumb.w, thumb.h, meshFunction(warp, thumb.w, thumb.h), 32);
    if (!r) return;
    const t = createCanvas(r.width, r.height); const img = t.getContext("2d")!.createImageData(r.width, r.height); img.data.set(r.data); t.getContext("2d")!.putImageData(img, 0, 0);
    ctx.drawImage(t, PAD + r.offsetX, PAD + r.offsetY);
  }, [warp, thumb]);

  // La rejilla que se dibuja: la propia, o la que marca la forma elegida.
  const mesh = warp.type === "mesh" ? warp : null;
  const cols = mesh?.cols ?? 3, rows = mesh?.rows ?? 3;
  const f = thumb ? meshFunction(warp, thumb.w, thumb.h) : null;
  const at = (u: number, v: number): [number, number] => {
    if (!thumb || !f) return [0, 0];
    const [x, y] = f(u * thumb.w, v * thumb.h);
    return [PAD + x, PAD + y];
  };
  const line = (fn: (t: number) => [number, number]) => Array.from({ length: 25 }, (_, i) => fn(i / 24).map((n) => n.toFixed(1)).join(",")).join(" ");
  const points = mesh ? mesh.points : regularGrid(cols, rows).map((p) => {
    const [x, y] = at(p.x, p.y);
    return { x: (x - PAD) / (thumb?.w || 1), y: (y - PAD) / (thumb?.h || 1) };
  });

  /** Mueve un punto (en fracción de la imagen). Desde una forma prediseñada pasa a malla libre conservando la forma. */
  const movePoint = (index: number, du: number, dv: number) => setWarp((w) => {
    const base = w.type === "mesh" ? w : freeMesh(3, meshFromPreset(w, thumb, 3));
    if (base.type !== "mesh") return w;
    return { ...base, points: base.points.map((p, i) => (i === index ? { x: clamp(p.x + du), y: clamp(p.y + dv) } : p)) };
  });

  const down = (index: number) => (e: React.PointerEvent) => {
    e.preventDefault(); (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { index, x: e.clientX, y: e.clientY }; setActive(index);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || !thumb || !svg.current) return;
    const k = W / svg.current.getBoundingClientRect().width;
    movePoint(d.index, ((e.clientX - d.x) * k) / thumb.w, ((e.clientY - d.y) * k) / thumb.h);
    drag.current = { ...d, x: e.clientX, y: e.clientY };
  };
  const up = () => { drag.current = null; };
  const keys = (index: number) => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!d || !thumb) return;
    e.preventDefault(); movePoint(index, (d[0] * step) / thumb.w, (d[1] * step) / thumb.h);
  };

  const choose = (v: string) => {
    if (v === "mesh") setWarp(freeMesh(3, meshFromPreset(warp, thumb, 3)));
    else {
      const prev = warp.type === "preset" ? warp : defaultWarp();
      setWarp({ type: "preset", preset: v as EnvelopePreset, bend: prev.type === "preset" ? prev.bend : 0.5, vertical: prev.type === "preset" && prev.vertical });
    }
  };
  const divide = (n: number) => setWarp((w) => freeMesh(n, meshFromPreset(w, thumb, n)));
  const reset = () => setWarp((w) => (w.type === "mesh" ? meshWarp(w.cols, w.rows) : { ...w, bend: 0 }));
  const apply = () => {
    const identity = warp.type === "mesh" ? warp.points.every((p, i) => Math.hypot(p.x - regularGrid(warp.cols, warp.rows)[i].x, p.y - regularGrid(warp.cols, warp.rows)[i].y) < 1e-6) : !warp.bend;
    if (!identity) meshWarpActive(warp);
    close();
  };

  return (
    <Shell title="Deformar con malla" id="mesh-title" wide onCancel={close} onOk={apply}>
      <div className="photo-fields">
        <label className="opt">Forma
          <select data-testid="mesh-shape" value={warp.type === "mesh" ? "mesh" : warp.preset} onChange={(e) => choose(e.target.value)}>
            <option value="mesh">Malla libre</option>
            {ENVELOPE_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>
        <div style={{ position: "relative", width: `min(100%, ${W}px)`, alignSelf: "center", aspectRatio: `${W} / ${H}`, maxHeight: "none" }}>
          <canvas ref={cv} width={W} height={H} data-testid="mesh-preview" style={{ width: "100%", height: "100%", background: "var(--surface-2, #0001)", borderRadius: "var(--r-box)" }} />
          <svg ref={svg} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", touchAction: "none" }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            {thumb && Array.from({ length: rows + 1 }, (_, j) => <polyline key={"r" + j} points={line((t) => at(t, j / rows))} fill="none" stroke="var(--accent, #3b82f6)" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
            {thumb && Array.from({ length: cols + 1 }, (_, i) => <polyline key={"c" + i} points={line((t) => at(i / cols, t))} fill="none" stroke="var(--accent, #3b82f6)" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
            {thumb && points.map((p, i) => (
              <g key={i} data-testid={`mesh-point-${i}`} role="button" tabIndex={0} aria-label={`Punto ${(i % (cols + 1)) + 1}, fila ${Math.floor(i / (cols + 1)) + 1}`} style={{ cursor: "grab" }} onPointerDown={down(i)} onKeyDown={keys(i)} onFocus={() => setActive(i)}>
                <circle cx={PAD + p.x * thumb.w} cy={PAD + p.y * thumb.h} r={14} fill="transparent" />
                <circle cx={PAD + p.x * thumb.w} cy={PAD + p.y * thumb.h} r={5} fill={active === i ? "var(--accent, #3b82f6)" : "#fff"} stroke="var(--accent, #3b82f6)" strokeWidth={2} />
              </g>
            ))}
          </svg>
        </div>
        {warp.type === "mesh" ? (
          <label className="opt">Divisiones
            <select data-testid="mesh-divisions" value={warp.cols} onChange={(e) => divide(+e.target.value)}>
              {DIVISIONS.map((n) => <option key={n} value={n}>{n} × {n}</option>)}
            </select>
          </label>
        ) : (
          <>
            <Range label="Curvatura" id="mesh-bend" value={Math.round(warp.bend * 100)} min={-100} max={100} unit=" %" onChange={(n) => setWarp({ ...warp, bend: n / 100 })} />
            <label className="opt"><input type="checkbox" data-testid="mesh-vertical" checked={warp.vertical} onChange={(e) => setWarp({ ...warp, vertical: e.target.checked })} /> En vertical</label>
          </>
        )}
        <div><button className="btn sm" data-testid="mesh-reset" onClick={reset}>Restablecer</button></div>
        <p className="hint">Arrastra los puntos (o muévelos con las flechas; con Mayús van más rápido). Se aplica a la capa de pintura activa y a su máscara.</p>
      </div>
    </Shell>
  );
}

/** Puntos de una rejilla `n`×`n` que reproduce la deformación actual (preajuste o malla con otras divisiones). */
function meshFromPreset(warp: EnvelopeWarp, thumb: { w: number; h: number } | null, n: number) {
  if (warp.type === "mesh") return regularGrid(n, n).map((p) => gridPoint(warp.points, warp.cols, warp.rows, p.x, p.y));
  const w = thumb?.w ?? 100, h = thumb?.h ?? 100;
  const f = meshFunction(warp, w, h);
  return regularGrid(n, n).map((p) => { const [x, y] = f(p.x * w, p.y * h); return { x: x / w, y: y / h }; });
}
