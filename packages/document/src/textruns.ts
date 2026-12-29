/**
 * Varios estilos en una misma capa de texto. La capa guarda su estilo base y `runs`: tramos (índices sobre `text`)
 * que cambian solo algunas propiedades. Sin `runs`, el texto se dibuja como siempre.
 */
import type { TextRun, TextRunStyle } from "./types";

/**
 * Lo mínimo que hace falta para repartir estilos sobre un texto. Lo cumplen las capas de texto y, con un adaptador,
 * los textos de UI/Web y los títulos de Video.
 */
export interface StyledText {
  text: string;
  color: string;
  bold: boolean;
  italic: boolean;
  underline?: boolean;
  fontFamily: string;
  fontSize: number;
  letterSpacing?: number;
  lineHeight?: number;
  boxWidth?: number;
  pathId?: string;
  runs?: TextRun[];
}

export const MAX_RUNS = 2000;
export const RUN_KEYS = ["color", "bold", "italic", "underline", "fontFamily", "fontSize", "letterSpacing"] as const;
export type FullStyle = Required<TextRunStyle>;

export const baseStyle = (l: StyledText): FullStyle => ({ color: l.color, bold: l.bold, italic: l.italic, underline: !!l.underline, fontFamily: l.fontFamily, fontSize: l.fontSize, letterSpacing: l.letterSpacing ?? 0 });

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
  for (let i = Math.max(0, start); i < Math.min(chars.length, end); i++) chars[i] = { ...chars[i], ...patch };
  return compact(chars, baseStyle(l));
}

/** Estilo de la selección; una propiedad queda sin definir si no es igual en todas sus letras. */
export function rangeStyle(l: StyledText, start: number, end: number): TextRunStyle {
  const base = baseStyle(l);
  const chars = perChar(l).slice(start, end).map((c) => ({ ...base, ...c }));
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
  const cleared = RUN_KEYS.filter((key) => key !== "fontSize" && !(scaled && key === "letterSpacing") && key in patch && patch[key] !== l[key]);
  const next = (runs ?? []).map((r) => {
    const out = { ...r };
    for (const key of cleared) delete out[key];
    if (scaled && out.fontSize !== undefined) out.fontSize = Math.round(out.fontSize * k * 100) / 100;
    if (scaled && out.letterSpacing !== undefined) out.letterSpacing = Math.round(out.letterSpacing * k * 100) / 100;
    return out;
  }).filter((r) => RUN_KEYS.some((key) => r[key] !== undefined));
  return next.length ? next : undefined;
}

export interface RunSegment { start: number; text: string; style: FullStyle; x: number; width: number }
export interface Row { segments: RunSegment[]; width: number; /** Letra más grande de la línea. */ size: number; top: number; height: number }

/** Mide un trozo de un solo estilo, con su espaciado incluido. */
export type MeasureRun = (text: string, style: FullStyle) => number;

/** Líneas y tramos de un texto con varios estilos, con el mismo ajuste al cuadro que el texto de un estilo. */
export function layoutRuns(l: StyledText, measure: MeasureRun): Row[] {
  const base = baseStyle(l);
  const styles = perChar(l).map((c) => ({ ...base, ...c }));
  const pieces = (a: number, b: number): RunSegment[] => {
    const out: RunSegment[] = [];
    let x = 0;
    for (let i = a; i < b;) {
      let j = i + 1;
      while (j < b && same(styles[j], styles[i])) j++;
      const text = l.text.slice(i, j), width = measure(text, styles[i]);
      out.push({ start: i, text, style: styles[i], x, width });
      x += width; i = j;
    }
    return out;
  };
  const widthOf = (a: number, b: number) => pieces(a, b).reduce((n, s) => n + s.width, 0);
  const trim = (a: number, b: number) => { while (b > a && /\s/.test(l.text[b - 1])) b--; return b; };
  const ranges: [number, number][] = [];
  const max = l.boxWidth && l.boxWidth > 0 && !l.pathId ? l.boxWidth : 0;
  let at = 0;
  for (const raw of l.text.split("\n")) {
    const from = at, to = at + raw.length;
    at = to + 1;
    if (!max || raw === "" || widthOf(from, to) <= max) { ranges.push([from, to]); continue; }
    let start = from, end = from;
    for (const word of raw.split(/(?<=\s)/)) {
      if (widthOf(start, trim(start, end + word.length)) <= max) { end += word.length; continue; }
      if (end > start) ranges.push([start, trim(start, end)]);
      start = end; end += word.length;
      // Palabra suelta más ancha que el cuadro: partir por letras.
      while (widthOf(start, trim(start, end)) > max && end - start > 1) {
        let cut = end - 1;
        while (cut > start + 1 && widthOf(start, cut) > max) cut--;
        ranges.push([start, cut]); start = cut;
      }
    }
    ranges.push([start, trim(start, end)]);
  }
  let top = 0;
  return ranges.map(([a, b]) => {
    const segments = pieces(a, b);
    const size = segments.length ? Math.max(...segments.map((s) => s.style.fontSize)) : (styles[a]?.fontSize ?? l.fontSize);
    const height = size * (l.lineHeight ?? 1.2);
    const row = { segments, width: segments.reduce((n, s) => n + s.width, 0), size, top, height };
    top += height;
    return row;
  });
}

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
    out.push(run);
  }
  return out.length ? out : undefined;
}
