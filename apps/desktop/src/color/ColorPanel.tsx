import { useEffect, useMemo, useRef, useState } from "react";
import { HARMONY_LABELS, PURE_BLACK, RICH_BLACK, brandOf, brandPalette, rgbToCmyk, spotName, type Harmony, type Ink } from "@estudio/document";
import { addInk } from "../colorMode";
import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { Dropper } from "./Dropper";
import { writingText } from "../textFocus";
import { hslToRgb, hsvToHex, hsvToRgb, parseHex, rgbToHex, rgbToHsl, rgbToHsv, withAlpha, type Hsv, type Rgb } from "./math";
import { projectColors } from "./projectColors";
import { useColor } from "./store";

export interface ColorPanelProps {
  /** #rrggbb o #rrggbbaa. */
  value: string;
  /** Solo si el dato admite transparencia. */
  alpha?: boolean;
  /** Cada cambio en vivo, mientras se arrastra o se escribe. */
  onChange(color: string): void;
  /** Fin de un gesto (soltar, Enter, elegir una muestra): aquí se cierra el paso de deshacer. */
  onCommit?(color: string): void;
  /** Versión corta: área, tono y recientes. */
  compact?: boolean;
  onPickingChange?(picking: boolean): void;
}

const hsvOf = (value: string, previous?: Hsv): { hsv: Hsv; a: number } => {
  const p = parseHex(value) ?? { rgb: [0, 0, 0] as Rgb, a: 1 };
  const hsv = rgbToHsv(p.rgb);
  // En grises y negro el tono no existe: se conserva el que se estaba usando.
  if (previous && (hsv.s === 0 || hsv.v === 0)) hsv.h = previous.h;
  if (previous && hsv.v === 0) hsv.s = previous.s;
  return { hsv, a: p.a };
};

