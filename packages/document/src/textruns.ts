/**
 * Varios estilos en una misma capa de texto. La capa guarda su estilo base y `runs`: tramos (índices sobre `text`)
 * que cambian solo algunas propiedades. Sin `runs`, el texto se dibuja como siempre.
 */
import type { TextRun, TextRunStyle } from "./types";
import { CHAR_DEFAULTS, CHAR_KEYS, PARAGRAPH_DEFAULTS, PARAGRAPH_FORMAT_KEYS, hasTypography, sanitizeTypography, type ParagraphFormat, type ParagraphTypography } from "./typography";
import { hyphenPoints } from "./hyphenate";

/**
 * Lo mínimo que hace falta para repartir estilos sobre un texto. Lo cumplen las capas de texto y, con un adaptador,
 * los textos de UI/Web y los títulos de Video.
 */
export interface StyledText extends Omit<TextRunStyle, "color" | "bold" | "italic" | "underline" | "fontFamily" | "fontSize" | "letterSpacing" | keyof ParagraphFormat>, ParagraphTypography {
  text: string;
  color: string;
  bold: boolean;
  italic: boolean;
  underline?: boolean;
  fontFamily: string;
  fontSize: number;
  letterSpacing?: number;
  lineHeight?: number;
  align?: "left" | "center" | "right";
  boxWidth?: number;
  pathId?: string;
  runs?: TextRun[];
}

export const MAX_RUNS = 2000;
export const RUN_KEYS = ["color", "bold", "italic", "underline", "fontFamily", "fontSize", "letterSpacing", ...CHAR_KEYS, ...PARAGRAPH_FORMAT_KEYS] as const;
export type FullStyle = Required<TextRunStyle>;

export const baseStyle = (l: StyledText): FullStyle => {
  const out = { color: l.color, bold: l.bold, italic: l.italic, underline: !!l.underline, fontFamily: l.fontFamily, fontSize: l.fontSize, letterSpacing: l.letterSpacing ?? 0, ...CHAR_DEFAULTS, align: "left", ...PARAGRAPH_DEFAULTS } as Record<string, unknown>;
  for (const k of [...CHAR_KEYS, ...PARAGRAPH_FORMAT_KEYS]) if (l[k] !== undefined) out[k] = l[k];
  return out as unknown as FullStyle;
};

/** Estilo de una letra: la base más sus cambios. Poner o quitar negrita en un tramo anula el grosor heredado. */
const resolve = (base: FullStyle, own: TextRunStyle): FullStyle => ({ ...base, ...own, ...(own.bold !== undefined && own.bold !== base.bold && own.weight === undefined ? { weight: 0 } : {}) });

/** ¿Necesita composición por tramos (estilos distintos o ajustes de tipografía)? */
export const isRich = (l: StyledText): boolean => !!l.runs?.length || hasTypography(l);

/** Cambios de estilo de cada unidad de `text` (índices de JavaScript). */
function perChar(l: Pick<StyledText, "text" | "runs">): TextRunStyle[] {
  const out: TextRunStyle[] = Array.from({ length: l.text.length }, () => ({}));
  for (const { start, end, ...style } of l.runs ?? []) for (let i = Math.max(0, start); i < Math.min(out.length, end); i++) out[i] = { ...out[i], ...style };
  return out;
}

const same = (a: TextRunStyle, b: TextRunStyle) => RUN_KEYS.every((k) => a[k] === b[k]);

/** Tramos mínimos a partir de los cambios por unidad; lo que coincide con la base no se guarda. */
function compact(chars: TextRunStyle[], base: FullStyle): TextRun[] | undefined {
  const runs: TextRun[] = [];
  chars.forEach((style, i) => {
    const own = Object.fromEntries(RUN_KEYS.filter((k) => style[k] !== undefined && style[k] !== base[k]).map((k) => [k, style[k]])) as TextRunStyle;
    if (!Object.keys(own).length) return;
    const last = runs[runs.length - 1];
    if (last && last.end === i) {
      const { start: _s, end: _e, ...prev } = last;
      if (same(prev, own)) { last.end = i + 1; return; }
    }
    runs.push({ start: i, end: i + 1, ...own });
  });
  return runs.length ? runs.slice(0, MAX_RUNS) : undefined;
}

