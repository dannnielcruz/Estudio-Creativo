import { useEffect, useRef, useState } from "react";
import {
  NO_REFINE, NO_SKEW, applyLiquify, createField, fieldIsIdentity, liquifyBrush, skewQuad, warpImage,
  type LiquifyMode, type Mask, type RefineOptions, type SkewParams,
} from "@estudio/document";
import { useApp } from "../store";
import { activeRaster, usePhotoDialog } from "../photoOps";
import { applyRefine, currentMask, layerPixels, liquifyActive, skewActive } from "../warpOps";
import { setMask } from "../selectionOps";
import { createCanvas } from "../render";

const close = () => usePhotoDialog.getState().open(null);

export function Shell({ title, id, children, onOk, onCancel, okLabel = "Aplicar", wide = false }: { title: string; id: string; children: React.ReactNode; onOk: () => void; onCancel: () => void; okLabel?: string; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); const k = (e: KeyboardEvent) => { if (e.key === "Escape") onCancel(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="modal-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div className="modal photo-dialog" style={wide ? { width: "min(820px,100%)" } : undefined} role="dialog" aria-modal="true" aria-labelledby={id} data-testid="photo-dialog" tabIndex={-1} ref={ref}>
        <header className="modal-head"><h2 id={id}>{title}</h2></header>
        <div style={{ overflowY: "auto", minHeight: 0, flex: "1 1 auto" }}>{children}</div>
        <div className="modal-actions">
          <button className="btn primary" onClick={onOk} data-testid="photo-dialog-ok">{okLabel}</button>
          <button className="btn" onClick={onCancel}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}

export function Range({ label, id, value, min, max, step = 1, onChange, unit = "" }: { label: string; id: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void; unit?: string }) {
  return <label className="opt">{label} ({value}{unit})<input data-testid={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} /></label>;
}

/** Sesgar y perspectiva con vista previa. */
export function SkewDialog() {
  const [p, setP] = useState<SkewParams>(NO_SKEW);
  const [thumb, setThumb] = useState<{ data: Uint8ClampedArray; w: number; h: number } | null>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const l = activeRaster(); if (!l) { close(); return; }
    const px = layerPixels(l); if (!px) { close(); return; }
    const s = Math.min(1, 220 / Math.max(l.width, l.height)); const tw = Math.max(1, Math.round(l.width * s)), th = Math.max(1, Math.round(l.height * s));
    const src = createCanvas(l.width, l.height); src.getContext("2d")!.putImageData(px, 0, 0);
    const t = createCanvas(tw, th); const tctx = t.getContext("2d", { willReadFrequently: true })!; tctx.drawImage(src, 0, 0, tw, th);
    setThumb({ data: tctx.getImageData(0, 0, tw, th).data, w: tw, h: th });
  }, []);
  useEffect(() => {
    if (!thumb || !cv.current) return;
    const r = warpImage(thumb.data, thumb.w, thumb.h, skewQuad(thumb.w, thumb.h, p)); const c = cv.current; const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, c.width, c.height); if (!r) return;
    const t = createCanvas(r.width, r.height); const img = t.getContext("2d")!.createImageData(r.width, r.height); img.data.set(r.data); t.getContext("2d")!.putImageData(img, 0, 0);
    const k = Math.min(c.width / r.width, c.height / r.height, 1.2); ctx.drawImage(t, (c.width - r.width * k) / 2, (c.height - r.height * k) / 2, r.width * k, r.height * k);
  }, [p, thumb]);
  const set = (k: keyof SkewParams) => (n: number) => setP((o) => ({ ...o, [k]: n }));
  return (
    <Shell title="Sesgar y perspectiva" id="skew-title" onCancel={close} onOk={() => { skewActive(p); close(); }}>
      <div className="photo-fields">
        <canvas ref={cv} width={300} height={220} data-testid="skew-preview" style={{ background: "var(--surface-2, #0001)", borderRadius: "var(--r-box)", maxWidth: "100%" }} />
        <Range label="Sesgar horizontal" id="skew-x" value={p.skewX} min={-60} max={60} unit="°" onChange={set("skewX")} />
        <Range label="Sesgar vertical" id="skew-y" value={p.skewY} min={-60} max={60} unit="°" onChange={set("skewY")} />
        <Range label="Perspectiva horizontal" id="persp-h" value={Math.round(p.perspH * 100)} min={-80} max={80} unit=" %" onChange={(n) => set("perspH")(n / 100)} />
        <Range label="Perspectiva vertical" id="persp-v" value={Math.round(p.perspV * 100)} min={-80} max={80} unit=" %" onChange={(n) => set("perspV")(n / 100)} />
        <p className="hint">Se aplica a la capa de pintura activa. Perspectiva positiva estrecha el borde de arriba (o el izquierdo); negativa, el de abajo (o el derecho). Para enderezar una foto tomada en ángulo, usa un poco de cada una.</p>
      </div>
    </Shell>
  );
}

