import { useEffect, useRef, useState } from "react";
import { formatTimecode, fpsLabel, VIDEO_FPS,
  CAMERA_ID, CAMERA_LABELS, CAMERA_PROPS, PARTICLE_LIMITS, PARTICLE_PRESETS, type Particles, EASE_PRESETS, MATTE_MODES, LOOP_MODES, type LoopMode, MOTION_PRESETS, PROPS, activeComp, addComposition, applyMotionPreset, clearLayerAnim, duplicateComposition,
  findKeyframe, getMotion, isAnimated, isAncestor, numAt, propsFor, removeComposition, setActiveComp, setKeyframeEase,
  setKeyframeValue, setLayerAnim, setMatte, setParent, setPropValue, toggleAnimated, toggleKeyframe, updateComposition, valueAt,
  type Ease, type KeyRef, type Layer, type MatteMode, type MotionPresetDef, type PropId,
} from "@estudio/document";
import { useApp } from "../store";
import { saveFile } from "../platform";
import { layerBounds } from "../render";
import { RepeaterSection, Section } from "./Panels";
import { Icon } from "./Icon";
import { NumberInput } from "./NumberInput";
import { compOf, setProps, useMotion } from "../motion/motionStore";
import { EXPORT_INFO, exportMotion } from "../motion/motionExport";
import { ColorControl } from "../color";
import { beginTask } from "../busy";

// ---------- Campo numérico (confirma con Enter o al salir) ----------
export function NumField({ value, onCommit, step = 1, min, max, width = 64, suffix, decimals = 0, title }: {
  value: number; onCommit: (v: number) => void; step?: number; min?: number; max?: number; width?: number; suffix?: string; decimals?: number; title?: string;
}) {
  return (
    <span className="mo-num" title={title}>
      <NumberInput step={step} value={+value.toFixed(decimals)} style={{ width }} min={min} max={max} live={false}
        onValue={onCommit} onKeyDown={(e) => e.stopPropagation()} />
      {suffix && <i>{suffix}</i>}
    </span>
  );
}

export { formatTimecode as fmtTime };

const layerColor = (l: Layer): string => {
  if (l.kind === "text") return l.color;
  if (l.kind === "shape") return l.fill ?? l.stroke ?? "#6d5efc";
  if (l.kind === "path") return typeof l.fill === "string" ? l.fill : typeof l.stroke === "string" ? l.stroke : "#6d5efc";
  return "#6d5efc";
};

// ---------- Composición ----------
export function CompositionSection() {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit);
  const m = getMotion(doc); const c = activeComp(m);
  return (
    <Section title="Composición" actions={<>
      <button className="icon-btn sm" title="Nueva composición" onClick={() => { commit("Nueva composición", (d) => addComposition(d).doc); useMotion.getState().setT(0); }}><Icon name="plus" size={15} /></button>
      <button className="icon-btn sm" title="Duplicar composición" onClick={() => commit("Duplicar composición", (d) => duplicateComposition(d, c.id))}><Icon name="copy" size={15} /></button>
      <button className="icon-btn sm" title="Eliminar composición" disabled={m.comps.length < 2} onClick={() => commit("Eliminar composición", (d) => removeComposition(d, c.id))}><Icon name="trash" size={15} /></button>
    </>}>
      <div className="mo-form">
        <select value={c.id} aria-label="Composición" onChange={(e) => { commit("Cambiar composición", (d) => setActiveComp(d, e.target.value)); useMotion.getState().setT(0); }}>
          {m.comps.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <label className="opt-line"><span>Nombre</span>
          <input type="text" defaultValue={c.name} key={c.id + c.name} onBlur={(e) => { if (e.target.value.trim() && e.target.value !== c.name) commit("Renombrar composición", (d) => updateComposition(d, c.id, { name: e.target.value })); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); e.stopPropagation(); }} />
        </label>
        <label className="opt-line"><span>Fotogramas por segundo</span>
          <select value={c.fps} onChange={(e) => commit("Cambiar fps", (d) => updateComposition(d, c.id, { fps: +e.target.value }))}>
            {[12, 15, ...VIDEO_FPS].map((f) => <option key={f} value={f}>{fpsLabel(f)} fps</option>)}
            {![12, 15, ...VIDEO_FPS].includes(c.fps) && <option value={c.fps}>{fpsLabel(c.fps)} fps</option>}
          </select>
        </label>
        <label className="opt-line"><span>Duración</span>
          <NumField value={c.duration} step={0.5} min={0.1} max={600} decimals={2} suffix="s" onCommit={(v) => commit("Cambiar duración", (d) => updateComposition(d, c.id, { duration: v }))} />
        </label>
        <div className="hint small">{doc.width} × {doc.height} px · usa el tamaño del proyecto</div>
      </div>
    </Section>
  );
}

