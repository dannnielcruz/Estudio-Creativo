import type { Adjustments, ReplaceColor, SelectiveColor, SelectiveRange } from "./types";

export const SELECTIVE_RANGES: { id: SelectiveRange; label: string }[] = [
  { id: "reds", label: "Rojos" }, { id: "yellows", label: "Amarillos" }, { id: "greens", label: "Verdes" },
  { id: "cyans", label: "Cianes" }, { id: "blues", label: "Azules" }, { id: "magentas", label: "Magentas" },
  { id: "whites", label: "Blancos" }, { id: "neutrals", label: "Neutros" }, { id: "blacks", label: "Negros" },
];

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const num = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? clamp(Math.round(v), min, max) : 0);
const HEX = /^#[0-9a-f]{6}$/i;

/** Solo las gamas que cambian algo; `undefined` si ninguna. */
export function cleanSelective(raw: SelectiveColor | null | undefined): SelectiveColor | undefined {
  if (!raw || typeof raw !== "object" || !raw.ranges) return undefined;
  const ranges: SelectiveColor["ranges"] = {};
  for (const { id } of SELECTIVE_RANGES) {
    const v = raw.ranges[id];
    if (!Array.isArray(v)) continue;
    const c: [number, number, number, number] = [num(v[0], -100, 100), num(v[1], -100, 100), num(v[2], -100, 100), num(v[3], -100, 100)];
    if (c.some(Boolean)) ranges[id] = c;
  }
  if (!Object.keys(ranges).length) return raw.absolute ? { absolute: true, ranges } : undefined;
  return raw.absolute ? { absolute: true, ranges } : { ranges };
}

export function cleanReplace(raw: ReplaceColor | null | undefined): ReplaceColor | undefined {
  if (!raw || typeof raw !== "object" || !HEX.test(raw.from)) return undefined;
  return { from: raw.from.toLowerCase(), fuzziness: clamp(num(raw.fuzziness, 0, 200) || 40, 1, 200), h: num(raw.h, -180, 180), s: num(raw.s, -100, 100), l: num(raw.l, -100, 100) };
}

export const hasSelective = (a: Adjustments) => !!a.selective && Object.keys(a.selective.ranges).length > 0;
export const hasReplace = (a: Adjustments) => !!a.replaceColor && !!(a.replaceColor.h || a.replaceColor.s || a.replaceColor.l);

/** Cuánto pertenece un color (0..1 por canal) a cada gama. */
export function rangeWeight(range: SelectiveRange, r: number, g: number, b: number): number {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), mid = r + g + b - max - min;
  switch (range) {
    case "reds": return r === max ? max - mid : 0;
    case "greens": return g === max ? max - mid : 0;
    case "blues": return b === max ? max - mid : 0;
    case "yellows": return b === min ? mid - min : 0;
    case "cyans": return r === min ? mid - min : 0;
    case "magentas": return g === min ? mid - min : 0;
    case "whites": return Math.max(0, min - 0.5) * 2;
    case "blacks": return Math.max(0, 0.5 - max) * 2;
    default: return Math.max(0, 1 - (Math.abs(max - 0.5) + Math.abs(min - 0.5)));
  }
}

export function applySelective(data: Uint8ClampedArray | Uint16Array, sel: SelectiveColor, max = 255, stride = 4): void {
  const list = SELECTIVE_RANGES.filter((x) => sel.ranges[x.id]).map((x) => [x.id, sel.ranges[x.id]!] as const);
  if (!list.length) return;
  for (let i = 0; i < data.length; i += stride) {
    if (stride === 4 && data[i + 3] === 0) continue;
    const src = [data[i] / max, data[i + 1] / max, data[i + 2] / max], out = [0, 0, 0];
    for (const [id, ink] of list) {
      const w = rangeWeight(id, src[0], src[1], src[2]);
      if (w <= 0) continue;
      const k = ink[3] / 100;
      for (let c = 0; c < 3; c++) {
        const adjust = ink[c] / 100, v = src[c];
        // La tinta (cian/magenta/amarillo) y el negro restan luz a su canal.
        const d = clamp((-1 - adjust) * k - adjust, -v, 1 - v) * (sel.absolute ? 1 : 1 - v);
        out[c] += d * w;
      }
    }
    for (let c = 0; c < 3; c++) data[i + c] = Math.round(clamp(src[c] + out[c], 0, 1) * max);
  }
}

function toHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function fromHsl(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s, p = (((h % 360) + 360) % 360) / 60, x = c * (1 - Math.abs((p % 2) - 1)), m = l - c / 2;
  const [r, g, b] = p < 1 ? [c, x, 0] : p < 2 ? [x, c, 0] : p < 3 ? [0, c, x] : p < 4 ? [0, x, c] : p < 5 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m];
}

export function applyReplaceColor(data: Uint8ClampedArray | Uint16Array, rep: ReplaceColor, max = 255, stride = 4): void {
  const from = [1, 3, 5].map((i) => parseInt(rep.from.slice(i, i + 2), 16));
  // Dentro de la mitad interior de la tolerancia cambia del todo; después se difumina.
  const outer = rep.fuzziness * 1.5, inner = outer / 2;
  const k = 255 / max;
  for (let i = 0; i < data.length; i += stride) {
    if (stride === 4 && data[i + 3] === 0) continue;
    const dist = Math.hypot(data[i] * k - from[0], data[i + 1] * k - from[1], data[i + 2] * k - from[2]);
    const w = clamp((outer - dist) / (outer - inner), 0, 1);
    if (!w) continue;
    const [h, s, l] = toHsl(data[i] / max, data[i + 1] / max, data[i + 2] / max);
    const nl = rep.l >= 0 ? l + (1 - l) * (rep.l / 100) : l * (1 + rep.l / 100);
    const to = fromHsl(h + rep.h, clamp(s * (1 + rep.s / 100), 0, 1), clamp(nl, 0, 1));
    for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] + (to[c] * max - data[i + c]) * w);
  }
}
