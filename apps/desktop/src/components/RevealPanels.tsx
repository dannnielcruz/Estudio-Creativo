import { ColorControl } from "../color";
import { useEffect, useRef, useState } from "react";
import {
  BUILTIN_PRESETS, HSL_BANDS, RANGES, cleanLevels, identityLevels, type Levels, SELECTIVE_RANGES, cleanSelective, type SelectiveRange, type ReplaceColor, addCurvePoint, applyPreset, buildCurveLut, defaultAdjustments, identityCurve, isNeutral,
  moveCurvePoint, removeCurvePoint, suggestLens, setAdjustment, setHsl, setWheel, NEUTRAL_WHEEL, WHEELS, type ColorWheel, setLayerAdjustments, updateLocal, removeLocal, type LocalAdjust,
  type Adjustments, type CurveChannel, type CurvePoint, type DevelopPreset, type Histogram, type NumericAdjustment, type RasterLayer,
} from "@estudio/document";
import { useApp } from "../store";
import { useDevelop } from "../developStore";
import { addSubjectMask, SUBJECT_LABEL, useSegmenting } from "../segment/subjectLocal";
import { importLightroomPresets, useXmpReport } from "../lrImport";
import { HistoryPanel, Section } from "./Panels";
import { CatalogPanel } from "./CatalogPanel";
import { Icon } from "./Icon";
import { PanelPin } from "../touch/PanelPin";

/** Edita los ajustes de una capa. `live` = arrastre (sin historial); al soltar se llama a `done`. */
export function useAdjust(layer: RasterLayer | undefined) {
  const adj = layer?.adjustments ?? defaultAdjustments();
  const set = (next: Adjustments, live: boolean, label = "Revelado") => {
    if (!layer) return;
    const app = useApp.getState();
    if (live) app.preview((d) => setLayerAdjustments(d, layer.id, next)); else app.commit(label, (d) => setLayerAdjustments(d, layer.id, next));
  };
  const done = (label: string) => { if (layer) useApp.getState().endPreview(label); };
  return { adj, set, done };
}

// ---------- Deslizador ----------

interface SliderProps { label: string; value: number; min: number; max: number; step?: number; track?: string; unit?: string; digits?: number;
  onChange(n: number): void; onDone(): void; reset?: number; id?: string }

export function Slider({ label, value, min, max, step = 1, track, onChange, onDone, reset = 0, digits = 0, id }: SliderProps) {
  const shown = digits ? value.toFixed(digits) : String(Math.round(value));
  return (
    <div className="rs" data-slider={id ?? label}>
      <div className="rs-head"><span onDoubleClick={() => { onChange(reset); onDone(); }} title="Doble clic para restablecer">{label}</span><b className={value !== reset ? "chg" : ""}>{value > 0 && min < 0 ? "+" : ""}{shown}</b></div>
      <input type="range" min={min} max={max} step={step} value={value} style={track ? ({ "--track": track } as React.CSSProperties) : undefined} aria-label={label}
        onChange={(e) => onChange(+e.target.value)} onPointerUp={onDone} onKeyUp={onDone} onDoubleClick={() => { onChange(reset); onDone(); }} />
    </div>
  );
}

export function AdjSlider({ k, label, adj, set, done, track, step, digits }: { k: NumericAdjustment; label: string; adj: Adjustments; set: ReturnType<typeof useAdjust>["set"]; done: ReturnType<typeof useAdjust>["done"]; track?: string; step?: number; digits?: number }) {
  const [min, max] = RANGES[k];
  return <Slider id={k} label={label} value={adj[k]} min={min} max={max} step={step} digits={digits} track={track}
    onChange={(n) => set(setAdjustment(adj, k, n), true)} onDone={() => done(label)} />;
}

// ---------- Ruedas de color ----------

const WHEEL_BG = "radial-gradient(circle, #888 0%, #8880 70%), conic-gradient(from 90deg, #f00, #f0f, #00f, #0ff, #0f0, #ff0, #f00)";

