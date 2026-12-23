/** Controles compartidos por «Crear proyecto» y «Ajustes del proyecto». */
import { useEffect, useState, type ReactNode } from "react";
import { UNITS, pxToUnit, unitToPx, type DocUnit } from "@estudio/document";
import { ColorControl } from "../../color";

export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <div className={"np-field" + (wide ? " wide" : "")}><span className="np-label">{label}</span><div className="np-control">{children}</div></div>;
}

export function Block({ title, scope, children }: { title: string; scope?: string; children: ReactNode }) {
  return (
    <section className="np-block">
      <h3>{title}{scope && <span className="np-scope">{scope}</span>}</h3>
      <div className="np-fields">{children}</div>
    </section>
  );
}

export function Segmented<T extends string | number>({ label, value, options, onChange, testid }: { label: string; value: T; options: [T, string][]; onChange(v: T): void; testid?: string }) {
  return (
    <span className="seg sm np-seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => <button key={String(v)} type="button" role="radio" aria-checked={v === value} className={v === value ? "on" : ""} data-testid={testid && `${testid}-${v}`} onClick={() => onChange(v)}>{l}</button>)}
    </span>
  );
}

/** Número que se puede borrar y reescribir: solo avisa cuando hay un valor válido y se normaliza al salir. */
export function Num({ label, value, min, max, step = 1, onChange, testid, suffix }: { label: string; value: number; min: number; max: number; step?: number; onChange(v: number): void; testid?: string; suffix?: string }) {
  const [text, setText] = useState(String(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setText(String(value)); }, [value, focus]);
  return (
    <span className="np-num">
      <input type="number" aria-label={label} data-testid={testid} value={text} min={min} max={max} step={step}
        onFocus={() => setFocus(true)} onBlur={() => { setFocus(false); setText(String(value)); }}
        onChange={(e) => { setText(e.target.value); const v = Number(e.target.value); if (e.target.value !== "" && Number.isFinite(v) && v >= min) onChange(Math.min(max, v)); }} />
      {suffix && <small>{suffix}</small>}
    </span>
  );
}

/** Ancho y alto en la unidad elegida (por dentro siempre son píxeles), con orientación. */
export function SizeFields({ width, height, unit, dpi, units, onSize, onUnit }: {
  width: number; height: number; unit: DocUnit; dpi: number; units: boolean; onSize(w: number, h: number): void; onUnit(u: DocUnit): void;
}) {
  const max = pxToUnit(16384, unit, dpi), min = unit === "px" ? 1 : 0.01, step = unit === "px" || unit === "pt" || unit === "mm" ? 1 : 0.1;
  const side = (px: number) => pxToUnit(px, unit, dpi);
  const portrait = height > width, landscape = width > height;
  return (
    <>
      <Field label="Ancho"><Num label="Ancho" testid="np-w" value={side(width)} min={min} max={max} step={step} onChange={(v) => onSize(unitToPx(v, unit, dpi), height)} /></Field>
      <Field label="Alto"><Num label="Alto" testid="np-h" value={side(height)} min={min} max={max} step={step} onChange={(v) => onSize(width, unitToPx(v, unit, dpi))} /></Field>
      {units && (
        <Field label="Unidad">
          <select aria-label="Unidad" data-testid="np-unit" value={unit} onChange={(e) => onUnit(e.target.value as DocUnit)}>{UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}</select>
        </Field>
      )}
      <Field label="Orientación">
        <span className="np-dots" role="radiogroup" aria-label="Orientación">
          <button type="button" className={"np-dot" + (portrait ? " on" : "")} role="radio" aria-checked={portrait} aria-label="Vertical" title="Vertical" data-testid="np-portrait" onClick={() => { if (landscape) onSize(height, width); }}><i className="np-port" /></button>
          <button type="button" className={"np-dot" + (landscape ? " on" : "")} role="radio" aria-checked={landscape} aria-label="Horizontal" title="Horizontal" data-testid="np-landscape" onClick={() => { if (portrait) onSize(height, width); }}><i className="np-land" /></button>
        </span>
      </Field>
    </>
  );
}

/** `auto` añade una opción «sin elegir» (valor `undefined`): los colores que trae la plantilla o la marca. */
export function Background({ value, onChange, auto }: { value: string | null | undefined; onChange(v: string | null | undefined): void; auto?: string }) {
  const kind = value === undefined ? "auto" : value === null ? "transparent" : value === "#ffffff" ? "white" : value === "#000000" ? "black" : "color";
  const dot = (id: string, label: string, v: string | null | undefined, cls: string) => (
    <button type="button" className={"np-dot" + (kind === id ? " on" : "")} role="radio" aria-checked={kind === id} aria-label={label} title={label} data-testid={`np-bg-${id}`} onClick={() => onChange(v)}><i className={cls} /></button>
  );
  return (
    <Field label="Fondo" wide>
      <span className="np-dots" role="radiogroup" aria-label="Fondo">
        {auto && <button type="button" className={"np-auto" + (kind === "auto" ? " on" : "")} role="radio" aria-checked={kind === "auto"} data-testid="np-bg-auto" onClick={() => onChange(undefined)}>{auto}</button>}
        {dot("white", "Blanco", "#ffffff", "np-white")}
        {dot("black", "Negro", "#000000", "np-black")}
        {dot("transparent", "Transparente", null, "np-checker")}
      </span>
      <span className={"np-bg-color" + (kind === "color" ? " on" : "")} data-testid="np-bg-color"><ColorControl label="Color de fondo" value={value || "#ffffff"} onChange={onChange} /></span>
    </Field>
  );
}