/** Cuerpo del selector de color. Se puede incrustar en cualquier superficie; `ColorControl` lo abre como ventana. */
export function ColorPanel({ value, alpha = false, onChange, onCommit, compact, onPickingChange }: ColorPanelProps) {
  const [state, setState] = useState(() => hsvOf(value));
  const [before] = useState(value);
  const [picking, setPickingState] = useState(false);
  const setPicking = (p: boolean) => {
    setPickingState(p);
    onPickingChange?.(p);
  };
  const emitted = useRef(value);
  const dragging = useRef(false);
  const pending = useRef<string | null>(null);
  const frame = useRef(0);
  const dirty = useRef(false);
  const [revision, setRevision] = useState(0);
  const handlers = useRef({ onChange, onCommit });
  handlers.current = { onChange, onCommit };

  // Cambios que vienen de fuera (deshacer, cuentagotas del lienzo, intercambiar): se reflejan si no se está arrastrando.
  useEffect(() => {
    if (dragging.current || value.toLowerCase() === emitted.current.toLowerCase()) return;
    emitted.current = value;
    setState((s) => hsvOf(value, s.hsv));
  }, [value]);

  const flush = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (pending.current === null) return;
    const c = pending.current;
    pending.current = null;
    handlers.current.onChange(c);
  };
  const end = () => {
    dragging.current = false;
    flush();
    if (!dirty.current) return;
    dirty.current = false;
    useColor.getState().remember(emitted.current);
    handlers.current.onCommit?.(emitted.current);
    setRevision((r) => r + 1);
  };
  useEffect(() => () => end(), []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Aplica un color nuevo; como mucho una vez por fotograma. */
  const live = (hsv: Hsv, a = state.a) => {
    setState({ hsv, a });
    const c = withAlpha(hsvToHex(hsv), alpha ? a : 1);
    if (c === emitted.current) return;
    emitted.current = c;
    dirty.current = true;
    pending.current = c;
    frame.current ||= requestAnimationFrame(flush);
  };
  const liveRgb = (rgb: Rgb, a = state.a) => {
    const hsv = rgbToHsv(rgb);
    if (hsv.s === 0 || hsv.v === 0) hsv.h = state.hsv.h;
    live(hsv, a);
  };
  /** Elegir una muestra: un gesto completo. */
  const pick = (color: string) => {
    const p = parseHex(color);
    if (!p) return;
    liveRgb(p.rgb, alpha ? p.a : 1);
    end();
  };

  const drag = (apply: (x: number, y: number) => void) => {
    const at = (e: React.PointerEvent) => {
      const r = e.currentTarget.getBoundingClientRect();
      apply(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));
    };
    return {
      onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
        if (e.button !== 0) return;
        e.preventDefault();
        // Cierra lo que se esté escribiendo en otro campo, pero no el texto: sus letras elegidas reciben el color.
        if (!writingText()) (document.activeElement as HTMLElement | null)?.blur();
        e.currentTarget.setPointerCapture(e.pointerId);
        dragging.current = true;
        at(e);
      },
      onPointerMove: (e: React.PointerEvent) => dragging.current && e.currentTarget.hasPointerCapture(e.pointerId) && at(e),
      onPointerUp: end,
      onPointerCancel: end,
    };
  };
  const keys = (apply: (dx: number, dy: number) => void) => ({
    onKeyDown: (e: React.KeyboardEvent) => {
      const step = e.shiftKey ? 10 : 1;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (!d) return;
      e.preventDefault();
      apply(d[0], d[1]);
    },
    onKeyUp: end,
    onBlur: end,
  });

  const { hsv, a } = state;
  const rgb = hsvToRgb(hsv);
  const solid = rgbToHex(rgb);
  const current = withAlpha(solid, alpha ? a : 1);
  const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

  const doc = useApp((s) => s.doc);
  const cmyk = doc?.colorMode === "cmyk";
  const store = useColor();
  const harmony = (store.harmony in HARMONY_LABELS ? store.harmony : "analogous") as Harmony;
  // Se recalcula al abrir y al terminar cada gesto, no en cada fotograma del arrastre.
  const project = useMemo(() => {
    const d = useApp.getState().doc;
    return d ? projectColors(d) : [];
  }, [doc?.id, revision]); // eslint-disable-line react-hooks/exhaustive-deps
  const kit = doc?.brand ? brandOf(doc).colors : [];

  const format = store.format === "cmyk" && !cmyk ? "hex" : store.format;
  const [h, s, l] = rgbToHsl(rgb);
  const fields: { label: string; value: number; max: number; set(n: number): void }[] =
    format === "rgb"
      ? (["R", "G", "B"] as const).map((label, i) => ({ label, value: rgb[i], max: 255, set: (n) => liveRgb(rgb.map((c, j) => (j === i ? n : c)) as Rgb) }))
      : format === "hsl"
        ? [
            { label: "H", value: Math.round(h), max: 360, set: (n) => live({ ...rgbToHsv(hslToRgb(n, s, l)), h: n % 360 }) },
            { label: "S", value: Math.round(s), max: 100, set: (n) => liveRgb(hslToRgb(h, n, l)) },
            { label: "L", value: Math.round(l), max: 100, set: (n) => liveRgb(hslToRgb(h, s, n)) },
          ]
        : [];

  const swatches = (title: string, colors: { value: string; name?: string }[], id: string) =>
    colors.length > 0 && (
      <div className="color-group" data-testid={`color-${id}`}>
        <span className="color-title">{title}</span>
        <div className="color-swatches">
          {colors.map((c, i) => (
            <button key={c.value + i} type="button" className="color-dot" style={{ "--c": c.value } as React.CSSProperties} aria-label={`${c.name ?? title} ${c.value}`} title={c.name ? `${c.name} ${c.value}` : c.value} onClick={() => pick(c.value)} />
          ))}
        </div>
      </div>
    );

  return (
    <div className="color-panel" data-compact={compact || undefined}>
      <div
        className="color-area"
        data-testid="color-area"
        data-no-swipe
        role="slider"
        tabIndex={0}
        aria-label="Saturación y brillo"
        aria-valuetext={`Saturación ${Math.round(hsv.s * 100)} %, brillo ${Math.round(hsv.v * 100)} %`}
        aria-valuenow={Math.round(hsv.s * 100)}
        style={{ "--hue": `hsl(${hsv.h} 100% 50%)` } as React.CSSProperties}
        {...drag((x, y) => live({ h: hsv.h, s: x, v: 1 - y }))}
        {...keys((dx, dy) => live({ h: hsv.h, s: clamp01(hsv.s + dx / 100), v: clamp01(hsv.v - dy / 100) }))}
      >
        <i style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: solid }} />
      </div>
      <div
        className="color-track hue"
        data-testid="color-hue"
        data-no-swipe
        role="slider"
        tabIndex={0}
        aria-label="Tono"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        {...drag((x) => live({ ...hsv, h: Math.min(359.9, x * 360) }))}
        {...keys((dx, dy) => live({ ...hsv, h: (hsv.h + dx - dy + 360) % 360 }))}
      >
        <i style={{ left: `${(hsv.h / 360) * 100}%`, background: `hsl(${hsv.h} 100% 50%)` }} />
      </div>
      {alpha && (
        <div
          className="color-track alpha"
          data-testid="color-alpha"
          data-no-swipe
          role="slider"
          tabIndex={0}
          aria-label="Opacidad"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(a * 100)}
          style={{ "--c": solid } as React.CSSProperties}
          {...drag((x) => live(hsv, x))}
          {...keys((dx, dy) => live(hsv, clamp01(a + (dx - dy) / 100)))}
        >
          <i style={{ left: `${a * 100}%`, "--c": current } as React.CSSProperties} />
        </div>
      )}
      <div className="color-row">
        <div className="color-compare" role="group" aria-label="Color anterior y actual">
          <button type="button" style={{ "--c": before } as React.CSSProperties} aria-label={`Volver al color anterior ${before}`} title="Anterior: toca para recuperarlo" data-testid="color-before" onClick={() => pick(before)} />
          <span style={{ "--c": current } as React.CSSProperties} aria-label={`Color actual ${current}`} data-testid="color-current" />
        </div>
        <label className="color-hex">
          <span>HEX</span>
          <TextValue value={current.toUpperCase()} label="Valor HEX" testid="color-hex" onText={(t) => {
              const p = parseHex(t);
              if (p && t.replace("#", "").length >= 6) liveRgb(p.rgb, alpha ? p.a : 1);
            }} onDone={(t) => {
              const p = parseHex(t);
              if (p) liveRgb(p.rgb, alpha ? p.a : 1);
              end();
            }} />
        </label>
        <button type="button" className="icon-btn" aria-label="Cuentagotas" title="Cuentagotas: toma un color de la pantalla" data-testid="color-dropper-btn" aria-pressed={picking} onClick={() => setPicking(true)}>
          <Icon name="eyedropper" size={18} />
        </button>
      </div>
      {!compact && (
        <>
          <div className="seg sm color-formats" role="group" aria-label="Formato">
            {(["hex", "rgb", "hsl", ...(cmyk ? ["cmyk"] : [])] as const).map((f) => (
              <button type="button" key={f} className={format === f ? "on" : ""} aria-pressed={format === f} onClick={() => store.set({ format: f })}>{f.toUpperCase()}</button>
            ))}
          </div>
          {(fields.length > 0 || alpha) && (
            <div className="color-fields">
              {fields.map((f) => (
                <label key={f.label}>
                  <span>{f.label}</span>
                  <TextValue value={String(f.value)} label={f.label} numeric onText={(t) => t !== "" && Number.isFinite(+t) && f.set(Math.min(f.max, Math.max(0, +t)))} onDone={end} />
                </label>
              ))}
              {alpha && (
                <label>
                  <span>Opac. %</span>
                  <TextValue value={String(Math.round(a * 100))} label="Opacidad en porcentaje" numeric testid="color-alpha-value" onText={(t) => t !== "" && Number.isFinite(+t) && live(hsv, clamp01(+t / 100))} onDone={end} />
                </label>
              )}
            </div>
          )}
        </>
      )}
      {format === "cmyk" && !compact && <InkGroup key={solid} hex={solid} onPick={pick} />}
      {swatches("Recientes", store.recent.map((c) => ({ value: c })), "recent")}
      {!compact && (
        <>
          {swatches("Del proyecto", project.map((c) => ({ value: c })), "project")}
          {swatches("Kit de marca", kit, "brand")}
          <div className="color-group" data-testid="color-harmony">
            <label className="color-title">
              Armonía
              <select value={harmony} aria-label="Tipo de armonía" onChange={(e) => store.set({ harmony: e.target.value })}>
                {Object.entries(HARMONY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <div className="color-swatches">
              {brandPalette(solid, harmony).map((c, i) => (
                <button key={i} type="button" className="color-dot" style={{ "--c": c } as React.CSSProperties} aria-label={`Armonía ${c}`} title={c} onClick={() => pick(c)} />
              ))}
            </div>
          </div>
        </>
      )}
      {picking && (
        <Dropper
          onCancel={() => setPicking(false)}
          onPick={(c) => {
            setPicking(false);
            pick(c);
          }}
        />
      )}
    </div>
  );
}