/** Las cuatro ruedas primarias (sombras, medios, luces y global) con su luminosidad. */
export function WheelsPanel({ adj, set, done }: { adj: Adjustments; set: ReturnType<typeof useAdjust>["set"]; done: ReturnType<typeof useAdjust>["done"] }) {
  return (
    <div className="cw-grid" data-testid="color-wheels">
      {WHEELS.map(({ id, label, hint }) => {
        const w = adj.wheels?.[id] ?? NEUTRAL_WHEEL;
        const put = (next: ColorWheel, live: boolean) => set(setWheel(adj, id, next), live);
        return <ColorWheelControl key={id} id={id} label={label} hint={hint} value={w} onChange={(n) => put(n, true)} onDone={() => done("Ruedas de color")} />;
      })}
    </div>
  );
}

function ColorWheelControl({ id, label, hint, value, onChange, onDone }: { id: string; label: string; hint: string; value: ColorWheel; onChange(w: ColorWheel): void; onDone(): void }) {
  const drag = useRef(false);
  const at = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onChange({ ...value, x: ((e.clientX - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY - r.top) / r.height) * 2 });
  };
  const reset = () => { onChange(NEUTRAL_WHEEL); onDone(); };
  const up = () => { if (drag.current) { drag.current = false; onDone(); } };
  const keys = (e: React.KeyboardEvent) => {
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault();
    const step = e.shiftKey ? 0.1 : 0.02;
    onChange({ ...value, x: value.x + d[0] * step, y: value.y + d[1] * step });
  };
  return (
    <div className="cw" title={hint}>
      <div className="cw-head"><span onDoubleClick={reset}>{label}</span><button className="cw-reset" aria-label={`Restablecer ${label}`} data-testid={`wheel-reset-${id}`} disabled={!value.x && !value.y && !value.l} onClick={reset}>↺</button></div>
      <div className="cw-disk" style={{ background: WHEEL_BG }} data-testid={`wheel-${id}`} role="slider" tabIndex={0} aria-label={`Color de ${label}`} aria-valuetext={`x ${value.x}, y ${value.y}`} aria-valuenow={Math.round(Math.hypot(value.x, value.y) * 100)}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = true; at(e); }} onPointerMove={(e) => { if (drag.current) at(e); }} onPointerUp={up} onPointerCancel={up}
        onDoubleClick={reset} onKeyDown={keys} onKeyUp={(e) => { if (e.key.startsWith("Arrow")) onDone(); }}>
        <i style={{ left: `${50 + value.x * 50}%`, top: `${50 - value.y * 50}%` }} />
      </div>
      <input type="range" min={-100} max={100} value={value.l} aria-label={`Luminosidad de ${label}`} data-testid={`wheel-light-${id}`}
        onChange={(e) => onChange({ ...value, l: +e.target.value })} onPointerUp={onDone} onKeyUp={onDone} onDoubleClick={() => { onChange({ ...value, l: 0 }); onDone(); }} />
    </div>
  );
}

// ---------- Histograma ----------

export function HistogramView({ hist }: { hist: Histogram | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const ctx = c.getContext("2d")!; const W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    if (!hist || !hist.count) return;
    const max = Math.max(1, ...[hist.r, hist.g, hist.b].map((a) => { const s = Array.from(a).sort((x, y) => y - x); return s[2] ?? s[0]; }));
    const plot = (data: Uint32Array, color: string) => {
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let i = 0; i < 256; i++) ctx.lineTo((i / 255) * W, H - Math.min(1, data[i] / max) * (H - 4));
      ctx.lineTo(W, H); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    };
    ctx.globalCompositeOperation = "lighter";
    plot(hist.r, "rgba(239,68,68,.75)"); plot(hist.g, "rgba(34,197,94,.75)"); plot(hist.b, "rgba(59,130,246,.75)");
    ctx.globalCompositeOperation = "source-over";
  }, [hist]);
  return (
    <div className="hist" data-testid="histogram">
      <canvas ref={ref} width={256} height={90} />
      <div className="hist-scale"><span>Sombras</span><span>Tonos medios</span><span>Luces</span></div>
    </div>
  );
}