// ---------- Cámara 2.5D ----------
export function CameraSection() {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit);
  const t = useMotion((s) => s.t);
  const comp = compOf(doc)!;
  const a = comp.anims[CAMERA_ID];
  const onKey = (p: PropId) => (a?.tracks[p] ?? []).some((k) => Math.abs(k.t - t) < 0.5 / comp.fps);
  return (
    <Section title="Cámara 2.5D" defaultOpen={!!a}>
      <label className="opt-line"><span>Usar cámara</span>
        <input type="checkbox" data-testid="camera-on" checked={!!a} onChange={(e) => commit(e.target.checked ? "Activar cámara" : "Quitar cámara", (d) => (e.target.checked ? setLayerAnim(d, null, CAMERA_ID, {}) : clearLayerAnim(d, null, CAMERA_ID)))} />
      </label>
      {a ? (
        <div className="mo-props">
          {CAMERA_PROPS.map((p) => (
            <div className="mo-prop" key={p} data-scrub-group>
              <button className={"mo-watch" + (isAnimated(a, p) ? " on" : "")} title={isAnimated(a, p) ? "Quitar animación (conserva el valor actual)" : "Animar esta propiedad"} aria-pressed={isAnimated(a, p)} onClick={() => commit("Animar cámara", (d) => toggleAnimated(d, null, CAMERA_ID, p, t))}><Icon name="stopwatch" size={15} /></button>
              <span className="lbl" data-scrub>{CAMERA_LABELS[p]}</span>
              <NumField value={numAt(a, p, t)} step={p === "rotation" ? 1 : 10} min={PROPS[p].min} max={PROPS[p].max} suffix={PROPS[p].unit} decimals={p === "rotation" ? 1 : 0} onCommit={(v) => setProps(CAMERA_ID, [[p, v]], "Cámara")} />
              <button className={"mo-keybtn" + (onKey(p) ? " on" : "")} disabled={!isAnimated(a, p)} title={onKey(p) ? "Quitar fotograma aquí" : "Agregar fotograma aquí"} onClick={() => commit("Fotograma", (d) => toggleKeyframe(d, null, CAMERA_ID, p, t))}><i /></button>
            </div>
          ))}
          <div className="hint small">Da «Profundidad» a las capas (en Propiedades): las lejanas se ven más chicas y se mueven menos.</div>
        </div>
      ) : <div className="hint small">Mueve el punto de vista sobre capas a distinta profundidad.</div>}
    </Section>
  );
}

