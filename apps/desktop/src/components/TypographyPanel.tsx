import { OPENTYPE_FEATURES, TEXT_LANGUAGES, baseStyle, featureOn, rangeStyle, toggleFeature, type StyledText, type TextAntialias, type TextRunStyle, type Typography } from "@estudio/document";
import { useState } from "react";
import { NumberInput } from "./NumberInput";

/** Valores que el panel puede cambiar: los de carácter (en la selección o en todo) y los del texto entero. */
export type TypoValue = StyledText & Typography;
export type TextPatch = Partial<Typography> & { align?: "left" | "center" | "right"; lineHeight?: number; letterSpacing?: number; underline?: boolean; bold?: boolean };

const WEIGHTS = [[100, "Fina"], [200, "Extraligera"], [300, "Ligera"], [400, "Normal"], [500, "Media"], [600, "Seminegrita"], [700, "Negrita"], [800, "Extranegrita"], [900, "Negra"]] as const;
const SMOOTHING: [TextAntialias, string][] = [["smooth", "Suave"], ["sharp", "Nítido"], ["strong", "Intenso"], ["none", "Sin suavizado"]];

/** Cuatro líneas que dibujan cómo queda el párrafo: `full` = cuántas ocupan todo el ancho. */
function AlignIcon({ align, justify }: { align: "left" | "center" | "right"; justify: "none" | "lines" | "all" }) {
  const lines = [14, 10, 14, 8].map((w, i) => {
    const width = justify === "all" || (justify === "lines" && i < 3) ? 16 : w;
    return { width, x: align === "left" ? 2 : align === "right" ? 18 - width : 10 - width / 2, y: 3 + i * 4.2 };
  });
  return <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">{lines.map((l) => <rect key={l.y} x={l.x} y={l.y} width={l.width} height="1.6" rx="0.8" fill="currentColor" />)}</svg>;
}

const ALIGNMENTS: { align: "left" | "center" | "right"; justify: "none" | "lines" | "all"; label: string }[] = [
  { align: "left", justify: "none", label: "Alinear a la izquierda" },
  { align: "center", justify: "none", label: "Centrar" },
  { align: "right", justify: "none", label: "Alinear a la derecha" },
  { align: "left", justify: "lines", label: "Justificar, última línea a la izquierda" },
  { align: "center", justify: "lines", label: "Justificar, última línea centrada" },
  { align: "right", justify: "lines", label: "Justificar, última línea a la derecha" },
  { align: "left", justify: "all", label: "Justificar todas las líneas" },
];