// ---------- Curvas ----------

const CH_COLORS: Record<CurveChannel, string> = { rgb: "#e5e7eb", r: "#ef4444", g: "#22c55e", b: "#3b82f6" };
const CH_LABEL: Record<CurveChannel, string> = { rgb: "RGB", r: "Rojo", g: "Verde", b: "Azul" };

export function CurveEditor({ adj, set, done }: { adj: Adjustments; set: ReturnType<typeof useAdjust>["set"]; done: ReturnType<typeof useAdjust>["done"] }) {
  const channel = useDevelop((s) => s.channel); const setChannel = useDevelop((s) => s.setChannel);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const S = 220;
  const pts = adj.curves[channel];
  const lut = buildCurveLut(pts, 64);
  const d = Array.from(lut).map((y, i) => `${i ? "L" : "M"}${(i / 63) * S} ${S - y * S}`).join("");
  const pos = (e: React.PointerEvent) => { const r = svg.current!.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)) }; };
  const write = (p: CurvePoint[], live: boolean) => set({ ...adj, curves: { ...adj.curves, [channel]: p } }, live);
  const down = (e: React.PointerEvent) => {
    const m = pos(e);
    let best = -1, bd = 1e9;
    pts.forEach((p, i) => { const dd = Math.hypot((p.x - m.x) * S, (p.y - m.y) * S); if (dd < bd) { bd = dd; best = i; } });
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    if (bd <= 10) drag.current = best;
    else { const r = addCurvePoint(pts, m.x, m.y); drag.current = r.index; write(r.points, true); }
  };
  const move = (e: React.PointerEvent) => { if (drag.current === null) return; const m = pos(e); write(moveCurvePoint(pts, drag.current, m.x, m.y), true); };
  const up = () => { if (drag.current !== null) { drag.current = null; done("Curva"); } };
  return (
    <div className="curve" data-testid="curve-editor">
      <div className="seg sm">{(Object.keys(CH_LABEL) as CurveChannel[]).map((c) => <button key={c} className={channel === c ? "on" : ""} onClick={() => setChannel(c)} data-channel={c}>{CH_LABEL[c]}</button>)}</div>
      <svg ref={svg} viewBox={`0 0 ${S} ${S}`} width="100%" onPointerDown={down} onPointerMove={move} onPointerUp={up}
        onDoubleClick={(e) => { const m = pos(e as unknown as React.PointerEvent); const i = pts.findIndex((p) => Math.hypot((p.x - m.x) * S, (p.y - m.y) * S) <= 10); if (i > 0 && i < pts.length - 1) { write(removeCurvePoint(pts, i), false); } }}>
        <rect width={S} height={S} className="curve-bg" />
        {[1, 2, 3].map((i) => <g key={i}><line x1={(S / 4) * i} y1={0} x2={(S / 4) * i} y2={S} className="curve-grid" /><line x1={0} y1={(S / 4) * i} x2={S} y2={(S / 4) * i} className="curve-grid" /></g>)}
        <line x1={0} y1={S} x2={S} y2={0} className="curve-diag" />
        <path d={d} fill="none" stroke={CH_COLORS[channel]} strokeWidth={2} />
        {pts.map((p, i) => <circle key={i} cx={p.x * S} cy={S - p.y * S} r={5} className="curve-pt" stroke={CH_COLORS[channel]} />)}
      </svg>
      <div className="row"><span className="hint small">Clic = agregar punto · Doble clic en un punto = quitarlo</span>
        <button className="link" onClick={() => { write(identityCurve(), false); }}>Restablecer curva</button></div>
    </div>
  );
}

// ---------- Mezclador de color (HSL) ----------

