/** Cuentas de color del selector. Todo en sRGB; h 0..360 y el resto 0..1. */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}
export type Rgb = [number, number, number];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const hex2 = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, "0");

export const rgbToHex = ([r, g, b]: Rgb) => "#" + hex2(r) + hex2(g) + hex2(b);

/** Lee #rgb, #rrggbb o #rrggbbaa (con o sin #). Devuelve null si no es un color. */
export function parseHex(text: string): { rgb: Rgb; a: number } | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text.trim());
  if (!m) return null;
  const s = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  const at = (i: number) => parseInt(s.slice(i, i + 2), 16);
  return { rgb: [at(0), at(2), at(4)], a: s.length === 8 ? at(6) / 255 : 1 };
}

/** #rrggbb, o #rrggbbaa solo si hay transparencia. */
export const withAlpha = (hex: string, a: number) => (a >= 0.999 ? hex.slice(0, 7) : hex.slice(0, 7) + hex2(a * 255));

export function rgbToHsv([r, g, b]: Rgb): Hsv {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max / 255 };
}

export function hsvToRgb({ h, s, v }: Hsv): Rgb {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return [f(5), f(3), f(1)];
}

export const hsvToHex = (c: Hsv) => rgbToHex(hsvToRgb(c));

/** h 0..360, s y l 0..100. */
export function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const l = (max + min) / 2;
  const d = max - min;
  return [rgbToHsv([r, g, b]).h, d ? (d / (1 - Math.abs(2 * l - 1))) * 100 : 0, l * 100];
}

export function hslToRgb(h: number, s: number, l: number): Rgb {
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  const hn = ((h % 360) + 360) % 360;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n: number) => {
    const k = (n + hn / 30) % 12;
    return Math.round(255 * (ln - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}