// ---------- Partículas ----------
const PARTICLE_FIELDS: { key: keyof Omit<Particles, "fade" | "prewarm">; label: string; unit: string; step: number }[] = [
  { key: "rate", label: "Por segundo", unit: "", step: 1 }, { key: "life", label: "Duran", unit: "s", step: 0.1 },
  { key: "speed", label: "Velocidad", unit: "px/s", step: 10 }, { key: "angle", label: "Dirección", unit: "°", step: 5 },
  { key: "spread", label: "Abanico", unit: "°", step: 5 }, { key: "gravity", label: "Gravedad", unit: "", step: 20 },
  { key: "startScale", label: "Tamaño al nacer", unit: "%", step: 1 }, { key: "endScale", label: "Tamaño al morir", unit: "%", step: 1 },
  { key: "spin", label: "Giro", unit: "°/s", step: 10 }, { key: "areaW", label: "Ancho de emisión", unit: "px", step: 10 }, { key: "areaH", label: "Alto de emisión", unit: "px", step: 10 },
];
function ParticlesSection({ l }: { l: Layer }) {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit);
  const p = compOf(doc)!.anims[l.id]?.particles;
  const set = (value: Particles | undefined) => commit("Partículas", (d) => setLayerAnim(d, null, l.id, { particles: value }));
  return (
    <Section title="Partículas" defaultOpen={!!p}>
      <div className="mo-form">
        <label className="opt-line"><span>Emitir esta capa como</span>
          <select data-testid="particles-preset" value="" onChange={(e) => set(e.target.value === "none" ? undefined : PARTICLE_PRESETS.find((x) => x.id === e.target.value)!.value)}>
            <option value="" disabled>{p ? "Personalizadas" : "Sin partículas"}</option>
            {PARTICLE_PRESETS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            {p && <option value="none">Quitar partículas</option>}
          </select>
        </label>
        {p && PARTICLE_FIELDS.map((f) => (
          <label className="opt-line" key={f.key}><span>{f.label}</span>
            <NumField value={p[f.key]} step={f.step} min={PARTICLE_LIMITS[f.key][0]} max={PARTICLE_LIMITS[f.key][1]} suffix={f.unit} decimals={f.step < 1 ? 1 : 0} onCommit={(v) => set({ ...p, [f.key]: v })} />
          </label>
        ))}
        {p && <label className="opt-line"><span>Desvanecer</span><input type="checkbox" checked={p.fade} onChange={(e) => set({ ...p, fade: e.target.checked })} /></label>}
        {p && <label className="opt-line"><span>Ya en el aire al empezar</span><input type="checkbox" checked={p.prewarm} onChange={(e) => set({ ...p, prewarm: e.target.checked })} /></label>}
      </div>
    </Section>
  );
}

// ---------- Propiedades de la capa activa ----------
export function PropertiesSection() {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit);
  const activeId = useApp((s) => s.activeLayerId); const t = useMotion((s) => s.t);
  const [linked, setLinked] = useState(true);
  const layer = doc.layers.find((l) => l.id === activeId);
  const comp = compOf(doc)!;
  if (!layer) return <Section title="Propiedades"><div className="hint small">Selecciona una capa en el lienzo o en la línea de tiempo.</div></Section>;
  const a = comp.anims[layer.id];
  const props = propsFor(layer, a);
  const watch = (p: PropId) => commit("Animar " + PROPS[p].label, (d) => toggleAnimated(d, null, layer.id, p, t));
  const key = (p: PropId) => commit("Fotograma", (d) => toggleKeyframe(d, null, layer.id, p, t));
  const onKey = (p: PropId) => (a?.tracks[p] ?? []).some((k) => Math.abs(k.t - t) < 0.5 / comp.fps);
  const row = (p: PropId, body: React.ReactNode) => (
    <div className="mo-prop" key={p} data-scrub-group>
      <button className={"mo-watch" + (isAnimated(a, p) ? " on" : "")} title={isAnimated(a, p) ? "Quitar animación (conserva el valor actual)" : "Animar esta propiedad"} aria-pressed={isAnimated(a, p)} onClick={() => watch(p)}><Icon name="stopwatch" size={15} /></button>
      <span className="lbl" data-scrub>{PROPS[p].label}</span>
      {body}
      <button className={"mo-keybtn" + (onKey(p) ? " on" : "")} disabled={!isAnimated(a, p)} title={onKey(p) ? "Quitar fotograma aquí" : "Agregar fotograma aquí"} onClick={() => key(p)}><i /></button>
    </div>
  );
  return (
    <Section title="Propiedades" actions={<span className="hint small" style={{ margin: 0 }}>{layer.name}</span>}>
      <div className="mo-props">
        {props.map((p) => {
          if (p === "color") {
            const v = String(valueAt(a, "color", t) || "");
            return row(p, <span className="mo-colorrow">
              <ColorControl label="Color" value={v || layerColor(layer)} onChange={(c) => setProps(layer.id, [["color", c]], "Color", true)} onCommit={() => useApp.getState().endPreview("Color")} />
              {v ? <button className="btn sm" onClick={() => commit("Quitar color animado", (d) => { let x = d; if (isAnimated(a, "color")) x = toggleAnimated(x, null, layer.id, "color", t); return setPropValue(x, null, layer.id, "color", "", t); })}>Quitar</button> : <span className="hint small" style={{ margin: 0 }}>sin cambio</span>}
            </span>);
          }
          const v = numAt(a, p, t); const info = PROPS[p];
          return row(p, <NumField value={v} step={info.step} min={info.min} max={info.max} suffix={info.unit} decimals={p === "x" || p === "y" ? 0 : 1}
            onCommit={(nv) => {
              if (linked && (p === "scaleX" || p === "scaleY")) {
                const other: PropId = p === "scaleX" ? "scaleY" : "scaleX"; const ov = numAt(a, other, t);
                const ratio = v !== 0 ? ov / v : 1;
                setProps(layer.id, [[p, nv], [other, Math.round(nv * ratio * 10) / 10]], "Escala");
              } else setProps(layer.id, [[p, nv]], info.label);
            }} />);
        })}
        <label className="opt-line mo-link"><span>Escala proporcional</span><input type="checkbox" checked={linked} onChange={(e) => setLinked(e.target.checked)} /></label>
      </div>
    </Section>
  );
}