export function HslPanel({ adj, set, done }: { adj: Adjustments; set: ReturnType<typeof useAdjust>["set"]; done: ReturnType<typeof useAdjust>["done"] }) {
  const band = useDevelop((s) => s.band); const setBand = useDevelop((s) => s.setBand);
  const b = adj.hsl[band];
  const track = HSL_BANDS[band].color;
  return (
    <div className="hsl" data-testid="hsl-panel">
      <div className="swatches">
        {HSL_BANDS.map((x, i) => (
          <button key={x.id} className={"band" + (i === band ? " on" : "") + (adj.hsl[i].h || adj.hsl[i].s || adj.hsl[i].l ? " chg" : "")} style={{ background: x.color }} title={x.label} onClick={() => setBand(i)} data-band={x.id} aria-label={x.label} />
        ))}
      </div>
      <div className="hint small band-name">{HSL_BANDS[band].label}</div>
      <Slider id="hsl-h" label="Tono" value={b.h} min={-100} max={100} onChange={(n) => set(setHsl(adj, band, { h: n }), true)} onDone={() => done("Color: tono")} track={`linear-gradient(90deg, ${track}, #fff)`} />
      <Slider id="hsl-s" label="Saturación" value={b.s} min={-100} max={100} onChange={(n) => set(setHsl(adj, band, { s: n }), true)} onDone={() => done("Color: saturación")} track={`linear-gradient(90deg, #888, ${track})`} />
      <Slider id="hsl-l" label="Luminosidad" value={b.l} min={-100} max={100} onChange={(n) => set(setHsl(adj, band, { l: n }), true)} onDone={() => done("Color: luminosidad")} track={`linear-gradient(90deg, #000, ${track}, #fff)`} />
    </div>
  );
}

// ---------- Preajustes ----------

export function PresetsPanel({ adj, set, layerId }: { adj: Adjustments; set: ReturnType<typeof useAdjust>["set"]; layerId: string | undefined }) {
  const user = useDevelop((s) => s.presets); const dev = useDevelop.getState();
  const report = useXmpReport((s) => s.report);
  const [name, setName] = useState("");
  const apply = (p: DevelopPreset, mode: "replace" | "add" = "replace") => set(applyPreset(adj, p, mode), false, `Preajuste: ${p.name}`);
  const save = () => {
    const n = name.trim() || `Preajuste ${user.length + 1}`;
    dev.savePreset(n, adj); setName(""); useApp.getState().toast(`Preajuste “${n}” guardado`);
  };
  const chip = (p: DevelopPreset) => (
    <div className="preset-chip" key={p.id}>
      <button className="pc-main" onClick={(e) => apply(p, e.altKey ? "add" : "replace")} title="Clic = aplicar · Alt+clic = sumar a los ajustes actuales" data-preset={p.id} disabled={!layerId}>{p.name}</button>
      {!p.builtin && <button className="icon-btn sm" title="Borrar preajuste" onClick={() => dev.deletePreset(p.id)}><Icon name="x" size={12} /></button>}
    </div>
  );
  return (
    <div className="presets-panel">
      <div className="chips">{BUILTIN_PRESETS.map(chip)}</div>
      {user.length > 0 && <><div className="hint small">Mis preajustes</div><div className="chips">{user.map(chip)}</div></>}
      <div className="btn-row">
        <button className="btn sm" data-act="import-xmp" onClick={() => void importLightroomPresets()}><Icon name="upload" size={13} /> Importar de Lightroom (.xmp)</button>
      </div>
      {report && (
        <div className="hint small" data-testid="xmp-report" role="status">
          {report.map((r) => (
            <div key={r.file}>
              <b>{r.name ?? r.file}</b>: {r.error ?? (r.skipped.length ? `no se pudo traducir ${r.skipped.join(", ")}.` : "todo traducido.")}
              {r.approximate.length ? ` Aproximado: ${r.approximate.join(", ")}.` : ""}
            </div>
          ))}
          <div>Lightroom calcula distinto: el resultado se parece, no es idéntico. <button className="link" onClick={() => useXmpReport.setState({ report: null })}>Cerrar</button></div>
        </div>
      )}
      <div className="row">
        <input value={name} placeholder="Nombre del preajuste" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && layerId && save()} aria-label="Nombre del preajuste" style={{ flex: 1, minWidth: 0 }} />
        <button className="btn sm" disabled={!layerId || isNeutral(adj)} onClick={save} data-act="save-preset"><Icon name="plus" size={13} /> Guardar</button>
      </div>
    </div>
  );
}