/** Aplica `patch` solo entre `start` y `end`. */
export function styleRange(l: StyledText, start: number, end: number, patch: TextRunStyle): TextRun[] | undefined {
  const chars = perChar(l);
  for (let i = Math.max(0, start); i < Math.min(chars.length, end); i++) {
    const next = { ...chars[i] };
    if (patch.bold !== undefined && patch.weight === undefined) delete next.weight;
    chars[i] = { ...next, ...patch };
  }
  return compact(chars, baseStyle(l));
}

/** Estilo de la selección; una propiedad queda sin definir si no es igual en todas sus letras. */
export function rangeStyle(l: StyledText, start: number, end: number): TextRunStyle {
  const base = baseStyle(l);
  const chars = perChar(l).slice(start, end).map((c) => resolve(base, c));
  if (!chars.length) return base;
  return Object.fromEntries(RUN_KEYS.filter((k) => chars.every((c) => c[k] === chars[0][k])).map((k) => [k, chars[0][k]])) as TextRunStyle;
}

/** Al escribir o borrar, los tramos siguen a sus letras; lo nuevo toma el estilo de la letra anterior. */
export function shiftRuns(l: StyledText, text: string): TextRun[] | undefined {
  if (!l.runs) return undefined;
  const old = l.text;
  let a = 0;
  while (a < old.length && a < text.length && old[a] === text[a]) a++;
  let b = 0;
  while (b < old.length - a && b < text.length - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
  const chars = perChar(l);
  const inherit = chars[a > 0 ? a - 1 : a] ?? {};
  const added = Array.from({ length: text.length - a - b }, () => inherit);
  return compact([...chars.slice(0, a), ...added, ...chars.slice(old.length - b)], baseStyle(l));
}

/** Tramos del trozo `from`–`to` del texto, con índices relativos al trozo (para partir un texto en dos). */
export function sliceRuns(runs: TextRun[] | undefined, from: number, to: number): TextRun[] | undefined {
  const out = (runs ?? []).map((r) => ({ ...r, start: Math.max(r.start, from) - from, end: Math.min(r.end, to) - from })).filter((r) => r.end > r.start);
  return out.length ? out : undefined;
}

/** Une dos textos con tramos; `offset` es dónde empieza el segundo dentro del resultado. */
export function joinRuns(a: StyledText, b: StyledText, offset: number): TextRun[] | undefined {
  const base = baseStyle(a), other = baseStyle(b);
  // Lo que el segundo tenía como estilo de toda la línea y difiere del primero pasa a ser un tramo.
  const own = Object.fromEntries(RUN_KEYS.filter((k) => other[k] !== base[k]).map((k) => [k, other[k]])) as TextRunStyle;
  const head = Object.keys(own).length ? [{ start: offset, end: offset + b.text.length, ...own }] : [];
  const tail = (b.runs ?? []).map((r) => ({ ...r, start: r.start + offset, end: r.end + offset }));
  const chars = perChar({ text: " ".repeat(offset + b.text.length), runs: [...(a.runs ?? []), ...head, ...tail] });
  return compact(chars, base);
}

/** Copia con `patch` aplicado sin que los tramos se desalineen. */
export function patchStyled<T extends StyledText>(l: T, patch: Partial<T>): T {
  const next = { ...l, ...patch };
  if (l.runs && !("runs" in patch)) {
    const runs = runsAfterPatch(l, patch as Partial<StyledText>);
    if (runs) next.runs = runs; else delete next.runs;
  }
  return next;
}

/**
 * Cambios a toda la capa sobre un texto con tramos: la propiedad cambiada vuelve a ser igual en todo el texto, salvo
 * al escalar (tamaño), donde los tramos conservan su proporción.
 */
export function runsAfterPatch(l: StyledText, patch: Partial<StyledText>): TextRun[] | undefined {
  let runs = l.runs;
  if (!runs) return undefined;
  if (patch.text !== undefined && patch.text !== l.text) runs = shiftRuns(l, patch.text);
  const k = patch.fontSize !== undefined ? patch.fontSize / l.fontSize : 1;
  const scaled = k !== 1;
  const paragraph = PARAGRAPH_FORMAT_KEYS as readonly string[];
  // Lo de párrafo aplicado a todo el texto manda sobre cada párrafo, aunque el valor de la capa ya fuera ese.
  const cleared: string[] = RUN_KEYS.filter((key) => key !== "fontSize" && !(scaled && key === "letterSpacing") && key in patch && (paragraph.includes(key) || patch[key] !== l[key]));
  // Cambiar la negrita de toda la capa también quita los grosores propios de los tramos.
  if (cleared.includes("bold")) cleared.push("weight");
  const next = (runs ?? []).map((r) => {
    const out = { ...r };
    for (const key of cleared) delete out[key as keyof TextRunStyle];
    if (scaled && out.fontSize !== undefined) out.fontSize = Math.round(out.fontSize * k * 100) / 100;
    if (scaled && out.letterSpacing !== undefined) out.letterSpacing = Math.round(out.letterSpacing * k * 100) / 100;
    return out;
  }).filter((r) => RUN_KEYS.some((key) => r[key] !== undefined));
  return next.length ? next : undefined;
}

export interface RunSegment {
  /** Posición en `text`. */
  start: number;
  /** Lo que se pinta (puede llevar mayúsculas o el guion de corte). */
  text: string;
  style: FullStyle;
  /** Desde el comienzo de la línea. */
  x: number;
  /** Ancho ya escalado. */
  width: number;
  /** Tamaño de letra con el que se pinta (menor en versalitas, superíndice y subíndice). */
  size: number;
  /** Cuánto baja la línea base (negativo = sube). */
  shift: number;
  sx: number;
  sy: number;
}
export interface Row {
  segments: RunSegment[];
  width: number;
  /** Dónde empieza la línea dentro del ancho del texto (sangrías y alineación). */
  x: number;
  /** Letra más grande de la línea. */
  size: number;
  top: number;
  height: number;
  align: "left" | "center" | "right";
  /** Sangría derecha de su párrafo. */
  right: number;
}
export interface TextBox { rows: Row[]; width: number; height: number }

/** Mide un trozo de un solo estilo, con su espaciado incluido y sin escalar. */
export type MeasureRun = (text: string, style: FullStyle) => number;

/** Proporciones de versalitas, superíndice y subíndice. */
export const SMALL_CAPS = 0.7, SCRIPT_SIZE = 0.583, SCRIPT_SHIFT = 0.333;

const isLower = (c: string) => c !== c.toUpperCase() && c === c.toLowerCase();

/** Líneas y tramos de un texto, con sangrías, justificación y corte de palabras. */
export function layoutText(l: StyledText, measure: MeasureRun): TextBox {
  const base = baseStyle(l);
  const styles = perChar(l).map((c) => resolve(base, c));
  const sizeOf = (s: FullStyle) => s.fontSize * (s.script === "none" ? 1 : SCRIPT_SIZE);
  const pieces = (a: number, b: number, hyphen = false): RunSegment[] => {
    const out: RunSegment[] = [];
    let x = 0;
    for (let i = a; i < b;) {
      const style = styles[i];
      const small = style.caps === "small" && isLower(l.text[i]);
      let j = i + 1;
      while (j < b && same(styles[j], style) && (style.caps !== "small" || isLower(l.text[j]) === small)) j++;
      let text = l.text.slice(i, j);
      if (style.caps === "upper" || small) text = text.toLocaleUpperCase(style.lang || "es");
      if (hyphen && j === b) text += "-";
      const size = sizeOf(style) * (small ? SMALL_CAPS : 1);
      const sx = style.scaleX / 100, sy = style.scaleY / 100;
      const width = measure(text, size === style.fontSize ? style : { ...style, fontSize: size }) * sx;
      const shift = (style.script === "super" ? -style.fontSize * SCRIPT_SHIFT : style.script === "sub" ? style.fontSize * SCRIPT_SHIFT : 0) - style.baseline;
      out.push({ start: i, text, style, x, width, size, shift, sx, sy });
      x += width; i = j;
    }
    return out;
  };
  const widthOf = (a: number, b: number, hyphen = false) => pieces(a, b, hyphen).reduce((n, s) => n + s.width, 0);
  const trim = (a: number, b: number) => { while (b > a && /\s/.test(l.text[b - 1])) b--; return b; };
  const box = l.boxWidth && l.boxWidth > 0 && !l.pathId ? l.boxWidth : 0;

  interface Line { from: number; to: number; hyphen: boolean; first: boolean; last: boolean; p: Required<ParagraphFormat> }
  const lines: Line[] = [];
  let at = 0;
  for (const raw of l.text.split("\n")) {
    const from = at, to = at + raw.length;
    at = to + 1;
    const mine: Line[] = [];
    const p = paragraphFormat(l, styles, from, to);
    const room = () => Math.max(1, box - p.indentLeft - p.indentRight - (mine.length ? 0 : p.indentFirst));
    const push = (a: number, b: number, hyphen = false) => mine.push({ from: a, to: b, hyphen, first: false, last: false, p });
    if (!box || raw === "" || widthOf(from, to) <= room()) push(from, to);
    else {
      let start = from, end = from;
      for (const word of raw.split(/(?<=\s)/)) {
        const wordStart = end, wordEnd = end + word.length;
        end = wordEnd;
        while (widthOf(start, trim(start, end)) > room()) {
          // Primero, cortar la palabra con guion si se pidió; si no cabe ningún trozo, pasa a la línea siguiente.
          const cut = p.hyphenate
            ? hyphenPoints(word.trimEnd(), styles[wordStart]?.lang || "es").map((p) => wordStart + p).reverse().find((p) => p > start && widthOf(start, p, true) <= room())
            : undefined;
          if (cut !== undefined) { push(start, cut, true); start = cut; continue; }
          if (wordStart > start) { push(start, trim(start, wordStart)); start = wordStart; continue; }
          // Palabra suelta más ancha que el cuadro: partir por letras.
          if (end - start <= 1) break;
          let k = end - 1;
          while (k > start + 1 && widthOf(start, k) > room()) k--;
          push(start, k); start = k;
        }
      }
      push(start, trim(start, end));
    }
    mine[0].first = true; mine[mine.length - 1].last = true;
    lines.push(...mine);
  }

  let top = 0;
  const rows = lines.map((line, n) => {
    let segments = pieces(line.from, line.to, line.hyphen);
    let width = segments.reduce((w, s) => w + s.width, 0);
    const { justify, indentRight: right, spaceBefore: before, spaceAfter: after } = line.p;
    const indent = line.p.indentLeft + (line.first ? line.p.indentFirst : 0);
    if (box && !l.pathId && justify !== "none" && (justify === "all" || !line.last)) {
      const room = box - indent - right;
      const gaps: number[] = [];
      for (let i = line.from; i < line.to - 1; i++) if (/\s/.test(l.text[i])) gaps.push(i + 1);
      if (gaps.length && room > width) {
        const extra = (room - width) / gaps.length;
        const cuts = [line.from, ...gaps, line.to];
        let x = 0;
        segments = cuts.slice(1).flatMap((b, k) => {
          const part = pieces(cuts[k], b, line.hyphen && b === line.to).map((s) => ({ ...s, x: s.x + x }));
          const last = part[part.length - 1];
          x = (last ? last.x + last.width : x) + extra;
          return part;
        });
        width = room;
      }
    }
    const size = segments.length ? Math.max(...segments.map((s) => s.style.fontSize)) : (styles[line.from]?.fontSize ?? l.fontSize);
    const height = Math.max(size, ...segments.map((s) => s.style.fontSize * s.sy)) * (l.lineHeight ?? 1.2);
    if (line.first && n) top += before;
    else if (line.first) top = before;
    const row = { segments, width, x: indent, size, top, height, align: line.p.align, right };
    top += height + (line.last ? after : 0);
    return row;
  });
  const total = box || Math.max(1, ...rows.map((r) => r.x + r.width + r.right));
  for (const r of rows) {
    const free = total - r.right - r.x - r.width;
    r.x += r.align === "center" ? free / 2 : r.align === "right" ? free : 0;
  }
  return { rows, width: total, height: Math.max(1, top) };
}

/**
 * El formato de un párrafo lo lleva su marca final (el salto de línea, o la última letra en el último párrafo):
 * así escribir al principio de un párrafo no hereda el del anterior.
 */
function paragraphFormat(l: StyledText, styles: FullStyle[], from: number, to: number): Required<ParagraphFormat> {
  const mark = to < l.text.length ? to : to > from ? to - 1 : from - 1;
  const s = styles[mark] ?? baseStyle(l);
  const out = Object.fromEntries(PARAGRAPH_FORMAT_KEYS.map((k) => [k, s[k]])) as Required<ParagraphFormat>;
  return l.pathId ? { ...out, ...PARAGRAPH_DEFAULTS } : out;
}

/** Párrafos del texto: desde `from` hasta `to` (sin el salto de línea). */
function paragraphsOf(text: string): { from: number; to: number }[] {
  let at = 0;
  return text.split("\n").map((raw) => { const from = at; at += raw.length + 1; return { from, to: from + raw.length }; });
}

/** Los que toca un cursor (`start === end`) o una selección. */
function touched(text: string, start: number, end: number) {
  const last = end > start ? end - 1 : start;
  return paragraphsOf(text).filter((p) => p.to >= start && p.from <= last);
}

/** ¿El cursor o la selección alcanzan todos los párrafos? Entonces el cambio es del texto entero. */
export const coversText = (l: Pick<StyledText, "text">, start: number, end: number): boolean => touched(l.text, start, end).length === paragraphsOf(l.text).length;

/** Formato de los párrafos tocados; lo que no coincide entre ellos queda sin definir. */
export function paragraphStyle(l: StyledText, start: number, end: number): ParagraphFormat {
  const base = baseStyle(l), styles = perChar(l).map((c) => resolve(base, c));
  const all = touched(l.text, start, end).map((p) => paragraphFormat(l, styles, p.from, p.to));
  if (!all.length) return {};
  return Object.fromEntries(PARAGRAPH_FORMAT_KEYS.filter((k) => all.every((f) => f[k] === all[0][k])).map((k) => [k, all[0][k]])) as ParagraphFormat;
}

/** Aplica alineación, sangrías, espacios, justificación o guiones solo a los párrafos tocados. */
export function styleParagraphs(l: StyledText, start: number, end: number, patch: ParagraphFormat): TextRun[] | undefined {
  const chars = perChar(l), base = baseStyle(l);
  // Un campo vaciado vuelve a su valor de fábrica, no al del texto.
  const full = Object.fromEntries(PARAGRAPH_FORMAT_KEYS.filter((k) => k in patch).map((k) => [k, patch[k] ?? (k === "align" ? "left" : PARAGRAPH_DEFAULTS[k])]));
  for (const p of touched(l.text, start, end))
    for (let i = p.from; i < Math.min(chars.length, p.to + 1); i++) chars[i] = { ...chars[i], ...full };
  return compact(chars, base);
}

export const layoutRuns = (l: StyledText, measure: MeasureRun): Row[] => layoutText(l, measure).rows;

/** Tramos leídos de un archivo: se quedan solo los válidos y sus propiedades del tipo correcto. */
export function sanitizeRuns(raw: unknown): TextRun[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
  const out: TextRun[] = [];
  for (const r of raw.slice(0, MAX_RUNS)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const start = num(o.start, 0, 1e7), end = num(o.end, 0, 1e7);
    if (start === undefined || end === undefined || end <= start) continue;
    const run: TextRun = { start: Math.floor(start), end: Math.floor(end) };
    if (typeof o.color === "string") run.color = o.color.slice(0, 200);
    if (typeof o.fontFamily === "string") run.fontFamily = o.fontFamily.slice(0, 500);
    for (const k of ["bold", "italic", "underline"] as const) if (typeof o[k] === "boolean") run[k] = o[k] as boolean;
    const size = num(o.fontSize, 1, 20000), sp = num(o.letterSpacing, -200, 1000);
    if (size !== undefined) run.fontSize = size;
    if (sp !== undefined) run.letterSpacing = sp;
    Object.assign(run, sanitizeTypography(o, [...CHAR_KEYS, ...PARAGRAPH_FORMAT_KEYS]));
    out.push(run);
  }
  return out.length ? out : undefined;
}
