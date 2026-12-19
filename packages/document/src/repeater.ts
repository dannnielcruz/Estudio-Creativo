import type { Layer, Repeater } from "./types";
import { boxOfLayer } from "./vector";
import { multiply, type Matrix } from "./path";

export const defaultRepeater = (): Repeater => ({ copies: 6, dx: 40, dy: 0, rotate: 0, scale: 1, opacity: 1 });

export const repeatCount = (l: Pick<Layer, "repeater">): number => (l.repeater ? Math.max(1, Math.min(100, Math.round(l.repeater.copies))) : 1);

/** Transformación y opacidad de la copia `i` (0 = original), en coordenadas del documento; el giro y la escala se hacen sobre el centro de la capa. */
export function repeatCopy(l: Layer, i: number): { matrix: Matrix; opacity: number } {
  const r = l.repeater;
  if (!r || i <= 0) return { matrix: [1, 0, 0, 1, 0, 0], opacity: 1 };
  const b = boxOfLayer(l);
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  const rad = (r.rotate * i * Math.PI) / 180, k = Math.pow(Math.max(0.01, r.scale), i);
  const c = Math.cos(rad) * k, s = Math.sin(rad) * k;
  const about: Matrix = [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
  const matrix = multiply([1, 0, 0, 1, r.dx * i, r.dy * i], about);
  return { matrix, opacity: Math.pow(Math.max(0, r.opacity), i) };
}