// ---------- Ajustes locales ----------

const LOCAL_KEYS: [NumericAdjustment, string, number?][] = [
  ["exposure", "Exposición", 0.05], ["contrast", "Contraste"], ["highlights", "Luces altas"], ["shadows", "Sombras"],
  ["temperature", "Temperatura"], ["saturation", "Saturación"], ["clarity", "Claridad"], ["sharpen", "Nitidez"], ["denoise", "Reducir ruido"],
];
const KIND_LABEL = { linear: "Degradado", radial: "Radial", brush: "Pincel", mask: "Selección" } as const;

function LocalPanel({ layer }: { layer: RasterLayer | undefined }) {
  const busy = useSegmenting((s) => s.busy);
  const tool = useDevelop((s) => s.localTool); const setTool = useDevelop((s) => s.setLocalTool);
  const selId = useDevelop((s) => s.localSel); const setSel = useDevelop((s) => s.setLocalSel);
  const brushSize = useDevelop((s) => s.brushSize); const setBrushSize = useDevelop((s) => s.setBrushSize);
  const list = layer?.local ?? [];
  const sel = list.find((l) => l.id === selId);
  const app = useApp.getState();
  const patch = (l: LocalAdjust, p: Partial<LocalAdjust>, label: string, live = false) => {
    if (!layer) return;
    if (live) app.preview((d) => updateLocal(d, layer.id, l.id, p)); else app.commit(label, (d) => updateLocal(d, layer.id, l.id, p));
  };
  const tools: ["linear" | "radial" | "brush", string][] = [["linear", "Degradado"], ["radial", "Radial"], ["brush", "Pincel"]];
  return (
    <>
      <div className="btn-row">
        {tools.map(([k, label]) => (
          <button key={k} className={"btn sm" + (tool === k ? " primary" : "")} data-local-tool-btn={k} disabled={!layer} onClick={() => setTool(tool === k ? null : k)}
            title={k === "brush" ? "Pinta dónde aplicar los ajustes" : k === "linear" ? "Arrastra de la zona con efecto total hacia donde se apaga" : "Arrastra desde el centro hacia el borde"}>{label}</button>
        ))}
      </div>
      <div className="btn-row">
        {(["sky", "person"] as const).map((k) => (
          <button key={k} className="btn sm" data-auto-mask={k} disabled={!layer || !!busy} onClick={() => void addSubjectMask(k)}
            title={k === "sky" ? "Detecta el cielo y deja los ajustes solo ahí" : "Detecta a las personas y deja los ajustes solo ahí"}>
            {busy === k ? "Buscando…" : k === "sky" ? "Seleccionar cielo" : "Seleccionar persona"}
          </button>
        ))}
      </div>
      {tool && <span className="hint small">{tool === "brush" ? "Pinta sobre la foto." : "Arrastra sobre la foto."}</span>}
      {tool === "brush" && <Slider label="Tamaño del pincel" value={Math.round(brushSize * 100)} min={1} max={50} reset={6} onChange={(n) => setBrushSize(n / 100)} onDone={() => {}} />}
      {list.map((l, i) => (
        <div key={l.id} className={"local-item" + (l.id === selId ? " on" : "")} data-local={l.kind} onClick={() => setSel(l.id)}>
          <input type="checkbox" checked={l.enabled} aria-label="Activo" onClick={(e) => e.stopPropagation()} onChange={(e) => patch(l, { enabled: e.target.checked }, "Activar ajuste local")} />
          <span className="grow">{l.subject ? SUBJECT_LABEL[l.subject] : KIND_LABEL[l.kind]} {i + 1}</span>
          <button className="icon-btn sm" title="Eliminar" aria-label="Eliminar ajuste local" onClick={(e) => { e.stopPropagation(); if (layer) { if (selId === l.id) setSel(null); app.commit("Quitar ajuste local", (d) => removeLocal(d, layer.id, l.id)); } }}><Icon name="trash" size={13} /></button>
        </div>
      ))}
      {sel && layer && (
        <div data-local-editor>
          <div className="btn-row">
            <label className="opt"><input type="checkbox" checked={sel.invert} onChange={(e) => patch(sel, { invert: e.target.checked }, "Invertir máscara local")} data-testid="local-invert" /> Invertir</label>
          </div>
          {(sel.kind === "radial" || sel.kind === "brush") && <Slider label="Suavidad del borde" value={sel.feather} min={0} max={100} reset={50} onChange={(n) => patch(sel, { feather: n }, "", true)} onDone={() => app.endPreview("Suavidad local")} />}
          {LOCAL_KEYS.map(([k, label, step]) => {
            const [min, max] = RANGES[k];
            return <Slider key={k} id={"local-" + k} label={label} value={sel.adj[k]} min={min} max={max} step={step} digits={step ? 2 : 0}
              onChange={(n) => patch(sel, { adj: setAdjustment(sel.adj, k, n) }, "", true)} onDone={() => app.endPreview("Ajuste local: " + label)} />;
          })}
        </div>
      )}
      {!list.length && !tool && <span className="hint small">Aplica luz y color solo en una zona: degradado, elipse o pincel.</span>}
    </>
  );
}

