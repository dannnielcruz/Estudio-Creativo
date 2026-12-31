import { useEffect, useRef, useState } from "react";
import { ENVELOPE_PRESETS, defaultWarp, gridPoint, isFlatMesh, meshWarp, regularGrid, warpFunction, warpMesh, updateLayer, type Box, type EnvelopePreset, type EnvelopeWarp, type TextLayer } from "@estudio/document";
import { useApp } from "../store";
import { activeRaster, usePhotoDialog } from "../photoOps";
import { layerPixels, meshWarpActive } from "../warpOps";
import { createCanvas, flatTextImage } from "../render";
import { Range, Shell } from "./WarpDialogs";

const close = () => usePhotoDialog.getState().open(null);
/** Margen alrededor de la imagen para poder sacar los puntos fuera. */
const PAD = 56;
const DIVISIONS = [2, 3, 4, 5];
const freeMesh = (n: number, points: { x: number; y: number }[]): EnvelopeWarp => ({ type: "mesh", cols: n, rows: n, points });
const clamp = (v: number) => Math.min(1.5, Math.max(-0.5, v));

/** Lo que se deforma: la imagen y la caja (en sus píxeles) a la que se refiere la malla. */
interface Thumb { data: Uint8ClampedArray; w: number; h: number; box: Box }

/** Función píxel→píxel sobre la miniatura. */
function thumbFunction(warp: EnvelopeWarp, box: Box) {
  const f = warpFunction(warp, box);
  return (x: number, y: number): [number, number] => { const q = f({ x, y }); return [q.x, q.y]; };
}

/** Deformar con malla: arrastrar puntos de una rejilla o usar una forma prediseñada. */
export function MeshWarpDialog() {
  const load = (): Thumb | null => {
    const l = activeRaster(); if (!l) return null;
    const px = layerPixels(l); if (!px) return null;
    const s = Math.min(1, 320 / Math.max(l.width, l.height)); const tw = Math.max(1, Math.round(l.width * s)), th = Math.max(1, Math.round(l.height * s));
    const src = createCanvas(l.width, l.height); src.getContext("2d")!.putImageData(px, 0, 0);
    const t = createCanvas(tw, th); const tctx = t.getContext("2d", { willReadFrequently: true })!; tctx.drawImage(src, 0, 0, tw, th);
    return { data: tctx.getImageData(0, 0, tw, th).data, w: tw, h: th, box: { x: 0, y: 0, width: tw, height: th } };
  };
  const apply = (warp: EnvelopeWarp) => {
    const identity = warp.type === "mesh" ? isFlatMesh(warp) : !warp.bend;
    if (!identity) meshWarpActive(warp);
  };
  return <MeshEditor load={load} apply={apply} initial={meshWarp(3, 3)} presets title="Deformar con malla" hint="Se aplica a la capa de pintura activa y a su máscara." />;
}

/** Malla libre sobre un texto: se guarda en la capa y el texto sigue siendo editable. */
export function TextMeshDialog() {
  const layer = useApp.getState().doc?.layers.find((l): l is TextLayer => l.id === useApp.getState().activeLayerId && l.kind === "text");
  const load = (): Thumb | null => (layer ? flatTextImage(layer, 360) : null);
  const current = layer?.warp;
  const initial: EnvelopeWarp = current?.mesh ? { type: "mesh", ...current.mesh } : meshWarp(3, 3);
  const apply = (warp: EnvelopeWarp) => {
    if (!layer || warp.type !== "mesh") return;
    const mesh = { cols: warp.cols, rows: warp.rows, points: warp.points };
    const next = isFlatMesh(mesh) ? undefined : { preset: current?.preset ?? ("arc" as const), bend: 0, vertical: false, mesh };
    useApp.getState().commit("Malla libre del texto", (d) => updateLayer(d, layer.id, { warp: next } as Partial<TextLayer>));
  };
  return <MeshEditor load={load} apply={apply} initial={initial} fromPreset={current && !current.mesh ? { type: "preset", preset: current.preset, bend: current.bend, vertical: current.vertical } : undefined} title="Malla libre del texto" hint="El texto sigue siendo editable." />;
}

