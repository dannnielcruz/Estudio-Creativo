import { xferDragEnd } from "../multiwin/xfer";
import { NOT_PER_LETTER, textColorTarget, toastOnce, useTextColorTarget } from "../textColor";
import { holdTextFocus } from "../textFocus";
import { useTouch } from "../touch/touchStore";
import { canPinPanels } from "../touch/PanelPin";
import { NumberInput } from "./NumberInput";
import { GRADIENT_SCALE, BRUSH_SHAPES, defaultBrush, type PathBrush } from "@estudio/document";
import { bounceRow } from "../chrome/bounce";
import { copyOnDrop } from "../dragMods";
import { useRef, useState } from "react";
import {
  addArtboard, isMesh, defaultMesh, colorAlpha, withStopAlpha, defaultGradient, defaultPattern, PATTERN_KINDS, isGradient, setPathStyle, updateArtboard, removeArtboard,
  updateLayer, type Gradient, type Pattern, type PatternKind, type Paint, type PathLayer,
} from "@estudio/document";
import { useApp } from "../store";
import { useFlip } from "../chrome/flip";
import { useReveal } from "../chrome/reveal";
import { LayerName, useRename } from "../chrome/rename";
import { useVector } from "../vectorStore";
import { MeshEditor } from "./VectorAdvanced";
import { FxSection, RepeaterSection, Section, TextControls } from "./Panels";
import { BrandDots } from "./BrandDots";
import { WidthControls } from "./WidthControls";
import { Icon } from "./Icon";
import {
  alignSelection, blendSelection, spaceSelection, distributeSelection, duplicateSelection, dropLayer, deleteSelection, exportSvgFile, exportPdfFile, flipSelection, moveSelectionTo, reorderSelection,
  resizeSelection, rotateSelection, selectIds, selectionBox, selectedLayers,
} from "../vectorActions";
import { ColorControl } from "../color";

const KIND_GLYPH: Record<string, string> = { raster: "▦", text: "T", shape: "◆", path: "✒" };