const MODES: { id: LiquifyMode; label: string }[] = [
  { id: "push", label: "Empujar" }, { id: "bloat", label: "Hinchar" }, { id: "pinch", label: "Pellizcar" }, { id: "twirl", label: "Remolino" }, { id: "restore", label: "Restaurar" },
];

/** Licuar: pinceles que deforman la capa activa. Trabaja sobre una copia reducida y aplica a resolución completa al aceptar. */
export function LiquifyDialog() {
  const [mode, setMode] = useState<LiquifyMode>("push");
  const [radius, setRadius] = useState(60);
  const [strength, setStrength] = useState(0.7);
  const [ready, setReady] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null);
  const st = useRef<{ layerId: string; src: Uint8ClampedArray; field: ReturnType<typeof createField>; w: number; h: number; raf: number; last: { x: number; y: number } | null; dirty: boolean } | null>(null);
  const modeRef = useRef(mode), radiusRef = useRef(radius), strengthRef = useRef(strength);
  modeRef.current = mode; radiusRef.current = radius; strengthRef.current = strength;
  useEffect(() => {
    const l = activeRaster(); if (!l) { close(); return; }
    const px = layerPixels(l); if (!px) { close(); return; }
    const s = Math.min(1, 640 / Math.max(l.width, l.height)); const w = Math.max(1, Math.round(l.width * s)), h = Math.max(1, Math.round(l.height * s));
    const full = createCanvas(l.width, l.height); full.getContext("2d")!.putImageData(px, 0, 0);
    const small = createCanvas(w, h); const sctx = small.getContext("2d", { willReadFrequently: true })!; sctx.drawImage(full, 0, 0, w, h);
    st.current = { layerId: l.id, src: sctx.getImageData(0, 0, w, h).data, field: createField(w, h), w, h, raf: 0, last: null, dirty: true };
    setReady(true);
    return () => { if (st.current) cancelAnimationFrame(st.current.raf); };
  }, []);
  const draw = () => {
    const s = st.current, c = cv.current; if (!s || !c) return;
    s.raf = 0; if (!s.dirty) return; s.dirty = false;
    const out = applyLiquify(s.src, s.field); const img = new ImageData(new Uint8ClampedArray(out), s.w, s.h); c.getContext("2d")!.putImageData(img, 0, 0);
  };
  const schedule = () => { const s = st.current; if (!s) return; s.dirty = true; if (!s.raf) s.raf = requestAnimationFrame(draw); };
  useEffect(() => { if (ready) schedule(); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const pos = (e: React.PointerEvent) => { const r = cv.current!.getBoundingClientRect(); const s = st.current!; return { x: ((e.clientX - r.left) / r.width) * s.w, y: ((e.clientY - r.top) / r.height) * s.h }; };
  const dab = (x: number, y: number, mx: number, my: number) => { const s = st.current!; liquifyBrush(s.field, modeRef.current, x, y, radiusRef.current, strengthRef.current, mx, my); };
  const down = (e: React.PointerEvent) => { if (!st.current) return; e.currentTarget.setPointerCapture(e.pointerId); const p = pos(e); st.current.last = p; if (modeRef.current !== "push") { dab(p.x, p.y, 0, 0); schedule(); } };
  const move = (e: React.PointerEvent) => {
    const s = st.current; if (!s?.last) return; const p = pos(e); const dx = p.x - s.last.x, dy = p.y - s.last.y; const dist = Math.hypot(dx, dy);
    const step = Math.max(2, radiusRef.current / 5);
    if (dist < step) return;
    const n = Math.floor(dist / step);
    for (let i = 1; i <= n; i++) { const t = i / n; dab(s.last.x + dx * t, s.last.y + dy * t, (dx / n), (dy / n)); }
    s.last = p; schedule();
  };
  const up = () => { if (st.current) st.current.last = null; };
  const apply = () => { const s = st.current; if (s && !fieldIsIdentity(s.field)) liquifyActive(s.layerId, s.field); close(); };
  const reset = () => { const s = st.current; if (!s) return; s.field = createField(s.w, s.h); schedule(); };
  const dims = st.current ? { w: st.current.w, h: st.current.h } : { w: 300, h: 200 };
  return (
    <Shell title="Licuar" id="liq-title" wide onCancel={close} onOk={apply}>
      <div className="photo-fields">
        <div className="seg sm" data-testid="liq-modes" role="group" aria-label="Pincel">
          {MODES.map((m) => <button key={m.id} className={mode === m.id ? "on" : ""} aria-pressed={mode === m.id} data-testid={"liq-" + m.id} onClick={() => setMode(m.id)}>{m.label}</button>)}
        </div>
        <canvas ref={cv} width={dims.w} height={dims.h} data-testid="liq-canvas" style={{ maxWidth: "100%", maxHeight: 360, objectFit: "contain", cursor: "crosshair", touchAction: "none", background: "repeating-conic-gradient(#8883 0 25%, transparent 0 50%) 0 0/16px 16px", borderRadius: "var(--r-box)" }}
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        <Range label="Tamaño del pincel" id="liq-radius" value={radius} min={10} max={240} unit=" px" onChange={setRadius} />
        <Range label="Intensidad" id="liq-strength" value={Math.round(strength * 100)} min={5} max={100} unit=" %" onChange={(n) => setStrength(n / 100)} />
        <div><button className="btn sm" data-testid="liq-reset" onClick={reset}>Restablecer</button></div>
        <p className="hint">Arrastra sobre la imagen. Empujar mueve los píxeles con el pincel; Hinchar y Pellizcar los alejan o acercan al centro; Remolino los gira; Restaurar devuelve lo deformado. Se aplica a la capa de pintura activa.</p>
      </div>
    </Shell>
  );
}

/** Refinar borde de la selección: desplazar, suavizar, pluma y contraste, con vista en vivo. */
export function RefineEdgeDialog() {
  const base = useRef<Mask | null>(null);
  const [o, setO] = useState<RefineOptions>(NO_REFINE);
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const m = currentMask(); if (!m) { useApp.getState().toast("Primero haz una selección.", "info"); close(); return; }
    base.current = m; setOk(true);
  }, []);
  useEffect(() => { if (ok && base.current) applyRefine(base.current, o); }, [o, ok]);
  const cancel = () => { if (base.current) setMask(base.current); close(); };
  const set = (k: keyof RefineOptions) => (n: number) => setO((v) => ({ ...v, [k]: n }));
  return (
    <Shell title="Refinar borde" id="refine-title" onCancel={cancel} onOk={close}>
      <div className="photo-fields">
        <Range label="Desplazar borde" id="refine-shift" value={o.shift} min={-40} max={40} unit=" px" onChange={set("shift")} />
        <Range label="Suavizar" id="refine-smooth" value={o.smooth} min={0} max={40} unit=" px" onChange={set("smooth")} />
        <Range label="Pluma" id="refine-feather" value={o.feather} min={0} max={80} unit=" px" onChange={set("feather")} />
        <Range label="Contraste del borde" id="refine-contrast" value={o.contrast} min={0} max={100} unit=" %" onChange={set("contrast")} />
        <button className="btn sm" data-testid="refine-reset" onClick={() => setO(NO_REFINE)}>Restablecer</button>
        <p className="hint">Se ve en vivo sobre la selección. Desplazar amplía o contrae; Suavizar redondea esquinas y quita pelusa; Pluma difumina; Contraste endurece el borde difuso. Cancelar deja la selección como estaba.</p>
      </div>
    </Shell>
  );
}