// ---------- Panel completo ----------

export function RevealSidebar({ layer, hist }: { layer: RasterLayer | undefined; hist: Histogram | null }) {
  const { adj, set, done } = useAdjust(layer);
  const sp = { adj, set, done };
  const warm = "linear-gradient(90deg,#3b82f6,#e5e7eb,#f59e0b)", tint = "linear-gradient(90deg,#22c55e,#e5e7eb,#ec4899)";
  return (
    <aside className={"sidepanel reveal-side" + (layer ? "" : " disabled")}><PanelPin side="right" />
      <Section title="Histograma"><HistogramView hist={hist} /></Section>
      <Section title="Catálogo"><CatalogPanel /></Section>
      <Section title="Preajustes"><PresetsPanel adj={adj} set={set} layerId={layer?.id} /></Section>
      <Section title="Luz">
        <AdjSlider k="exposure" label="Exposición" step={0.05} digits={2} {...sp} track="linear-gradient(90deg,#111,#888,#fff)" />
        <AdjSlider k="contrast" label="Contraste" {...sp} />
        <AdjSlider k="highlights" label="Luces altas" {...sp} />
        <AdjSlider k="shadows" label="Sombras" {...sp} />
        <AdjSlider k="whites" label="Blancos" {...sp} />
        <AdjSlider k="blacks" label="Negros" {...sp} />
      </Section>
      <Section title="Color">
        <AdjSlider k="temperature" label="Temperatura" {...sp} track={warm} />
        <AdjSlider k="tint" label="Matiz" {...sp} track={tint} />
        <AdjSlider k="vibrance" label="Intensidad" {...sp} track="linear-gradient(90deg,#9ca3af,#f43f5e)" />
        <AdjSlider k="saturation" label="Saturación" {...sp} track="linear-gradient(90deg,#9ca3af,#a855f7,#f43f5e)" />
      </Section>
      <Section title="Ajustes locales"><LocalPanel layer={layer} /></Section>
      <Section title="Niveles y degradado"><LevelsPanel {...sp} /></Section>
      <Section title="Color selectivo y reemplazar"><ColorOpsPanel {...sp} /></Section>
      <Section title="Curvas"><CurveEditor {...sp} /></Section>
      <Section title="Mezclador de color"><HslPanel {...sp} /></Section>
      <Section title="Detalle">
        <AdjSlider k="clarity" label="Claridad" {...sp} />
        <AdjSlider k="texture" label="Textura" {...sp} />
        <AdjSlider k="dehaze" label="Quitar neblina" {...sp} />
        <AdjSlider k="sharpen" label="Nitidez" {...sp} />
        <AdjSlider k="denoise" label="Reducir ruido" {...sp} />
      </Section>
      <Section title="Ruedas de color" defaultOpen={false}><WheelsPanel {...sp} /></Section>
      <Section title="Graduación de color">
        <AdjSlider k="toneShadowHue" label="Sombras: tono" {...sp} track="linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)" />
        <AdjSlider k="toneShadowSat" label="Sombras: intensidad" {...sp} />
        <AdjSlider k="toneHighHue" label="Luces: tono" {...sp} track="linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)" />
        <AdjSlider k="toneHighSat" label="Luces: intensidad" {...sp} />
      </Section>
      <Section title="Lente" defaultOpen={false}>
        <AdjSlider k="lensDistortion" label="Distorsión" {...sp} />
        <AdjSlider k="lensCa" label="Aberración cromática" {...sp} />
        <AdjSlider k="lensVignette" label="Viñeteo de la lente" {...sp} />
        <div className="chips" data-testid="lens-presets">
          {([["Gran angular", 18], ["Normal", 35], ["Tele", 100]] as const).map(([n, f]) => (
            <button key={n} className="btn sm" disabled={!layer} data-lens-preset={f} title={`Punto de partida para ${n.toLowerCase()} (focal equivalente ${f} mm)`} onClick={() => set({ ...adj, ...suggestLens(f) }, false, "Corrección de lente")}>{n}</button>
          ))}
        </div>
        <span className="hint small">Corrige la forma, el color en los bordes y la luz de las esquinas. Las sugerencias son un punto de partida, no un perfil de tu lente.</span>
      </Section>
      <Section title="Efectos">
        <AdjSlider k="grain" label="Grano" {...sp} />
        <AdjSlider k="vignette" label="Viñeta" {...sp} />
      </Section>
      <HistoryPanel />
    </aside>
  );
}