const remember = (key: string, open: boolean) => { try { localStorage.setItem(key, open ? "1" : "0"); } catch { /* sin almacenamiento */ } };
function Group({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  const key = `estudio-tipografia-${id}`;
  const [open] = useState(() => { try { return localStorage.getItem(key) === "1"; } catch { return false; } });
  return (
    <details className="typo-group" open={open} onToggle={(e) => remember(key, e.currentTarget.open)} data-testid={`typo-${id}`}>
      <summary>{title}</summary>
      <div className="typo-body">{children}</div>
    </details>
  );
}

interface Props {
  value: TypoValue;
  /** Letras seleccionadas; vacía = el cambio va a todo el texto. */
  sel: { start: number; end: number };
  /** Cambio de carácter en las letras seleccionadas. */
  onRange(patch: TextRunStyle): void;
  /** Cambio a todo el texto. */
  onWhole(patch: TextPatch): void;
  /** Hay texto en cuadro: justificar y separar con guiones tienen sentido. */
  box: boolean;
  /** Controles que este modo no tiene en otra parte: interlineado, espaciado y subrayado. */
  basics?: boolean;
  /** Solo falta el subrayado. */
  underline?: boolean;
  /** El suavizado solo existe donde el texto se dibuja como imagen (Foto y Vector). */
  antialias?: boolean;
}

export function TypographyPanel({ value, sel, onRange, onWhole, box, basics, underline, antialias }: Props) {
  const selected = sel.end > sel.start;
  const s: TextRunStyle = selected ? rangeStyle(value, sel.start, sel.end) : baseStyle(value);
  const char = (patch: TextRunStyle) => (selected ? onRange(patch) : onWhole(patch));
  const keep = (e: React.PointerEvent | React.MouseEvent) => { if (!(e.target as HTMLElement).closest("input,select,summary")) e.preventDefault(); };
  const chip = (on: boolean, label: string, face: React.ReactNode, act: () => void, testid: string, disabled = false) => (
    <button type="button" className={"chip" + (on ? " on" : "")} aria-pressed={on} aria-label={label} title={label} disabled={disabled} data-testid={testid} onClick={act}>{face}</button>
  );
  const num = (label: string, testid: string, v: number | undefined, set: (n: number) => void, min: number, max: number, step = 1) => (
    <label className="opt">{label}<NumberInput min={min} max={max} step={step} value={v === undefined ? "" : v} data-testid={testid} onValue={set} /></label>
  );
  const align = value.align ?? "left", justify = value.justify ?? "none";
  return (
    <div className="typo" data-text-style onPointerDown={keep} onMouseDown={keep}>
      <Group id="caracter" title={selected ? "Carácter (selección)" : "Carácter"}>
        <label className="opt typo-wide">Grosor
          <select data-testid="typo-weight" value={s.weight === undefined ? "" : s.weight} onChange={(e) => { const weight = Number(e.target.value); char({ weight, ...(weight ? { bold: weight >= 600 } : {}) }); }}>
            {s.weight === undefined && <option value="">Varios</option>}
            <option value={0}>Según la negrita</option>
            {WEIGHTS.map(([w, l]) => <option key={w} value={w}>{l}</option>)}
          </select>
        </label>
        {basics && <div className="grid2">
          {num("Interlineado", "typo-lh", value.lineHeight ?? 1.2, (n) => onWhole({ lineHeight: n }), 0.5, 10, 0.1)}
          {num("Espaciado", "typo-ls", s.letterSpacing, (n) => char({ letterSpacing: n }), -200, 1000)}
        </div>}
        <div className="grid2">
          {num("Ancho %", "typo-sx", s.scaleX, (n) => char({ scaleX: n }), 1, 1000)}
          {num("Alto %", "typo-sy", s.scaleY, (n) => char({ scaleY: n }), 1, 1000)}
          {num("Línea base", "typo-baseline", s.baseline, (n) => char({ baseline: n }), -20000, 20000)}
          {num("Kerning", "typo-kern", s.kern, (n) => char({ kern: n }), -1000, 1000)}
        </div>
        <p className="hint small">Kerning: selecciona una letra para juntar o separar la siguiente.</p>
        <label className="opt chk"><input type="checkbox" data-testid="typo-kerning" checked={s.kerning !== false} onChange={(e) => char({ kerning: e.target.checked })} /> Kerning de la tipografía</label>
        <div className="typo-chips" role="group" aria-label="Formas">
          {chip(s.caps === "upper", "Mayúsculas", "AA", () => char({ caps: s.caps === "upper" ? "none" : "upper" }), "typo-upper")}
          {chip(s.caps === "small", "Versalitas", <span>A<small>A</small></span>, () => char({ caps: s.caps === "small" ? "none" : "small" }), "typo-small")}
          {chip(s.script === "super", "Superíndice", <span>x<sup>2</sup></span>, () => char({ script: s.script === "super" ? "none" : "super" }), "typo-super")}
          {chip(s.script === "sub", "Subíndice", <span>x<sub>2</sub></span>, () => char({ script: s.script === "sub" ? "none" : "sub" }), "typo-sub")}
          {(basics || underline) && chip(!!s.underline, "Subrayado", <u>S</u>, () => char({ underline: !s.underline }), "typo-underline")}
          {chip(!!s.strike, "Tachado", <s>T</s>, () => char({ strike: !s.strike }), "typo-strike")}
        </div>
        <span className="typo-label">OpenType</span>
        <div className="typo-chips" role="group" aria-label="Funciones OpenType">
          {OPENTYPE_FEATURES.map((f) => {
            const on = s.features !== undefined && featureOn(s.features, f.tag);
            return <span key={f.tag}>{chip(on, f.label, f.sample, () => char({ features: toggleFeature(s.features, f.tag, !on) }), `typo-ot-${f.tag}`)}</span>;
          })}
        </div>
        <p className="hint small">Solo cambian las letras si la tipografía trae esa función.</p>
        <label className="opt typo-wide">Idioma
          <select data-testid="typo-lang" value={s.lang || "es"} onChange={(e) => char({ lang: e.target.value })}>{TEXT_LANGUAGES.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
        </label>
        {antialias && <label className="opt typo-wide">Suavizado
          <select data-testid="typo-aa" value={value.antialias ?? "smooth"} onChange={(e) => onWhole({ antialias: e.target.value as TextAntialias })}>{SMOOTHING.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
        </label>}
      </Group>
      <Group id="parrafo" title="Párrafo">
        <div className="typo-chips" role="group" aria-label="Alineación">
          {ALIGNMENTS.map((a, i) => <span key={a.label}>{chip(align === a.align && justify === a.justify || (a.justify === "all" && justify === "all"), a.label, <AlignIcon align={a.align} justify={a.justify} />, () => onWhole({ align: a.align, justify: a.justify }), `typo-align-${i}`, a.justify !== "none" && !box)}</span>)}
        </div>
        {!box && <p className="hint small">Para justificar o separar con guiones, usa texto en cuadro.</p>}
        <div className="grid2">
          {num("Sangría izq.", "typo-indent-left", value.indentLeft ?? 0, (n) => onWhole({ indentLeft: n }), -100000, 100000)}
          {num("Sangría der.", "typo-indent-right", value.indentRight ?? 0, (n) => onWhole({ indentRight: n }), -100000, 100000)}
          {num("1.ª línea", "typo-indent-first", value.indentFirst ?? 0, (n) => onWhole({ indentFirst: n }), -100000, 100000)}
        </div>
        <div className="grid2">
          {num("Antes", "typo-before", value.spaceBefore ?? 0, (n) => onWhole({ spaceBefore: n }), 0, 100000)}
          {num("Después", "typo-after", value.spaceAfter ?? 0, (n) => onWhole({ spaceAfter: n }), 0, 100000)}
        </div>
        <label className="opt chk"><input type="checkbox" data-testid="typo-hyphenate" disabled={!box} checked={!!value.hyphenate} onChange={(e) => onWhole({ hyphenate: e.target.checked })} /> Separar con guiones</label>
      </Group>
    </div>
  );
}