export function VectorLayers() {
  const doc = useApp((s) => s.doc); const patchLayer = useApp((s) => s.patchLayer);
  const sel = useVector((s) => s.sel);
  const flip = useFlip<HTMLUListElement>([doc?.layers.map((l) => l.id).join(",")]);
  const dragId = useRef<string | null>(null);
  useReveal(flip, sel.at(-1), sel);
  const renaming = useRename((s) => s.id);
  if (!doc) return null;
  const list = [...doc.layers].reverse();
  const click = (e: React.MouseEvent, id: string) => {
    const last = sel.at(-1);
    if (e.shiftKey && !e.metaKey && !e.ctrlKey && last) {
      const a = doc.layers.findIndex((l) => l.id === last), b = doc.layers.findIndex((l) => l.id === id);
      const range = doc.layers.slice(Math.min(a, b), Math.max(a, b) + 1).map((l) => l.id);
      // La última elegida sigue siendo el ancla del siguiente rango.
      selectIds([...new Set([...sel.filter((x) => x !== last), ...range.filter((x) => x !== last), last])]);
    } else if (e.metaKey || e.ctrlKey) selectIds(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
    else selectIds(doc.layers.find((l) => l.id === id)?.groupId ? doc.layers.filter((l) => l.groupId === doc.layers.find((x) => x.id === id)!.groupId).map((l) => l.id) : [id]);
  };
  const has = sel.length > 0;
  return (
    <Section title="Capas" actions={<>
      <button className="icon-btn sm" disabled={!has} onClick={() => reorderSelection("top")} title="Traer al frente"><Icon name="toTop" size={15} /></button>
      <button className="icon-btn sm" disabled={!has} onClick={() => reorderSelection(1)} title="Subir"><Icon name="up" size={15} /></button>
      <button className="icon-btn sm" disabled={!has} onClick={() => reorderSelection(-1)} title="Bajar"><Icon name="down" size={15} /></button>
      <button className="icon-btn sm" disabled={!has} onClick={() => reorderSelection("bottom")} title="Enviar al fondo"><Icon name="toBottom" size={15} /></button>
      <button className="icon-btn sm" disabled={!has} onClick={() => duplicateSelection()} title="Duplicar (Ctrl/⌘+J)"><Icon name="copy" size={15} /></button>
      <button className="icon-btn sm" disabled={!has} onClick={deleteSelection} title="Eliminar"><Icon name="trash" size={15} /></button>
    </>}>
      <ul className="layers" data-testid="vector-layers" ref={flip} data-layer-list>
        {list.length === 0 && <li className="empty">Aún no hay objetos. Dibuja con la pluma (P) o con una forma (U), o importa un SVG.</li>}
        {list.map((l) => (
          <li key={l.id} data-flip={l.id} data-reveal={l.id} className={sel.includes(l.id) ? "on" : ""} onClick={(e) => click(e, l.id)} draggable={renaming !== l.id}
            onDragStart={() => { dragId.current = l.id; }} onDragEnd={(e) => void xferDragEnd(e, sel.includes(l.id) ? sel : [l.id])} onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { const from = dragId.current; dragId.current = null; if (from) { dropLayer(from, l.id, copyOnDrop(e)); bounceRow(from); } }}>
            <button className="icon-btn sm" title={l.visible ? "Ocultar" : "Mostrar"} onClick={(e) => { e.stopPropagation(); patchLayer(l.id, { visible: !l.visible }, l.visible ? "Ocultar" : "Mostrar"); }}>
              <Icon name={l.visible ? "eye" : "eyeOff"} size={16} />
            </button>
            <span className={"kind " + l.kind}>{KIND_GLYPH[l.kind]}</span>
            <LayerName id={l.id} name={l.name} onRename={(v) => patchLayer(l.id, { name: v }, "Renombrar capa")} />
            {l.kind === "path" && l.symbol ? <span className="tag" title="Instancia de un símbolo">símbolo</span> : l.groupId && <span className="tag" title="Forma parte de un grupo">grupo</span>}
            <button className={"icon-btn sm" + (l.locked ? " lit" : "")} title={l.locked ? "Desbloquear" : "Bloquear"} onClick={(e) => { e.stopPropagation(); patchLayer(l.id, { locked: !l.locked }, "Bloquear"); }}>
              <Icon name="lock" size={14} />
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// ---------- Apariencia ----------

const DASHES: { id: string; label: string; v: number[] }[] = [
  { id: "solid", label: "Continuo", v: [] }, { id: "dash", label: "Rayas", v: [12, 8] }, { id: "dot", label: "Puntos", v: [1, 8] },
];
const dashMode = (d: number[]) => (!d.length ? "solid" : d[0] < 0.1 ? "dot" : "dash");

export function PaintEditor({ label, paint, onChange, onDone, allowGradient = true, bare = false, allowMesh = false }: {
  label: string; paint: Paint | null; onChange(p: Paint | null, live: boolean): void; onDone(): void; allowGradient?: boolean;
  /** Sin la cabecera para elegir el tipo de relleno (quien lo usa ya lo decidió). */
  bare?: boolean;
  /** Malla de degradado (solo el relleno de Vector). */
  allowMesh?: boolean;
}) {
  // El tamaño del degradado se edita en la tablet (táctil o DeX); en Mac y Windows solo se respeta.
  const tablet = useTouch((s) => canPinPanels(s.isTouch));
  const pat = paint && typeof paint !== "string" && paint.type === "pattern" ? paint : null;
  const mode = paint === null ? "none" : pat ? "pattern" : isMesh(paint) ? "mesh" : isGradient(paint) ? "gradient" : "solid";
  const g = isGradient(paint) ? paint : null;
  const setP = (patch: Partial<Pattern>, live = true) => onChange({ ...(pat ?? defaultPattern("dots", typeof paint === "string" ? paint : g?.stops[0].color)), ...patch }, live);
  const setG = (patch: Partial<Gradient>, live = true) => onChange({ ...(g ?? defaultGradient()), ...patch }, live);
  return (
    <div className="paint" data-paint={label}>
      {!bare && (
        <div className="paint-head">
          <b>{label}</b>
          <div className="seg sm">
            <button className={mode === "none" ? "on" : ""} onClick={() => onChange(null, false)}>Ninguno</button>
            <button className={mode === "solid" ? "on" : ""} onClick={() => onChange(typeof paint === "string" ? paint : g ? colorAlpha(g.stops[0].color).color : "#6d5efc", false)}>Sólido</button>
            {allowGradient && <button className={mode === "gradient" ? "on" : ""} onClick={() => onChange(g ?? defaultGradient(typeof paint === "string" ? paint : undefined), false)} data-gradient>Degradado</button>}
            {allowGradient && <button className={mode === "pattern" ? "on" : ""} onClick={() => onChange(pat ?? defaultPattern("dots", typeof paint === "string" ? paint : g?.stops[0].color), false)} data-pattern>Motivo</button>}
            {allowMesh && <button className={mode === "mesh" ? "on" : ""} onClick={() => onChange(isMesh(paint) ? paint : defaultMesh(typeof paint === "string" ? paint : g?.stops[0].color), false)} data-mesh>Malla</button>}
          </div>
        </div>
      )}
      {mode === "solid" && (
        <>
          <div className="opt">Color<ColorControl label={`Color: ${label}`} value={paint as string} onChange={(c) => onChange(c, true)} onCommit={onDone} /></div>
          <BrandDots current={paint as string} onPick={(c) => { onChange(c, false); }} />
        </>
      )}
      {isMesh(paint) && <MeshEditor mesh={paint} onChange={onChange} onDone={onDone} />}
      {pat && (
        <div className="grad" data-testid="pattern-editor">
          <div className="grad-bar" style={{ background: pat.bg ?? "transparent", backgroundImage: `repeating-linear-gradient(${pat.angle + 45}deg, ${pat.fg} 0 3px, transparent 3px 8px)` }} />
          <div className="row">
            <select value={pat.kind} onChange={(e) => setP({ kind: e.target.value as PatternKind }, false)} aria-label="Tipo de motivo">
              {PATTERN_KINDS.map((k) => <option key={k} value={k}>{PATTERN_LABELS[k]}</option>)}
            </select>
          </div>
          <div className="opt">Color<ColorControl label="Color del motivo" value={pat.fg} onChange={(c) => setP({ fg: c })} onCommit={onDone} /></div>
          <div className="opt">Fondo<ColorControl label="Color de fondo del motivo" value={pat.bg ?? "#ffffff"} onChange={(c) => setP({ bg: c })} onCommit={onDone} />
            <button className="btn sm" onClick={() => setP({ bg: pat.bg ? null : "#ffffff" }, false)}>{pat.bg ? "Transparente" : "Con fondo"}</button></div>
          <label className="opt grow">Tamaño<input type="range" min={4} max={160} value={pat.size} onChange={(e) => setP({ size: +e.target.value })} onPointerUp={onDone} aria-label="Tamaño del motivo" /><b>{pat.size}px</b></label>
          <label className="opt grow">Ángulo<input type="range" min={0} max={360} value={pat.angle} onChange={(e) => setP({ angle: +e.target.value })} onPointerUp={onDone} aria-label="Ángulo del motivo" /><b>{pat.angle}°</b></label>
        </div>
      )}
      {g && (
        <div className="grad">
          <div className="grad-bar alpha-bg"><i style={{ background: gradCss(g) }} /></div>
          <div className="row">
            <select value={g.type} onChange={(e) => setG({ type: e.target.value as Gradient["type"] }, false)} aria-label="Tipo de degradado">
              <option value="linear">Lineal</option><option value="radial">Radial</option><option value="conic">Cónico</option>
            </select>
            {g.type !== "radial" && <label className="opt grow">Ángulo<input type="range" min={0} max={360} value={g.angle} onChange={(e) => setG({ angle: +e.target.value })} onPointerUp={onDone} /><b>{g.angle}°</b></label>}
          </div>
          {tablet && g.type !== "conic" && <GradientSize value={g.scale ?? 1} onChange={(scale, live) => setG({ scale }, live)} onDone={onDone} />}
          {g.stops.map((s, i) => {
            const { alpha } = colorAlpha(s.color);
            const stop = (patch: Partial<Gradient["stops"][number]>) => setG({ stops: g.stops.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
            const pct = Math.round(alpha * 100);
            return (
              <div className="stop-item" key={i}>
                <div className="row stop">
                  <ColorControl label={`Color ${i + 1}`} alpha value={s.color} onChange={(c) => stop({ color: c })} onCommit={onDone} />
                  <input type="range" min={0} max={100} value={Math.round(s.offset * 100)} onChange={(e) => stop({ offset: +e.target.value / 100 })} onPointerUp={onDone} aria-label={`Posición ${i + 1}`} />
                  <button className="icon-btn sm" disabled={g.stops.length <= 2} title="Quitar color" onClick={() => setG({ stops: g.stops.filter((_, k) => k !== i) }, false)}><Icon name="x" size={13} /></button>
                </div>
                <div className="row stop-alpha">
                  <span>Opacidad</span>
                  <input type="range" min={0} max={100} value={pct} onChange={(e) => stop({ color: withStopAlpha(s.color, +e.target.value / 100) })} onPointerUp={onDone} onKeyUp={onDone} aria-label={`Opacidad del color ${i + 1}`} />
                  <NumberInput min={0} max={100} value={pct} onValue={(v) => stop({ color: withStopAlpha(s.color, v / 100) })} onBlur={onDone} aria-label={`Opacidad del color ${i + 1} en %`} />
                  <b>%</b>
                </div>
              </div>
            );
          })}
          <button className="btn sm" onClick={() => setG({ stops: [...g.stops, { offset: 0.5, color: "#ffd166" }].sort((a, b) => a.offset - b.offset) }, false)}><Icon name="plus" size={13} /> Agregar color</button>
        </div>
      )}
    </div>
  );
}

const PATTERN_LABELS: Record<PatternKind, string> = { dots: "Puntos", stripes: "Rayas", grid: "Cuadrícula", checker: "Ajedrez", zigzag: "Zigzag", diamonds: "Rombos" };

/** Deslizador grueso y botones de 1 % para ajustar fino con el dedo o el S Pen; cada ajuste es un solo paso de deshacer. */
function GradientSize({ value, onChange, onDone }: { value: number; onChange(scale: number, live: boolean): void; onDone(): void }) {
  const pct = Math.round(value * 100), min = GRADIENT_SCALE.min * 100, max = GRADIENT_SCALE.max * 100;
  const to = (v: number) => Math.min(max, Math.max(min, v)) / 100;
  return (
    <div className="grad-size" data-testid="grad-size">
      <div className="row"><span>Tamaño</span><NumberInput min={min} max={max} value={pct} onValue={(v) => onChange(to(v), true)} onBlur={onDone} aria-label="Tamaño del degradado en %" /><b>%</b></div>
      <div className="row">
        <button className="icon-btn" aria-label="Reducir tamaño del degradado 1 %" disabled={pct <= min} onClick={() => onChange(to(pct - 1), false)}>−</button>
        <input type="range" min={min} max={max} value={pct} onChange={(e) => onChange(to(+e.target.value), true)} onPointerUp={onDone} onKeyUp={onDone} aria-label="Tamaño del degradado" />
        <button className="icon-btn" aria-label="Aumentar tamaño del degradado 1 %" disabled={pct >= max} onClick={() => onChange(to(pct + 1), false)}>+</button>
      </div>
    </div>
  );
}

function gradCss(g: Gradient): string {
  const stops = [...g.stops].sort((a, b) => a.offset - b.offset).map((s) => `${s.color} ${Math.round(s.offset * 100)}%`).join(", ");
  if (g.type === "conic") return `conic-gradient(from ${g.angle}deg, ${stops})`;
  return g.type === "radial" ? `radial-gradient(circle, ${stops})` : `linear-gradient(${g.angle + 90}deg, ${stops})`;
}

function BrushControls({ brush, apply, done }: { brush?: PathBrush; apply: (p: Partial<PathLayer>, label: string, live: boolean) => void; done: (l: string) => () => void }) {
  const set = (patch: Partial<PathBrush>, live = true) => apply({ brush: { ...(brush ?? defaultBrush()), ...patch } }, "Pincel", live);
  if (!brush) return <div className="opt-line"><span>Pincel</span><div className="seg sm"><button data-act="brush-on" onClick={() => apply({ brush: defaultBrush() }, "Pincel de arte", false)}>Pincel de arte…</button></div></div>;
  const slider = (label: string, key: "size" | "spacing" | "scatter" | "sizeJitter" | "rotateJitter", min: number, max: number, unit: string) => (
    <label className="opt">{label}<input type="range" min={min} max={max} value={brush[key]} onChange={(e) => set({ [key]: +e.target.value })} onPointerUp={done("Pincel")} /><b>{brush[key]}{unit}</b></label>
  );
  return (
    <>
      <div className="opt-line"><span>Pincel</span><div className="seg sm"><button data-act="brush-off" onClick={() => apply({ brush: undefined }, "Quitar pincel", false)}>Quitar</button>
        <button onClick={() => set({ seed: Math.floor(Math.random() * 99999) }, false)}>Otra tirada</button></div></div>
      <div className="seg sm" data-testid="brush-shapes">{BRUSH_SHAPES.map((b) => <button key={b.id} className={brush.shape === b.id ? "on" : ""} onClick={() => set({ shape: b.id }, false)}>{b.label}</button>)}</div>
      {slider("Tamaño", "size", 2, 80, "px")}
      {slider("Separación", "spacing", 10, 400, "%")}
      {slider("Dispersión", "scatter", 0, 60, "px")}
      {slider("Variar tamaño", "sizeJitter", 0, 100, "%")}
      {slider("Variar giro", "rotateJitter", 0, 180, "°")}
      <div className="opt-line"><span>Giro</span><div className="seg sm">
        <button className={brush.follow ? "on" : ""} onClick={() => set({ follow: true }, false)}>Sigue el trazo</button>
        <button className={!brush.follow ? "on" : ""} onClick={() => set({ follow: false }, false)}>Fijo</button></div></div>
      <div className="opt-line"><span>Afinado</span><div className="seg sm">{([["none", "Ninguno"], ["end", "Al final"], ["both", "Ambos"]] as const).map(([id, t]) => <button key={id} className={brush.taper === id ? "on" : ""} onClick={() => set({ taper: id }, false)}>{t}</button>)}</div></div>
    </>
  );
}

export function VectorAppearance() {
  const doc = useApp((s) => s.doc); const { preview, commit, endPreview } = useApp.getState();
  const v = useVector();
  const targets = (doc ? selectedLayers(doc, v.sel) : []).filter((l): l is PathLayer => l.kind === "path");
  const main = targets.at(-1);
  const ids = targets.map((l) => l.id);
  const cur = main ?? { fill: v.style.fill, stroke: v.style.stroke, strokeWidth: v.style.strokeWidth, dash: [] as number[], cap: "butt", join: "miter", miterLimit: 4, fillRule: "nonzero", opacity: 1 } as Partial<PathLayer> & Pick<PathLayer, "fill" | "stroke" | "strokeWidth" | "dash" | "cap" | "join" | "miterLimit" | "fillRule" | "opacity">;

  const picked = useTextColorTarget();
  const apply = (patch: Partial<PathLayer>, label: string, live: boolean) => {
    // Con letras seleccionadas solo cambian ellas: color sólido; lo demás se avisa y no toca el texto.
    const t = textColorTarget();
    if (t) {
      if ("fill" in patch && typeof patch.fill === "string") { t.set(patch.fill, live); if (!live) t.end(); }
      else toastOnce(NOT_PER_LETTER);
      return;
    }
    if ("fill" in patch) v.setStyle({ fill: patch.fill ?? null });
    if ("stroke" in patch) v.setStyle({ stroke: patch.stroke ?? null });
    if ("strokeWidth" in patch) v.setStyle({ strokeWidth: patch.strokeWidth ?? 0 });
    if (!ids.length) return;
    if (live) preview((d) => setPathStyle(d, ids, patch)); else commit(label, (d) => setPathStyle(d, ids, patch));
  };
  const done = (label: string) => () => { const t = textColorTarget(); if (t) t.end(); else if (ids.length) endPreview(label); };
  // La opacidad vale para cualquier objeto seleccionado (trazados, formas y texto).
  const allSel = doc ? selectedLayers(doc, v.sel) : [];
  const opNow = allSel.length ? allSel[allSel.length - 1].opacity : cur.opacity;
  const setOpacity = (o: number) => { if (allSel.length) preview((d) => allSel.reduce((acc, l) => updateLayer(acc, l.id, { opacity: o }), d)); };
  if (!doc) return null;
  return (
    <Section title={allSel.length ? "Apariencia" : "Estilo de objetos nuevos"}>
      <div style={{ display: "contents" }} data-text-style onMouseDown={holdTextFocus}>
        <PaintEditor label="Relleno" allowMesh paint={picked?.color ?? cur.fill} onChange={(p, live) => apply({ fill: p }, "Relleno", live)} onDone={done("Relleno")} />
        <PaintEditor label="Borde" paint={cur.stroke} onChange={(p, live) => apply({ stroke: p, strokeWidth: p && !cur.strokeWidth ? 3 : cur.strokeWidth }, "Borde", live)} onDone={done("Borde")} />
      </div>
      {cur.stroke && (
        <>
          <label className="opt">Grosor<input type="range" min={0} max={60} step={0.5} value={cur.strokeWidth} onChange={(e) => apply({ strokeWidth: +e.target.value }, "Grosor", true)} onPointerUp={done("Grosor")} /><b>{cur.strokeWidth}px</b></label>
          <div className="opt-line"><span>Trazo</span><div className="seg sm">{DASHES.map((d) => <button key={d.id} className={dashMode(cur.dash) === d.id ? "on" : ""}
            onClick={() => apply(d.id === "dot" ? { dash: [0.01, Math.max(6, cur.strokeWidth * 2)], cap: "round" } : { dash: d.v }, "Guiones", false)}>{d.label}</button>)}</div></div>
          <div className="opt-line"><span>Remates</span><div className="seg sm">{(["butt", "round", "square"] as const).map((c) => <button key={c} className={cur.cap === c ? "on" : ""} onClick={() => apply({ cap: c }, "Remate", false)}>{c === "butt" ? "Plano" : c === "round" ? "Redondo" : "Cuadrado"}</button>)}</div></div>
          <div className="opt-line"><span>Uniones</span><div className="seg sm">{(["miter", "round", "bevel"] as const).map((c) => <button key={c} className={cur.join === c ? "on" : ""} onClick={() => apply({ join: c }, "Unión", false)}>{c === "miter" ? "Punta" : c === "round" ? "Redonda" : "Bisel"}</button>)}</div></div>
          {cur.join === "miter" && <label className="opt">Límite de punta<input type="range" min={1} max={20} value={cur.miterLimit} onChange={(e) => apply({ miterLimit: +e.target.value }, "Límite de punta", true)} onPointerUp={done("Límite de punta")} /><b>{cur.miterLimit}</b></label>}
        </>
      )}
      {allSel.length > 0 && (
        <label className="opt">Opacidad<input type="range" min={0} max={100} data-testid="vec-opacity" value={Math.round(opNow * 100)} onChange={(e) => setOpacity(+e.target.value / 100)} onPointerUp={() => { if (allSel.length) endPreview("Opacidad"); }} /><b>{Math.round(opNow * 100)}%</b></label>
      )}
      {ids.length > 0 && (
        <>
          <div className="opt-line"><span>Relleno de huecos</span><div className="seg sm">
            <button className={cur.fillRule === "nonzero" ? "on" : ""} onClick={() => apply({ fillRule: "nonzero" }, "Regla de relleno", false)}>Todo</button>
            <button className={cur.fillRule === "evenodd" ? "on" : ""} onClick={() => apply({ fillRule: "evenodd" }, "Regla de relleno", false)}>Con huecos</button></div></div>
        </>
      )}
      {main && cur.stroke && <WidthControls key={main.id} layer={main} />}
      {main && cur.stroke && <BrushControls brush={main.brush} apply={apply} done={done} />}
      {!ids.length && <p className="hint">Se aplica a lo que dibujes después. Selecciona un objeto para editar el suyo.</p>}
    </Section>
  );
}

// ---------- Transformar y alinear ----------

function NumField({ label, value, onCommit, disabled }: { label: string; value: number | ""; onCommit(n: number): void; disabled?: boolean }) {
  return (
    <label className="opt">{label}
      <NumberInput disabled={disabled} live={false} value={value === "" ? "" : Math.round(value * 100) / 100} onValue={onCommit} />
    </label>
  );
}

/** Efectos de un objeto: sombra, brillo y trazo (estilos de capa) y máscara de recorte con el objeto de abajo. */
export function VectorEffects() {
  const doc = useApp((s) => s.doc); const sel = useVector((s) => s.sel);
  const l = sel.length === 1 ? doc?.layers.find((x) => x.id === sel[0]) : undefined;
  if (!doc || !l) return null;
  const i = doc.layers.findIndex((x) => x.id === l.id);
  const toggleClip = () => useApp.getState().commit(l.clip ? "Liberar máscara de recorte" : "Máscara de recorte", (d) => updateLayer(d, l.id, { clip: l.clip ? undefined : true }));
  return (
    <>
      <Section title="Máscara de recorte" defaultOpen={false}>
        <button className="btn sm" data-testid="vector-clip" disabled={i <= 0} onClick={toggleClip}>{l.clip ? "Liberar máscara de recorte" : "Recortar con el objeto de abajo"}</button>
        <p className="hint">El objeto solo se ve dentro de la forma del que tiene debajo. Se exporta a PNG y JPG; el SVG no la incluye todavía.</p>
      </Section>
      <FxSection l={l} />
      <RepeaterSection l={l} />
    </>
  );
}

/** Texto de la capa seleccionada (si es una sola y de texto). */
export function VectorText() {
  const doc = useApp((s) => s.doc); const sel = useVector((s) => s.sel);
  const l = sel.length === 1 ? doc?.layers.find((x) => x.id === sel[0]) : undefined;
  if (!l || l.kind !== "text") return null;
  return <Section title="Texto"><TextControls key={l.id} l={l} /></Section>;
}

export function VectorTransform() {
  const doc = useApp((s) => s.doc);
  const sel = useVector((s) => s.sel); const alignTo = useVector((s) => s.alignTo); const setAlignTo = useVector((s) => s.setAlignTo);
  const [angle, setAngle] = useState(15);
  const [gap, setGap] = useState(10); const [steps, setSteps] = useState(5);
  const box = selectionBox(doc, sel);
  const has = !!box;
  const AL = [["left", "alignLeft", "Izquierda"], ["centerX", "alignCenterX", "Centro horizontal"], ["right", "alignRight", "Derecha"], ["top", "alignTop", "Arriba"], ["centerY", "alignCenterY", "Centro vertical"], ["bottom", "alignBottom", "Abajo"]] as const;
  return (
    <Section title="Transformar y alinear">
      <div className="grid2">
        <NumField label="X" value={box?.x ?? ""} disabled={!has} onCommit={(n) => moveSelectionTo(n, null)} />
        <NumField label="Y" value={box?.y ?? ""} disabled={!has} onCommit={(n) => moveSelectionTo(null, n)} />
        <NumField label="Ancho" value={box?.width ?? ""} disabled={!has} onCommit={(n) => resizeSelection(n, null)} />
        <NumField label="Alto" value={box?.height ?? ""} disabled={!has} onCommit={(n) => resizeSelection(null, n)} />
      </div>
      <div className="btn-row">
        <button className="btn sm" disabled={!has} onClick={() => rotateSelection(-90)} title="Girar 90° a la izquierda"><Icon name="rotate" size={14} /> −90°</button>
        <button className="btn sm" disabled={!has} onClick={() => rotateSelection(90)} title="Girar 90° a la derecha"><Icon name="rotate" size={14} /> +90°</button>
        <button className="icon-btn sm" disabled={!has} onClick={() => flipSelection("h")} title="Voltear horizontal"><Icon name="flipH" size={16} /></button>
        <button className="icon-btn sm" disabled={!has} onClick={() => flipSelection("v")} title="Voltear vertical"><Icon name="flipV" size={16} /></button>
      </div>
      <div className="row">
        <label className="opt grow">Girar<NumberInput style={{ width: 64 }} value={angle} onValue={setAngle} />°</label>
        <button className="btn sm" disabled={!has} onClick={() => rotateSelection(angle)}>Aplicar</button>
      </div>
      <div className="opt-line"><span>Alinear a</span><div className="seg sm">
        <button className={alignTo === "selection" ? "on" : ""} onClick={() => setAlignTo("selection")}>Selección</button>
        <button className={alignTo === "key" ? "on" : ""} onClick={() => setAlignTo("key")} title="Respecto a un objeto: tócalo otra vez para elegirlo">Clave</button>
        <button className={alignTo === "artboard" ? "on" : ""} onClick={() => setAlignTo("artboard")}>Mesa</button></div></div>
      {alignTo === "key" && <span className="hint small">Toca uno de los objetos elegidos: ese no se mueve.</span>}
      <div className="btn-row align">
        {AL.map(([m, icon, tip]) => <button key={m} className="icon-btn sm" disabled={!has} title={tip} onClick={() => alignSelection(m)} data-align={m}><Icon name={icon} size={17} /></button>)}
        <button className="icon-btn sm" disabled={sel.length < 3} title="Distribuir horizontalmente" onClick={() => distributeSelection("horizontal")}><Icon name="distributeH" size={17} /></button>
        <button className="icon-btn sm" disabled={sel.length < 3} title="Distribuir verticalmente" onClick={() => distributeSelection("vertical")}><Icon name="distributeV" size={17} /></button>
      </div>
      <div className="row">
        <label className="opt grow">Espacio<NumberInput style={{ width: 64 }} value={gap} onValue={setGap} data-testid="space-gap" />px</label>
        <button className="btn sm" disabled={sel.length < 2} onClick={() => spaceSelection("horizontal", gap)} data-testid="space-h" title="Dejar este espacio en horizontal">Horizontal</button>
        <button className="btn sm" disabled={sel.length < 2} onClick={() => spaceSelection("vertical", gap)} data-testid="space-v" title="Dejar este espacio en vertical">Vertical</button>
      </div>
      <div className="row">
        <label className="opt grow">Pasos<NumberInput style={{ width: 64 }} value={steps} onValue={setSteps} data-testid="blend-steps" /></label>
        <button className="btn sm" disabled={sel.length !== 2} onClick={() => blendSelection(steps)} data-testid="blend-apply" title="Crear formas intermedias entre los 2 objetos">Mezclar formas</button>
      </div>
    </Section>
  );
}

// ---------- Mesas de trabajo ----------

export function VectorArtboards() {
  const doc = useApp((s) => s.doc); const commit = useApp((s) => s.commit);
  const abId = useVector((s) => s.artboardId); const setArtboard = useVector((s) => s.setArtboard);
  if (!doc) return null;
  const ab = doc.artboards.find((a) => a.id === abId);
  const edit = (patch: { name?: string; width?: number; height?: number; x?: number; y?: number }) => {
    if (!ab) return;
    commit("Editar mesa", (d) => {
      let n = updateArtboard(d, ab.id, patch);
      if (d.artboards[0].id === ab.id && (patch.width || patch.height)) n = { ...n, width: patch.width ?? d.width, height: patch.height ?? d.height };
      return n;
    });
  };
  const add = () => {
    const right = Math.max(...doc.artboards.map((a) => a.x + a.width));
    const last = doc.artboards[doc.artboards.length - 1];
    let id = "";
    commit("Nueva mesa", (d) => { const r = addArtboard(d, { x: right + 80, y: last.y, width: last.width, height: last.height }); id = r.artboard.id; return r.doc; });
    setArtboard(id);
    useApp.getState().setView({ fitted: true });
  };
  return (
    <Section title="Mesas de trabajo" actions={<button className="icon-btn sm" onClick={add} title="Nueva mesa" data-act="add-artboard"><Icon name="plus" size={16} /></button>}>
      <ul className="layers abs">
        {doc.artboards.map((a) => (
          <li key={a.id} className={a.id === abId ? "on" : ""} onClick={() => setArtboard(a.id)}>
            <span className="kind">▭</span><span className="lname">{a.name}</span><small className="muted">{a.width}×{a.height}</small>
          </li>
        ))}
      </ul>
      {ab && (
        <>
          <input className="layer-name" key={ab.id + ab.name} defaultValue={ab.name} aria-label="Nombre de la mesa" onBlur={(e) => e.target.value !== ab.name && edit({ name: e.target.value || ab.name })} />
          <div className="grid2">
            <NumField label="Ancho" value={ab.width} onCommit={(n) => edit({ width: Math.max(1, Math.round(n)) })} />
            <NumField label="Alto" value={ab.height} onCommit={(n) => edit({ height: Math.max(1, Math.round(n)) })} />
          </div>
          <div className="btn-row">
            <button className="btn sm" onClick={() => exportSvgFile(ab.id)}><Icon name="download" size={14} /> SVG de esta mesa</button>
            <button className="btn sm" onClick={() => exportPdfFile(ab.id)}><Icon name="download" size={14} /> PDF de esta mesa</button>
            <button className="btn sm" disabled={doc.artboards.length <= 1} onClick={() => { commit("Eliminar mesa", (d) => removeArtboard(d, ab.id)); setArtboard(null); }}><Icon name="trash" size={14} /> Eliminar</button>
          </div>
        </>
      )}
    </Section>
  );
}
