import { OPENTYPE_FEATURES, TEXT_LANGUAGES, baseStyle, coversText, featureOn, paragraphStyle, rangeStyle, styleParagraphs, styleRange, toggleFeature, type ParagraphFormat, type StyledText, type TextAntialias, type TextRun, type TextRunStyle, type Typography } from "@estudio/document";
import { useState } from "react";
import { NumberInput } from "./NumberInput";
import { useApp } from "../store";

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

export type Caret = { start: number; end: number } | null;

/** Los párrafos a los que va un cambio: los del cursor o la selección, salvo que sean todos (o no haya cursor). */
const scoped = (value: StyledText, caret: Caret) => (caret && !coversText(value, caret.start, caret.end) ? caret : null);

/** Cambia alineación, sangrías, espacios, justificación o guiones donde corresponda. */
export function applyParagraph(value: StyledText, caret: Caret, patch: ParagraphFormat, onRuns: (runs: TextRun[] | undefined) => void, onWhole: (patch: TextPatch) => void) {
  const at = scoped(value, caret);
  if (at) onRuns(styleParagraphs(value, at.start, at.end, patch));
  else onWhole(patch);
}

/** Formato que muestran los controles de párrafo: el de los párrafos tocados o el del texto. */
export function paragraphValue(value: TypoValue, caret: Caret): ParagraphFormat {
  if (caret) return paragraphStyle(value, caret.start, caret.end);
  const { align = "left", justify = "none", indentLeft = 0, indentRight = 0, indentFirst = 0, spaceBefore = 0, spaceAfter = 0, hyphenate = false } = value;
  return { align, justify, indentLeft, indentRight, indentFirst, spaceBefore, spaceAfter, hyphenate };
}

/** Los botones de alineación sueltos no quitan el cursor: así el cambio sabe a qué párrafo va. */
export const keepCaret = { "data-text-style": true, onPointerDown: (e: React.PointerEvent) => e.preventDefault(), onMouseDown: (e: React.MouseEvent) => e.preventDefault() };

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
  /** Cursor o selección dentro del texto; null = la capa está seleccionada sin escribir en ella. */
  caret: Caret;
  /** Cambio de párrafo en algunos párrafos: recibe los tramos resultantes. */
  onRuns(runs: TextRun[] | undefined): void;
  /** Hay texto en cuadro: justificar y separar con guiones tienen sentido. */
  box: boolean;
  /** Controles que este modo no tiene en otra parte: interlineado, espaciado y subrayado. */
  basics?: boolean;
  /** Solo falta el subrayado. */
  underline?: boolean;
  /** El suavizado solo existe donde el texto se dibuja como imagen (Foto y Vector). */
  antialias?: boolean;
}

