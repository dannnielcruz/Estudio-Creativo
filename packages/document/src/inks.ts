/**
 * Tintas exactas de un documento CMYK (ADR 0107). Las capas siguen guardando colores #rrggbb; esta tabla dice que
 * un #rrggbb concreto es exactamente esa mezcla C/M/Y/K (o una tinta plana), y así llega sin convertir al PDF.
 */
import { cmykToRgb, type Cmyk } from "./cmyk";

/** Porcentajes 0..100. Con `spot` es una tinta plana y c/m/y/k son su equivalente en cuatricromía. */
export interface Ink { c: number; m: number; y: number; k: number; spot?: string }
export interface PrintData {
  inks: Record<string, Ink>;
  /** `false` = los negros de textos y formas se convierten como cualquier color (por defecto salen solo en K). */
  pureBlack?: false;
}

export const MAX_INKS = 200;
export const PURE_BLACK: Ink = { c: 0, m: 0, y: 0, k: 100 };
export const RICH_BLACK: Ink = { c: 60, m: 40, y: 40, k: 100 };

const pct = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(100, Math.max(0, v)) * 10) / 10 : 0);
/** Nombre de tinta plana: sin caracteres de control y corto (es un nombre dentro del PDF). */
export const spotName = (s: unknown): string => (typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60) : "");
export function cleanInk(raw: unknown): Ink | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>; const spot = spotName(o.spot);
  return { c: pct(o.c), m: pct(o.m), y: pct(o.y), k: pct(o.k), ...(spot ? { spot } : {}) };
}

export function normalizePrint(raw: unknown): PrintData | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as { inks?: unknown; pureBlack?: unknown };
  const inks: Record<string, Ink> = {};
  if (o.inks && typeof o.inks === "object") for (const [hex, v] of Object.entries(o.inks as object).slice(0, MAX_INKS)) {
    const ink = cleanInk(v);
    if (ink && /^#[0-9a-f]{6}$/.test(hex)) inks[hex] = ink;
  }
  if (!Object.keys(inks).length && o.pureBlack !== false) return undefined;
  return { inks, ...(o.pureBlack === false ? { pureBlack: false as const } : {}) };
}

const toHex = (rgb: number[]) => "#" + rgb.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");
export const inkCmyk = (i: Ink): Cmyk => ({ c: i.c / 100, m: i.m / 100, y: i.y / 100, k: i.k / 100 });
const same = (a: Ink, b: Ink) => a.c === b.c && a.m === b.m && a.y === b.y && a.k === b.k && (a.spot ?? "") === (b.spot ?? "");

type WithPrint = { print?: PrintData };

/**
 * Apunta una tinta y devuelve el color de pantalla que la representa. Si ese #rrggbb ya es de otra tinta, se
 * mueve un paso imperceptible para que cada tinta tenga el suyo.
 */
export function registerInk<T extends WithPrint>(doc: T, raw: Ink): { doc: T; hex: string } {
  const ink = cleanInk(raw)!;
  const inks = doc.print?.inks ?? {};
  const known = Object.keys(inks).find((h) => same(inks[h], ink));
  if (known) return { doc, hex: known };
  const rgb = cmykToRgb(inkCmyk(ink));
  let hex = toHex(rgb);
  for (let i = 1; inks[hex] && i < 100; i++) { const d = Math.ceil(i / 2) * (i % 2 ? 1 : -1); hex = toHex([rgb[0], rgb[1] + (Math.abs(d) > 8 ? d : 0), rgb[2] + d]); }
  if (Object.keys(inks).length >= MAX_INKS && !inks[hex]) return { doc, hex };
  return { doc: { ...doc, print: { ...doc.print, inks: { ...inks, [hex]: ink } } }, hex };
}

/** Negro neutro muy oscuro: el que usan texto y líneas (incluye el negro ya ajustado a CMYK). */
export function isBlackish(hex: string): boolean {
  const n = parseInt(hex.slice(1, 7), 16); const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return Math.max(r, g, b) <= 0x22 && Math.max(r, g, b) - Math.min(r, g, b) <= 6;
}

/** La tinta exacta de un color de texto, forma o fondo; `undefined` = hay que convertirlo. */
export function inkFor(print: PrintData | undefined, color: string): Ink | undefined {
  const hex = color.toLowerCase().slice(0, 7);
  if (!/^#[0-9a-f]{6}$/.test(hex)) return undefined;
  return print?.inks[hex] ?? (print?.pureBlack !== false && isBlackish(hex) ? PURE_BLACK : undefined);
}

/**
 * Pone la tinta exacta en los píxeles ya convertidos cuyo color es una tinta apuntada. `tolerance` absorbe el
 * redondeo del lienzo; con `black` los negros de texto y líneas rasterizados salen solo en K.
 */
export function applyInks(cmyk: Uint8Array, rgba: Uint8ClampedArray | Uint8Array, print: PrintData | undefined, opts: { black?: boolean; tolerance?: number } = {}): Uint8Array {
  const tol = opts.tolerance ?? 0; const black = opts.black && print?.pureBlack !== false;
  const list = Object.entries(print?.inks ?? {}).map(([hex, i]) => { const n = parseInt(hex.slice(1), 16); return { r: n >> 16, g: (n >> 8) & 255, b: n & 255, v: [i.c, i.m, i.y, i.k].map((x) => Math.round(x * 2.55)) }; });
  if (!list.length && !black) return cmyk;
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3]; if (!a) continue;
    const hit = list.find((e) => Math.abs(rgba[i] - e.r) <= tol && Math.abs(rgba[i + 1] - e.g) <= tol && Math.abs(rgba[i + 2] - e.b) <= tol);
    if (hit) cmyk.set(hit.v, i);
    else if (black && Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) <= 0x22 && Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) - Math.min(rgba[i], rgba[i + 1], rgba[i + 2]) <= 6) cmyk.set([0, 0, 0, 255], i);
  }
  return cmyk;
}