function MeshEditor({ load, apply: onApply, initial, fromPreset, presets = false, title, hint }: { load: () => Thumb | null; apply: (w: EnvelopeWarp) => void; initial: EnvelopeWarp; fromPreset?: EnvelopeWarp; presets?: boolean; title: string; hint: string }) {
  const [warp, setWarp] = useState<EnvelopeWarp>(() => initial);
  const [thumb, setThumb] = useState<Thumb | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ index: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const t = load(); if (!t) { close(); return; }
    setThumb(t);
    // Al pasar de una forma prediseñada a malla libre se parte de esa misma forma.
    if (fromPreset) setWarp(freeMesh(3, meshFromPreset(fromPreset, t, 3)));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const W = (thumb?.w ?? 200) + PAD * 2, H = (thumb?.h ?? 140) + PAD * 2;

  useEffect(() => {
    if (!thumb || !cv.current) return;
    const ctx = cv.current.getContext("2d")!;
    ctx.clearRect(0, 0, cv.current.width, cv.current.height);
    const r = warpMesh(thumb.data, thumb.w, thumb.h, thumbFunction(warp, thumb.box), 32);
    if (!r) return;
    const t = createCanvas(r.width, r.height); const img = t.getContext("2d")!.createImageData(r.width, r.height); img.data.set(r.data); t.getContext("2d")!.putImageData(img, 0, 0);
    ctx.drawImage(t, PAD + r.offsetX, PAD + r.offsetY);
  }, [warp, thumb]);

  // La rejilla que se dibuja: la propia, o la que marca la forma elegida.
  const mesh = warp.type === "mesh" ? warp : null;
  const cols = mesh?.cols ?? 3, rows = mesh?.rows ?? 3;
  const f = thumb ? thumbFunction(warp, thumb.box) : null;
  const box = thumb?.box ?? { x: 0, y: 0, width: 1, height: 1 };
  const at = (u: number, v: number): [number, number] => {
    if (!thumb || !f) return [0, 0];
    const [x, y] = f(box.x + u * box.width, box.y + v * box.height);
    return [PAD + x, PAD + y];
  };
  const line = (fn: (t: number) => [number, number]) => Array.from({ length: 25 }, (_, i) => fn(i / 24).map((n) => n.toFixed(1)).join(",")).join(" ");
  const points = mesh ? mesh.points : regularGrid(cols, rows).map((p) => {
    const [x, y] = at(p.x, p.y);
    return { x: (x - PAD - box.x) / box.width, y: (y - PAD - box.y) / box.height };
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
    movePoint(d.index, ((e.clientX - d.x) * k) / thumb.box.width, ((e.clientY - d.y) * k) / thumb.box.height);
    drag.current = { ...d, x: e.clientX, y: e.clientY };
  };
  const up = () => { drag.current = null; };
  const keys = (index: number) => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!d || !thumb) return;
    e.preventDefault(); e.stopPropagation(); movePoint(index, (d[0] * step) / thumb.box.width, (d[1] * step) / thumb.box.height);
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
  const apply = () => { onApply(warp); close(); };

  return (
    <Shell title={title} id="mesh-title" wide onCancel={close} onOk={apply}>
      <div className="photo-fields">
        {presets && <label className="opt">Forma
          <select data-testid="mesh-shape" value={warp.type === "mesh" ? "mesh" : warp.preset} onChange={(e) => choose(e.target.value)}>
            <option value="mesh">Malla libre</option>
            {ENVELOPE_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>}
        <div style={{ position: "relative", width: `min(100%, ${W}px)`, alignSelf: "center", aspectRatio: `${W} / ${H}`, maxHeight: "none" }}>
          <canvas ref={cv} width={W} height={H} data-testid="mesh-preview" style={{ width: "100%", height: "100%", background: "var(--surface-2, #0001)", borderRadius: "var(--r-box)" }} />
          <svg ref={svg} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", touchAction: "none" }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            {thumb && Array.from({ length: rows + 1 }, (_, j) => <polyline key={"r" + j} points={line((t) => at(t, j / rows))} fill="none" stroke="var(--accent, #3b82f6)" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
            {thumb && Array.from({ length: cols + 1 }, (_, i) => <polyline key={"c" + i} points={line((t) => at(i / cols, t))} fill="none" stroke="var(--accent, #3b82f6)" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
            {thumb && points.map((p, i) => (
              <g key={i} data-testid={`mesh-point-${i}`} role="button" tabIndex={0} aria-label={`Punto ${(i % (cols + 1)) + 1}, fila ${Math.floor(i / (cols + 1)) + 1}`} style={{ cursor: "grab" }} onPointerDown={down(i)} onKeyDown={keys(i)} onFocus={() => setActive(i)}>
                <circle cx={PAD + box.x + p.x * box.width} cy={PAD + box.y + p.y * box.height} r={14} fill="transparent" />
                <circle cx={PAD + box.x + p.x * box.width} cy={PAD + box.y + p.y * box.height} r={5} fill={active === i ? "var(--accent, #3b82f6)" : "#fff"} stroke="var(--accent, #3b82f6)" strokeWidth={2} />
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
        <p className="hint">Arrastra los puntos (o muévelos con las flechas; con Mayús van más rápido). {hint}</p>
      </div>
    </Shell>
  );
}

/** Puntos de una rejilla `n`×`n` que reproduce la deformación actual (preajuste o malla con otras divisiones). */
function meshFromPreset(warp: EnvelopeWarp, thumb: Thumb | null, n: number) {
  if (warp.type === "mesh") return regularGrid(n, n).map((p) => gridPoint(warp.points, warp.cols, warp.rows, p.x, p.y));
  const box = thumb?.box ?? { x: 0, y: 0, width: 100, height: 100 };
  const f = thumbFunction(warp, box);
  return regularGrid(n, n).map((p) => { const [x, y] = f(box.x + p.x * box.width, box.y + p.y * box.height); return { x: (x - box.x) / box.width, y: (y - box.y) / box.height }; });
}