/** Guarda el aspecto de las letras con un nombre y lo aplica a la selección o a todo el texto. */
function CharStyles({ value, sel, style, onRuns }: { value: TypoValue; sel: { start: number; end: number }; style: TextRunStyle; onRuns(runs: TextRun[] | undefined): void }) {
  const list = useApp((st) => st.doc?.charStyles) ?? [];
  const commit = useApp((st) => st.commit);
  const [current, setCurrent] = useState("");
  const chosen = list.find((c) => c.id === current);
  // lo que no es igual en toda la selección no forma parte del estilo
  const snapshot = () => Object.fromEntries(Object.entries(style).filter(([k, v]) => v !== undefined && !["align", "justify", "indentLeft", "indentRight", "indentFirst", "spaceBefore", "spaceAfter", "hyphenate", "kern"].includes(k))) as TextRunStyle;
  const apply = (id: string) => {
    setCurrent(id);
    const c = list.find((x) => x.id === id); if (!c) return;
    const all = sel.end <= sel.start;
    onRuns(styleRange(value, all ? 0 : sel.start, all ? value.text.length : sel.end, c.style));
  };
  return (
    <div className="typo-styles">
      <label className="opt typo-wide">Estilo de carácter
        <select data-testid="charstyle-apply" value={chosen ? current : ""} onChange={(e) => apply(e.target.value)}>
          <option value="" disabled>{list.length ? "Aplicar…" : "Ninguno guardado"}</option>
          {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <div className="btn-row">
        <button type="button" className="btn sm" data-testid="charstyle-save" onClick={() => {
          const id = "cs-" + Date.now().toString(36);
          commit("Guardar estilo de carácter", (d) => ({ ...d, charStyles: [...(d.charStyles ?? []), { id, name: `${style.fontFamily?.split(",")[0].replace(/["']/g, "") ?? "Estilo"} ${style.fontSize ? Math.round(style.fontSize) : ""}`.trim(), style: snapshot() }] }));
          setCurrent(id);
        }}>Guardar como estilo</button>
        {chosen && <>
          <button type="button" className="btn sm" data-testid="charstyle-update" title="Cambia el estilo guardado por el aspecto actual" onClick={() => commit("Actualizar estilo de carácter", (d) => ({ ...d, charStyles: d.charStyles?.map((c) => (c.id === chosen.id ? { ...c, style: snapshot() } : c)) }))}>Actualizar</button>
          <button type="button" className="btn sm" data-testid="charstyle-remove" onClick={() => commit("Borrar estilo de carácter", (d) => ({ ...d, charStyles: d.charStyles?.filter((c) => c.id !== chosen.id) }))}>Borrar</button>
        </>}
      </div>
      {chosen && <label className="opt typo-wide">Nombre<input type="text" data-testid="charstyle-name" defaultValue={chosen.name} key={chosen.id} onKeyDown={(e) => e.stopPropagation()} onBlur={(e) => { const name = e.target.value.trim(); if (name && name !== chosen.name) commit("Renombrar estilo de carácter", (d) => ({ ...d, charStyles: d.charStyles?.map((c) => (c.id === chosen.id ? { ...c, name } : c)) })); }} /></label>}
    </div>
  );
}

export function TypographyPanel({ value, sel, caret, onRange, onRuns, onWhole, box, basics, underline, antialias }: Props) {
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
  const para = paragraphValue(value, caret);
  const paragraph = (patch: ParagraphFormat) => applyParagraph(value, caret, patch, onRuns, onWhole);
  return (
    <div className="typo" data-text-style onPointerDown={keep} onMouseDown={keep}>
      <Group id="caracter" title={selected ? "Carácter (selección)" : "Carácter"}>
        <CharStyles value={value} sel={sel} style={s} onRuns={onRuns} />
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
      <Group id="parrafo" title={scoped(value, caret) ? "Párrafo (selección)" : "Párrafo"}>
        <div className="typo-chips" role="group" aria-label="Alineación">
          {ALIGNMENTS.map((a, i) => <span key={a.label}>{chip(para.justify === a.justify && (a.justify === "all" || para.align === a.align), a.label, <AlignIcon align={a.align} justify={a.justify} />, () => paragraph({ align: a.align, justify: a.justify }), `typo-align-${i}`, a.justify !== "none" && !box)}</span>)}
        </div>
        {!box && <p className="hint small">Para justificar o separar con guiones, usa texto en cuadro.</p>}
        <div className="grid2">
          {num("Sangría izq.", "typo-indent-left", para.indentLeft, (n) => paragraph({ indentLeft: n }), -100000, 100000)}
          {num("Sangría der.", "typo-indent-right", para.indentRight, (n) => paragraph({ indentRight: n }), -100000, 100000)}
          {num("1.ª línea", "typo-indent-first", para.indentFirst, (n) => paragraph({ indentFirst: n }), -100000, 100000)}
        </div>
        <div className="grid2">
          {num("Antes", "typo-before", para.spaceBefore, (n) => paragraph({ spaceBefore: n }), 0, 100000)}
          {num("Después", "typo-after", para.spaceAfter, (n) => paragraph({ spaceAfter: n }), 0, 100000)}
        </div>
        <label className="opt chk"><input type="checkbox" data-testid="typo-hyphenate" disabled={!box} checked={!!para.hyphenate} onChange={(e) => paragraph({ hyphenate: e.target.checked })} /> Separar con guiones</label>
      </Group>
    </div>
  );
}