// ---------- Animaciones prediseñadas ----------
const GROUPS: { id: MotionPresetDef["group"]; title: string }[] = [{ id: "in", title: "Entradas" }, { id: "out", title: "Salidas" }, { id: "emphasis", title: "Énfasis" }];

export function PresetsSection() {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit);
  const activeId = useApp((s) => s.activeLayerId); const t = useMotion((s) => s.t);
  const [dur, setDur] = useState<number | null>(null);
  const layer = doc.layers.find((l) => l.id === activeId);
  const apply = (p: MotionPresetDef) => {
    if (!layer) return;
    commit(p.label, (d) => applyMotionPreset(d, null, layer.id, p.id, t, dur ?? undefined, layerBounds));
  };
  return (
    <Section title="Animaciones prediseñadas">
      <div className="mo-form">
        <label className="opt-line"><span>Duración (vacío = automática)</span>
          <NumField value={dur ?? 0} step={0.1} min={0} max={30} decimals={2} suffix="s" onCommit={(v) => setDur(v > 0 ? v : null)} />
        </label>
        <div className="hint small">Se aplican a la capa activa empezando en el cabezal.</div>
        {GROUPS.map((g) => (
          <div key={g.id} className="mo-presets">
            <h4>{g.title}</h4>
            <div className="mo-chips">
              {MOTION_PRESETS.filter((p) => p.group === g.id).map((p) => {
                const off = !layer || (p.textOnly && layer.kind !== "text");
                return <button key={p.id} className="mo-chip" disabled={!!off} title={p.hint} data-preset={p.id} onClick={() => apply(p)}>{p.label}</button>;
              })}
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

// ---------- Editor de curva de suavizado ----------
const SZ = 168, PAD = 14, Y0 = -0.5, Y1 = 1.5;
const bx = (x: number) => PAD + x * (SZ - PAD * 2);
const by = (y: number) => PAD + (1 - (y - Y0) / (Y1 - Y0)) * (SZ - PAD * 2);
const ux = (px: number) => (px - PAD) / (SZ - PAD * 2);
const uy = (py: number) => Y0 + (1 - (py - PAD) / (SZ - PAD * 2)) * (Y1 - Y0);

export function BezierEditor({ ease, onChange, onDone }: { ease: Ease; onChange: (e: Ease) => void; onDone: () => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const hold = ease === "hold";
  const e = hold ? [0, 0, 1, 1] : ease;
  const dragging = useRef<0 | 1 | null>(null);
  const pos = (ev: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return { x: ux(((ev.clientX - r.left) / r.width) * SZ), y: uy(((ev.clientY - r.top) / r.height) * SZ) }; };
  const move = (ev: React.PointerEvent) => {
    if (dragging.current === null) return;
    const p = pos(ev); const x = Math.min(1, Math.max(0, p.x)); const y = Math.min(Y1 - 0.05, Math.max(Y0 + 0.05, p.y));
    const n = e.slice() as [number, number, number, number];
    if (dragging.current === 0) { n[0] = +x.toFixed(3); n[1] = +y.toFixed(3); } else { n[2] = +x.toFixed(3); n[3] = +y.toFixed(3); }
    onChange(n);
  };
  const end = () => { if (dragging.current !== null) { dragging.current = null; onDone(); } };
  const d = hold ? `M${bx(0)} ${by(0)}H${bx(1)}V${by(1)}` : `M${bx(0)} ${by(0)}C${bx(e[0])} ${by(e[1])} ${bx(e[2])} ${by(e[3])} ${bx(1)} ${by(1)}`;
  return (
    <svg ref={ref} className={"mo-bezier" + (hold ? " hold" : "")} viewBox={`0 0 ${SZ} ${SZ}`} width="100%" onPointerMove={move} onPointerUp={end} onPointerCancel={end} role="img" aria-label="Curva de suavizado">
      <rect x={bx(0)} y={by(1)} width={bx(1) - bx(0)} height={by(0) - by(1)} className="bz-box" />
      <line x1={bx(0)} y1={by(0)} x2={bx(1)} y2={by(1)} className="bz-diag" />
      {!hold && <>
        <line x1={bx(0)} y1={by(0)} x2={bx(e[0])} y2={by(e[1])} className="bz-arm" />
        <line x1={bx(1)} y1={by(1)} x2={bx(e[2])} y2={by(e[3])} className="bz-arm" />
      </>}
      <path d={d} className="bz-curve" />
      {!hold && [0, 1].map((i) => (
        <circle key={i} className="bz-handle" cx={bx(e[i * 2])} cy={by(e[i * 2 + 1])} r={6} onPointerDown={(ev) => { ev.preventDefault(); (ref.current as Element).setPointerCapture(ev.pointerId); dragging.current = i as 0 | 1; }} />
      ))}
    </svg>
  );
}

export function EaseSection() {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit);
  const sel = useMotion((s) => s.selKeys);
  const refs = sel.filter((r) => findKeyframe(doc, null, r));
  const first = refs[0]; const kf = first ? findKeyframe(doc, null, first) : undefined;
  const comp = compOf(doc)!;
  const set = (ease: Ease, live: boolean) => {
    const fn = (d: typeof doc) => setKeyframeEase(d, null, refs, ease);
    if (live) useApp.getState().preview(fn); else commit("Suavizado", fn);
  };
  const isNum = kf && typeof kf.v === "number";
  return (
    <Section title="Suavizado (curva)">
      {!kf ? <div className="hint small">Selecciona uno o varios fotogramas clave (rombos) en la línea de tiempo para suavizar el movimiento del tramo que sigue.</div> : (
        <div className="mo-form">
          <BezierEditor ease={kf.ease} onChange={(e) => set(e, true)} onDone={() => useApp.getState().endPreview("Suavizado")} />
          <div className="mo-chips">
            {EASE_PRESETS.map((p) => <button key={p.id} className={"mo-chip" + (JSON.stringify(p.ease) === JSON.stringify(kf.ease) ? " on" : "")} onClick={() => set(p.ease, false)}>{p.label}</button>)}
          </div>
          {refs.length === 1 && first && (
            <div className="mo-kfvals">
              <label className="opt-line"><span>Tiempo</span><span className="hint small" style={{ margin: 0 }}>{kf.t.toFixed(2)} s · fotograma {Math.round(kf.t * comp.fps)}</span></label>
              {isNum && <label className="opt-line"><span>Valor</span><NumField value={kf.v as number} step={PROPS[first.prop].step} decimals={1} suffix={PROPS[first.prop].unit} onCommit={(v) => commit("Valor del fotograma", (d) => setKeyframeValue(d, null, first, v))} /></label>}
            </div>
          )}
          <div className="hint small">{refs.length} fotograma{refs.length === 1 ? "" : "s"} seleccionado{refs.length === 1 ? "" : "s"} · arrastra los puntos de la curva</div>
        </div>
      )}
    </Section>
  );
}

// ---------- Capa: emparentado, trayecto y duración ----------
export function LayerSection() {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit);
  const activeId = useApp((s) => s.activeLayerId);
  const layer = doc.layers.find((l) => l.id === activeId);
  const comp = compOf(doc)!;
  if (!layer) return null;
  const a = comp.anims[layer.id];
  const parents = doc.layers.filter((l) => l.id !== layer.id && !isAncestor(comp, layer.id, l.id));
  const paths = doc.layers.filter((l) => l.kind === "path" && l.id !== layer.id);
  return (
    <>
    <Section title="Capa" defaultOpen={true}>
      <div className="mo-form">
        <label className="opt-line"><span>Principal (emparentar)</span>
          <select value={a?.parentId ?? ""} onChange={(e) => commit("Emparentar capa", (d) => setParent(d, null, layer.id, e.target.value || null))}>
            <option value="">Ninguna</option>
            {parents.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label className="opt-line"><span>Seguir un trazado</span>
          <select value={a?.pathLayerId ?? ""} onChange={(e) => commit("Seguir trazado", (d) => {
            let x = setLayerAnim(d, null, layer.id, { pathLayerId: e.target.value || null });
            if (e.target.value && !isAnimated(comp.anims[layer.id], "pathT")) {
              const t0 = 0, t1 = compOf(x)!.duration;
              x = setPropValue(toggleAnimated(x, null, layer.id, "pathT", t0), null, layer.id, "pathT", 0, t0);
              x = setPropValue(toggleKeyframe(x, null, layer.id, "pathT", t1), null, layer.id, "pathT", 100, t1);
            }
            return x;
          })}>
            <option value="">Ninguno</option>
            {paths.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        {a?.pathLayerId && <label className="opt-line"><span>Orientar según el trazado</span><input type="checkbox" checked={a.autoOrient} onChange={(e) => commit("Orientar al trazado", (d) => setLayerAnim(d, null, layer.id, { autoOrient: e.target.checked }))} /></label>}
        <label className="opt-line"><span>Mate de pista</span>
          <select aria-label="Mate de pista" value={a?.matte?.layerId ?? ""} onChange={(e) => commit("Mate de pista", (d) => setMatte(d, null, layer.id, e.target.value ? { layerId: e.target.value, mode: a?.matte?.mode ?? "alpha" } : null))}>
            <option value="">Ninguno</option>
            {doc.layers.filter((l) => l.id !== layer.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        {a?.matte && <label className="opt-line"><span>Modo del mate</span>
          <select aria-label="Modo del mate" value={a.matte.mode} onChange={(e) => commit("Modo del mate", (d) => setMatte(d, null, layer.id, { layerId: a.matte!.layerId, mode: e.target.value as MatteMode }))}>
            {MATTE_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>}
        <label className="opt-line"><span>Repetir animación</span>
          <select aria-label="Repetir animación" data-testid="mo-loop" value={a?.loop ?? ""} onChange={(e) => commit("Repetir animación", (d) => setLayerAnim(d, null, layer.id, { loop: (e.target.value || undefined) as LoopMode | undefined }))}>
            <option value="">No</option>
            {LOOP_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>
        <label className="opt-line"><span>Aparece en</span><NumField value={a?.inT ?? 0} step={0.1} min={0} max={comp.duration} decimals={2} suffix="s" onCommit={(v) => commit("Entrada de la capa", (d) => setLayerAnim(d, null, layer.id, { inT: v }))} /></label>
        <label className="opt-line"><span>Desaparece en</span><NumField value={a?.outT ?? comp.duration} step={0.1} min={0} max={comp.duration} decimals={2} suffix="s" onCommit={(v) => commit("Salida de la capa", (d) => setLayerAnim(d, null, layer.id, { outT: v >= comp.duration ? null : v }))} /></label>
        <button className="btn sm" disabled={!a} onClick={() => commit("Quitar animación", (d) => clearLayerAnim(d, null, layer.id))}><Icon name="trash" size={14} /> Quitar toda la animación de la capa</button>
      </div>
    </Section>
    <ParticlesSection l={layer} />
    <RepeaterSection l={layer} />
    </>
  );
}

export function OnionSection() {
  const o = useMotion((s) => s.onion); const set = useMotion((s) => s.setOnion);
  return (
    <Section title="Papel cebolla" defaultOpen={false}>
      <div className="mo-form">
        <label className="opt-line"><span>Mostrar fotogramas vecinos</span><input type="checkbox" checked={o.on} onChange={(e) => set({ on: e.target.checked })} /></label>
        <label className="opt-line"><span>Anteriores (rojo)</span><NumField value={o.before} min={0} max={6} width={52} onCommit={(v) => set({ before: Math.round(v) })} /></label>
        <label className="opt-line"><span>Siguientes (verde)</span><NumField value={o.after} min={0} max={6} width={52} onCommit={(v) => set({ after: Math.round(v) })} /></label>
        <label className="opt-line"><span>Separación (fotogramas)</span><NumField value={o.stepFrames} min={1} max={60} width={52} onCommit={(v) => set({ stepFrames: Math.round(v) })} /></label>
        <label className="opt-line"><span>Solo la capa activa</span><input type="checkbox" checked={o.solo} onChange={(e) => set({ solo: e.target.checked })} /></label>
      </div>
    </Section>
  );
}

// ---------- Exportar ----------
let exportCtl: { cancelled: boolean } | null = null;
export async function runExport() {
  const app = useApp.getState(); const m = useMotion.getState();
  const doc = app.doc; if (!doc || m.exporting !== null) return;
  const comp = compOf(doc)!; m.setPlaying(false);
  const ctl = { cancelled: false }; exportCtl = ctl;
  const end = beginTask("una exportación de animación");
  useMotion.getState().setExport({ exporting: 0, exportWarnings: [] });
  try {
    const res = await exportMotion(m.exportKind, doc, comp, { scale: m.exportScale, signal: ctl, time: m.t, onProgress: (p) => useMotion.getState().setExport({ exporting: p }) });
    const info = EXPORT_INFO[m.exportKind];
    const saved = await saveFile({ blob: res.blob, defaultName: `${doc.name}.${res.ext}`, filterName: info.label, extensions: [res.ext] });
    if (saved) app.toast(`Exportado como ${info.label} (${(res.blob.size / 1024 / 1024).toFixed(1)} MB)`);
    useMotion.getState().setExport({ exportWarnings: res.warnings });
    res.warnings.slice(0, 3).forEach((w) => app.toast(w));
    if (res.warnings.length > 3) app.toast(`Hay ${res.warnings.length - 3} avisos más en el panel Exportar.`);
  } catch (e) {
    if (!ctl.cancelled) app.toast((e as Error).message || "No se pudo exportar.", "error");
  } finally { useMotion.getState().setExport({ exporting: null }); exportCtl = null; end(); }
}

export function ExportSection() {
  const kind = useMotion((s) => s.exportKind); const scale = useMotion((s) => s.exportScale); const busy = useMotion((s) => s.exporting);
  const set = useMotion((s) => s.setExport);
  const warnings = useMotion((s) => s.exportWarnings);
  return (
    <Section title="Exportar">
      <div className="mo-form">
        <label className="opt-line"><span>Formato</span>
          <select value={kind} disabled={busy !== null} onChange={(e) => { const k = e.target.value as typeof kind; set({ exportKind: k, exportScale: k === "gif" ? 0.5 : 1, exportWarnings: [] }); }}>
            {Object.entries(EXPORT_INFO).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
        <div className="hint small" style={{ margin: 0 }}>{EXPORT_INFO[kind].hint}</div>
        {kind !== "lottie" && kind !== "riv" && <label className="opt-line"><span>Tamaño</span>
          <select value={scale} disabled={busy !== null} onChange={(e) => set({ exportScale: +e.target.value })}>
            {[1, 0.75, 0.5, 0.25].map((s) => <option key={s} value={s}>{Math.round(s * 100)}%</option>)}
          </select>
        </label>}
        {busy === null
          ? <button className="btn" onClick={() => void runExport()} data-act="export-motion"><Icon name="download" size={15} /> Exportar {EXPORT_INFO[kind].label}</button>
          : <div className="mo-progress"><div style={{ width: `${Math.round(busy * 100)}%` }} /><button className="btn sm" onClick={() => { if (exportCtl) exportCtl.cancelled = true; }}>Cancelar</button></div>}
        {warnings.length > 0 && <ul className="hint small" data-testid="export-warnings" style={{ margin: 0, paddingLeft: 16 }}>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      </div>
    </Section>
  );
}

export type { KeyRef };