const INKS = ["Cian", "Magenta", "Amarillo", "Negro"];
const INK_TRACK = ["linear-gradient(90deg,#ef4444,#e5e7eb,#06b6d4)", "linear-gradient(90deg,#22c55e,#e5e7eb,#ec4899)", "linear-gradient(90deg,#3b82f6,#e5e7eb,#eab308)", "linear-gradient(90deg,#fff,#888,#000)"];

/** Color selectivo y Reemplazar color (como en Photoshop). */
export function ColorOpsPanel({ adj, set, done }: { adj: Adjustments; set: ReturnType<typeof useAdjust>["set"]; done: ReturnType<typeof useAdjust>["done"] }) {
  const [range, setRange] = useState<SelectiveRange>("reds");
  const sel = adj.selective, inks = sel?.ranges[range] ?? [0, 0, 0, 0];
  const ink = (i: number, v: number) => {
    const next = [...inks] as [number, number, number, number]; next[i] = v;
    set({ ...adj, selective: cleanSelective({ ...sel, ranges: { ...sel?.ranges, [range]: next } }) }, true, "Color selectivo");
  };
  const rep = adj.replaceColor;
  const change = (p: Partial<ReplaceColor>, live = true) => set({ ...adj, replaceColor: { ...rep!, ...p } }, live, "Reemplazar color");
  return (
    <>
      <div data-testid="selective-panel">
        <label className="opt">Color selectivo <select data-testid="selective-range" aria-label="Gama de color" value={range} onChange={(e) => setRange(e.target.value as SelectiveRange)}>
          {SELECTIVE_RANGES.map((x) => <option key={x.id} value={x.id}>{x.label}{sel?.ranges[x.id] ? " •" : ""}</option>)}
        </select></label>
        {INKS.map((label, i) => <Slider key={label} id={`selective-${i}`} label={label} value={inks[i]} min={-100} max={100} track={INK_TRACK[i]} onChange={(v) => ink(i, v)} onDone={() => done("Color selectivo")} />)}
        <label className="opt"><input type="checkbox" data-testid="selective-absolute" checked={!!sel?.absolute} onChange={(e) => set({ ...adj, selective: cleanSelective({ ranges: sel?.ranges ?? {}, absolute: e.target.checked }) }, false, "Color selectivo")} /> Absoluto</label>
      </div>
      <div data-testid="replace-panel">
        <label className="opt"><input type="checkbox" data-testid="replace-color" checked={!!rep} onChange={(e) => set({ ...adj, replaceColor: e.target.checked ? { from: "#d33a2c", fuzziness: 60, h: 0, s: 0, l: 0 } : undefined }, false, "Reemplazar color")} /> Reemplazar color</label>
        {rep && <>
          <div className="row">
            <ColorControl label="Color a reemplazar" className="swatch-btn" testid="replace-from" value={rep.from} onChange={(c) => change({ from: c })}><i style={{ background: rep.from, display: "block", width: "100%", height: "100%", borderRadius: "50%" }} /></ColorControl>
          </div>
          <Slider id="replace-fuzziness" label="Tolerancia" value={rep.fuzziness} min={1} max={200} reset={60} onChange={(v) => change({ fuzziness: v })} onDone={() => done("Reemplazar color")} />
          <Slider id="replace-h" label="Tono nuevo" value={rep.h} min={-180} max={180} onChange={(v) => change({ h: v })} onDone={() => done("Reemplazar color")} />
          <Slider id="replace-s" label="Saturación nueva" value={rep.s} min={-100} max={100} onChange={(v) => change({ s: v })} onDone={() => done("Reemplazar color")} />
          <Slider id="replace-l" label="Luminosidad nueva" value={rep.l} min={-100} max={100} onChange={(v) => change({ l: v })} onDone={() => done("Reemplazar color")} />
        </>}
      </div>
    </>
  );
}

