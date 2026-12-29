/**
 * Ajustes finos de carácter y párrafo (ADR 0085). Todo es opcional: sin estos campos el texto se dibuja como antes.
 * Los de carácter valen para la capa entera o para un tramo; los de párrafo, para todo el texto.
 */

export type TextCaps = "none" | "upper" | "small";
export type TextScript = "none" | "super" | "sub";
export type TextAntialias = "smooth" | "sharp" | "strong" | "none";
export type TextJustify = "none" | "lines" | "all";

export interface CharTypography {
  /** Grosor 100–900; 0 o ausente = según la negrita. */
  weight?: number;
  strike?: boolean;
  caps?: TextCaps;
  script?: TextScript;
  /** Escala horizontal y vertical de las letras, en %. */
  scaleX?: number;
  scaleY?: number;
  /** Desplazamiento de la línea base en px; positivo sube. */
  baseline?: number;
  /** Ajuste entre una letra y la siguiente, en px. */
  kern?: number;
  /** false = sin el kerning de la tipografía. */
  kerning?: boolean;
  /** Funciones OpenType cambiadas respecto a la tipografía: «dlig frac -liga». */
  features?: string;
  /** Idioma del texto (mayúsculas y guiones): es, en, pt, fr, de, it. */
  lang?: string;
}

export interface ParagraphTypography {
  /** «lines» justifica todas menos la última línea (que sigue la alineación); «all», también la última. */
  justify?: TextJustify;
  indentLeft?: number;
  indentRight?: number;
  indentFirst?: number;
  spaceBefore?: number;
  spaceAfter?: number;
  /** Separar palabras con guion al ajustar al cuadro. */
  hyphenate?: boolean;
}

export interface Typography extends CharTypography, ParagraphTypography {
  antialias?: TextAntialias;
}

export const CHAR_DEFAULTS: Required<CharTypography> = { weight: 0, strike: false, caps: "none", script: "none", scaleX: 100, scaleY: 100, baseline: 0, kern: 0, kerning: true, features: "", lang: "" };
export const PARAGRAPH_DEFAULTS: Required<ParagraphTypography> = { justify: "none", indentLeft: 0, indentRight: 0, indentFirst: 0, spaceBefore: 0, spaceAfter: 0, hyphenate: false };
export const CHAR_KEYS = Object.keys(CHAR_DEFAULTS) as (keyof CharTypography)[];
export const PARAGRAPH_KEYS = Object.keys(PARAGRAPH_DEFAULTS) as (keyof ParagraphTypography)[];
/** Lo que puede variar de un párrafo a otro: la alineación y los ajustes de párrafo. */
export interface ParagraphFormat extends ParagraphTypography { align?: "left" | "center" | "right" }
export const PARAGRAPH_FORMAT_KEYS = ["align", ...PARAGRAPH_KEYS] as (keyof ParagraphFormat)[];

export const TYPOGRAPHY_KEYS = [...CHAR_KEYS, ...PARAGRAPH_KEYS, "antialias"] as (keyof Typography)[];

export const TEXT_LANGUAGES = [["es", "Español"], ["en", "Inglés"], ["pt", "Portugués"], ["fr", "Francés"], ["de", "Alemán"], ["it", "Italiano"]] as const;

/** Funciones OpenType que se pueden activar; `on` = activada de fábrica en las tipografías. */
export const OPENTYPE_FEATURES: { tag: string; label: string; sample: string; on: boolean }[] = [
  { tag: "liga", label: "Ligaduras estándar", sample: "fi", on: true },
  { tag: "calt", label: "Alternativas contextuales", sample: "->", on: true },
  { tag: "dlig", label: "Ligaduras opcionales", sample: "st", on: false },
  { tag: "swsh", label: "Florituras", sample: "A", on: false },
  { tag: "salt", label: "Alternativas de estilo", sample: "aa", on: false },
  { tag: "titl", label: "Titulares", sample: "T", on: false },
  { tag: "ordn", label: "Ordinales", sample: "1º", on: false },
  { tag: "frac", label: "Fracciones", sample: "½", on: false },
];

export const featureOn = (features: string | undefined, tag: string): boolean => {
  const list = (features ?? "").split(" ");
  if (list.includes(tag)) return true;
  if (list.includes(`-${tag}`)) return false;
  return !!OPENTYPE_FEATURES.find((f) => f.tag === tag)?.on;
};

export function toggleFeature(features: string | undefined, tag: string, on: boolean): string {
  const list = (features ?? "").split(" ").filter((t) => t && t !== tag && t !== `-${tag}`);
  const byDefault = !!OPENTYPE_FEATURES.find((f) => f.tag === tag)?.on;
  if (on !== byDefault) list.push(on ? tag : `-${tag}`);
  return list.sort().join(" ");
}

/** Valor de `font-feature-settings` para CSS; vacío si no se cambió nada. */
export const featureSettings = (features: string | undefined): string =>
  (features ?? "").split(" ").filter(Boolean).map((t) => (t.startsWith("-") ? `"${t.slice(1)}" 0` : `"${t}" 1`)).join(", ");

/** ¿Cambia algo respecto a un texto sin ajustes? (el suavizado no altera la composición y no cuenta). */
export function hasTypography(t: Typography): boolean {
  return CHAR_KEYS.some((k) => t[k] !== undefined && t[k] !== CHAR_DEFAULTS[k]) || PARAGRAPH_KEYS.some((k) => t[k] !== undefined && t[k] !== PARAGRAPH_DEFAULTS[k]);
}

const NUMBERS: Partial<Record<keyof Typography, [number, number]>> = {
  weight: [0, 1000], scaleX: [1, 1000], scaleY: [1, 1000], baseline: [-20000, 20000], kern: [-1000, 1000],
  indentLeft: [-100000, 100000], indentRight: [-100000, 100000], indentFirst: [-100000, 100000], spaceBefore: [0, 100000], spaceAfter: [0, 100000],
};
const CHOICES: Partial<Record<keyof Typography | "align", readonly string[]>> = {
  align: ["left", "center", "right"],
  caps: ["none", "upper", "small"], script: ["none", "super", "sub"], justify: ["none", "lines", "all"], antialias: ["smooth", "sharp", "strong", "none"],
  lang: ["", ...TEXT_LANGUAGES.map(([id]) => id)],
};

/** Lee de un archivo solo los campos válidos de `keys`, acotados. */
export function sanitizeTypography(raw: unknown, keys: readonly (keyof Typography | "align")[] = TYPOGRAPHY_KEYS): Typography & ParagraphFormat {
  const out: Record<string, unknown> = {};
  if (!raw || typeof raw !== "object") return out;
  const o = raw as Record<string, unknown>;
  for (const k of keys) {
    const v = o[k], range = NUMBERS[k as keyof Typography], list = CHOICES[k];
    if (range) { if (typeof v === "number" && Number.isFinite(v)) out[k] = Math.min(range[1], Math.max(range[0], v)); }
    else if (list) { if (typeof v === "string" && list.includes(v)) out[k] = v; }
    else if (k === "features") { if (typeof v === "string") out[k] = v.split(" ").filter((t) => /^-?[a-z0-9]{4}$/.test(t)).slice(0, 32).join(" "); }
    else if (typeof v === "boolean") out[k] = v;
  }
  return out as Typography & ParagraphFormat;
}

/** Quita de un objeto los campos de tipografía y devuelve los válidos aparte. */
export function cleanTypography<T extends object>(value: T): T {
  const next = { ...value } as Record<string, unknown>;
  for (const k of TYPOGRAPHY_KEYS) delete next[k];
  return { ...next, ...sanitizeTypography(value) } as T;
}
