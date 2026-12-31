import { useEffect, useRef, useState } from "react";
import { MAX_PINS, pinsMoved, puppetFunction, warpMesh, type PuppetPin } from "@estudio/document";
import { activeRaster, usePhotoDialog } from "../photoOps";
import { layerPixels, puppetWarpActive } from "../warpOps";
import { createCanvas } from "../render";
import { useApp } from "../store";
import { Shell } from "./WarpDialogs";

const close = () => usePhotoDialog.getState().open(null);
const PAD = 64;
const SIDE = 420;

/** Marioneta: se ponen chinchetas sobre la imagen y se arrastran; lo que hay alrededor las sigue. */
export function PuppetDialog() {
  const [thumb, setThumb] = useState<{ data: Uint8ClampedArray; w: number; h: number; s: number } | null>(null);
  const [pins, setPins] = useState<PuppetPin[]>([]);
  const [active, setActive] = useState<number | null>(null);
  const [showPins, setShowPins] = useState(true);
  const cv = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ index: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const l = activeRaster(); if (!l) { close(); return; }
    const px = layerPixels(l); if (!px) { close(); return; }
    const s = Math.min(1, SIDE / Math.max(l.width, l.height)); const w = Math.max(1, Math.round(l.width * s)), h = Math.max(1, Math.round(l.height * s));
    const src = createCanvas(l.width, l.height); src.getContext("2d")!.putImageData(px, 0, 0);
    const t = createCanvas(w, h); const tctx = t.getContext("2d", { willReadFrequently: true })!; tctx.drawImage(src, 0, 0, w, h);
    setThumb({ data: tctx.getImageData(0, 0, w, h).data, w, h, s: w / l.width });
  }, []);

  const W = (thumb?.w ?? 200) + PAD * 2, H = (thumb?.h ?? 140) + PAD * 2;

  useEffect(() => {
    if (!thumb || !cv.current) return;
    const ctx = cv.current.getContext("2d")!;
    ctx.clearRect(0, 0, cv.current.width, cv.current.height);
    const r = warpMesh(thumb.data, thumb.w, thumb.h, puppetFunction(pins), 40);
    if (!r) return;
    const t = createCanvas(r.width, r.height); const img = t.getContext("2d")!.createImageData(r.width, r.height); img.data.set(r.data); t.getContext("2d")!.putImageData(img, 0, 0);
    ctx.drawImage(t, PAD + r.offsetX, PAD + r.offsetY);
  }, [pins, thumb]);

  /** Posición del puntero en píxeles de la miniatura. */
  const at = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W - PAD, y: ((e.clientY - r.top) / r.height) * H - PAD };
  };
  const move = (index: number, dx: number, dy: number) => setPins((list) => list.map((p, i) => (i === index ? { ...p, tx: p.tx + dx, ty: p.ty + dy } : p)));

  const addPin = (e: React.PointerEvent) => {
    if (!thumb || pins.length >= MAX_PINS) return;
    const p = at(e);
    if (p.x < 0 || p.y < 0 || p.x > thumb.w || p.y > thumb.h) return;
    // La chincheta se clava en el punto del original que ahora está ahí (aproximado hacia atrás).
    const f = puppetFunction(pins);
    let ox = p.x, oy = p.y;
    for (let i = 0; i < 12; i++) { const [x, y] = f(ox, oy); ox += p.x - x; oy += p.y - y; }
    setPins([...pins, { x: ox, y: oy, tx: p.x, ty: p.y }]);
    setActive(pins.length);
    drag.current = { index: pins.length, x: e.clientX, y: e.clientY };
    svg.current!.setPointerCapture(e.pointerId);
  };
  const down = (index: number) => (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation(); svg.current!.setPointerCapture(e.pointerId);
    drag.current = { index, x: e.clientX, y: e.clientY }; setActive(index);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || !svg.current) return;
    const k = W / svg.current.getBoundingClientRect().width;
    move(d.index, (e.clientX - d.x) * k, (e.clientY - d.y) * k);
    drag.current = { ...d, x: e.clientX, y: e.clientY };
  };
  const up = () => { drag.current = null; };
  const remove = (index: number) => { setPins((list) => list.filter((_, i) => i !== index)); setActive(null); };
  const keys = (index: number) => (e: React.KeyboardEvent) => {
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); e.stopPropagation(); remove(index); return; }
    const step = e.shiftKey ? 10 : 1;
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation(); move(index, d[0] * step, d[1] * step);
  };

  const apply = () => {
    if (thumb && pinsMoved(pins)) {
      const k = 1 / thumb.s;
      puppetWarpActive(pins.map((p) => ({ x: p.x * k, y: p.y * k, tx: p.tx * k, ty: p.ty * k })));
    } else if (pins.length) useApp.getState().toast("No moviste ninguna chincheta: la imagen quedó igual.", "info");
    close();
  };

  return (
    <Shell title="Deformar con marioneta" id="puppet-title" wide onCancel={close} onOk={apply}>
      <div className="photo-fields">
        <div style={{ position: "relative", width: `min(100%, ${W}px)`, alignSelf: "center", aspectRatio: `${W} / ${H}` }}>
          <canvas ref={cv} width={W} height={H} data-testid="puppet-preview" style={{ width: "100%", height: "100%", background: "var(--surface-2, #0001)", borderRadius: "var(--r-box)" }} />
          <svg ref={svg} data-testid="puppet-area" viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible", touchAction: "none", cursor: "crosshair" }}
            onPointerDown={addPin} onPointerMove={onMove} onPointerUp={up} onPointerCancel={up}>
            {showPins && pins.map((p, i) => (
              <g key={i} data-testid={`puppet-pin-${i}`} role="button" tabIndex={0} aria-label={`Chincheta ${i + 1}`} style={{ cursor: "grab" }} onPointerDown={down(i)} onKeyDown={keys(i)} onFocus={() => setActive(i)}>
                <circle cx={PAD + p.tx} cy={PAD + p.ty} r={16} fill="transparent" />
                <circle cx={PAD + p.tx} cy={PAD + p.ty} r={6} fill={active === i ? "var(--accent, #3b82f6)" : "#fff"} stroke="var(--accent, #3b82f6)" strokeWidth={2.5} />
              </g>
            ))}
          </svg>
        </div>
        <div className="row">
          <button className="btn sm" data-testid="puppet-remove" disabled={active === null || !pins[active]} onClick={() => active !== null && remove(active)}>Quitar chincheta</button>
          <button className="btn sm" data-testid="puppet-reset" disabled={!pins.length} onClick={() => { setPins([]); setActive(null); }}>Quitar todas</button>
          <label className="opt"><input type="checkbox" checked={showPins} onChange={(e) => setShowPins(e.target.checked)} /> Ver chinchetas</label>
        </div>
        <p className="hint">Toca la imagen para clavar chinchetas donde no quieras que se mueva y otra en lo que quieras mover; luego arrástrala. También se mueven con las flechas (con Mayús, más rápido). Se aplica a la capa de pintura activa y a su máscara.</p>
      </div>
    </Shell>
  );
}