/** Valores C/M/Y/K exactos, negros y tintas planas de un documento CMYK: llegan tal cual al PDF (ADR 0107). */
function InkGroup({ hex, onPick }: { hex: string; onPick(color: string): void }) {
  const inks = useApp((s) => s.doc?.print?.inks) ?? {};
  const own = inks[hex];
  const approx = rgbToCmyk(...(parseHex(hex)?.rgb ?? [0, 0, 0]));
  const base: Ink = own ?? { c: Math.round(approx.c * 100), m: Math.round(approx.m * 100), y: Math.round(approx.y * 100), k: Math.round(approx.k * 100) };
  const [draft, setDraft] = useState(base);
  const [name, setName] = useState(own?.spot ?? "");
  const applyInk = (ink: Ink) => onPick(addInk(ink));
  const done = () => { if (["c", "m", "y", "k"].some((k) => draft[k as "c"] !== base[k as "c"])) applyInk({ c: draft.c, m: draft.m, y: draft.y, k: draft.k }); };
  const spots = Object.entries(inks).filter(([, i]) => i.spot);
  return (
    <div className="color-group" data-testid="color-inks">
      {/* los cuatro valores se aplican juntos: al salir del grupo o con Enter */}
      <div className="color-fields" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) done(); }}>
        {(["c", "m", "y", "k"] as const).map((k) => (
          <label key={k}>
            <span>{k.toUpperCase()}</span>
            <input value={String(draft[k])} aria-label={k.toUpperCase()} inputMode="numeric" autoComplete="off" onFocus={(e) => e.target.select()}
              onChange={(e) => { const v = +e.target.value; if (Number.isFinite(v)) setDraft((d) => ({ ...d, [k]: Math.min(100, Math.max(0, v)) })); }}
              onKeyDown={(e) => { if (e.key === "Enter") done(); }} />
          </label>
        ))}
      </div>
      <span className="color-title">{own ? (own.spot ? `Tinta plana «${own.spot}»` : "Valores exactos: llegan así al PDF") : "Equivalente aproximado de este color"}</span>
      <div className="btn-row">
        <button type="button" className="btn sm" onClick={() => applyInk(PURE_BLACK)} title="C 0 M 0 Y 0 K 100: texto y líneas finas">Negro puro</button>
        <button type="button" className="btn sm" onClick={() => applyInk(RICH_BLACK)} title="C 60 M 40 Y 40 K 100: fondos negros grandes">Negro enriquecido</button>
      </div>
      <div className="btn-row">
        <input value={name} placeholder="Nombre de tinta plana" aria-label="Nombre de tinta plana" data-testid="spot-name" onChange={(e) => setName(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
        <button type="button" className="btn sm" data-testid="spot-add" disabled={!spotName(name)} onClick={() => applyInk({ c: draft.c, m: draft.m, y: draft.y, k: draft.k, spot: name })}>Usar como tinta plana</button>
      </div>
      {spots.length > 0 && (
        <div className="color-swatches">
          {spots.map(([h, i]) => <button key={h} type="button" className="color-dot" style={{ "--c": h } as React.CSSProperties} aria-label={`Tinta plana ${i.spot}`} title={i.spot} onClick={() => onPick(h)} />)}
        </div>
      )}
    </div>
  );
}

/** Campo que se puede borrar y reescribir sin que el color en vivo le pise el texto. */
function TextValue({ value, label, testid, numeric, onText, onDone }: { value: string; label: string; testid?: string; numeric?: boolean; onText(t: string): void; onDone(t: string): void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      value={text ?? value}
      aria-label={label}
      data-testid={testid}
      inputMode={numeric ? "numeric" : "text"}
      spellCheck={false}
      autoComplete="off"
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setText(e.target.value);
        onText(e.target.value);
      }}
      onBlur={(e) => {
        if (text !== null) onDone(e.target.value);
        setText(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}