/** Niveles (como en Photoshop) y mapa de degradado, para una capa de ajuste o la foto en Revelado. */
export function LevelsPanel({ adj, set, done, auto }: { adj: Adjustments; set: ReturnType<typeof useAdjust>["set"]; done: ReturnType<typeof useAdjust>["done"]; auto?(): Levels | undefined }) {
  const l = adj.levels ?? identityLevels();
  const change = (p: Partial<Levels>) => set({ ...adj, levels: cleanLevels({ ...l, ...p }) }, true, "Niveles");
  const sl = (k: keyof Levels, label: string, min: number, max: number, reset: number, step = 1, digits = 0) => (
    <Slider id={`levels-${k}`} label={label} value={l[k]} min={min} max={max} step={step} digits={digits} reset={reset} onChange={(v) => change({ [k]: v })} onDone={() => done("Niveles")} />
  );
  const map = adj.gradientMap;
  return (
    <div data-testid="levels-panel">
      {sl("black", "Negro de entrada", 0, 253, 0)}
      {sl("gamma", "Medios tonos", 0.1, 3, 1, 0.01, 2)}
      {sl("white", "Blanco de entrada", 2, 255, 255)}
      {sl("outBlack", "Negro de salida", 0, 255, 0)}
      {sl("outWhite", "Blanco de salida", 0, 255, 255)}
      <div className="btn-row">
        {auto && <button className="btn sm" data-testid="levels-auto" onClick={() => { const v = auto(); set({ ...adj, levels: cleanLevels(v) }, false, "Niveles automáticos"); }}>Automático</button>}
        <button className="btn sm" disabled={!adj.levels} onClick={() => set({ ...adj, levels: undefined }, false, "Niveles")}>Restablecer</button>
      </div>
      <label className="opt"><input type="checkbox" data-testid="gradient-map" checked={!!map} onChange={(e) => set({ ...adj, gradientMap: e.target.checked ? { from: "#1b1140", to: "#ffd8a8" } : undefined }, false, "Mapa de degradado")} /> Mapa de degradado</label>
      {map && (
        <div className="row">
          {(["from", "to"] as const).map((k) => (
            <ColorControl key={k} label={k === "from" ? "Color de las sombras" : "Color de las luces"} className="swatch-btn" testid={`gmap-${k}`} value={map[k]} onChange={(c) => set({ ...adj, gradientMap: { ...map, [k]: c } }, true, "Mapa de degradado")}><i style={{ background: map[k], display: "block", width: "100%", height: "100%", borderRadius: "50%" }} /></ColorControl>
          ))}
        </div>
      )}
    </div>
  );
}
