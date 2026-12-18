import type { PathLayer, TextLayer } from "./types";
import { pathSampler } from "./motion";

export interface PathGlyph { ch: string; x: number; y: number; angle: number }

/**
 * Coloca cada letra del texto a lo largo del trazado (coordenadas de documento).
 * `advances` es el avance horizontal de cada letra (ancho + espaciado). Las letras que no caben en el
 * trazado se omiten. Cada letra se dibuja centrada sobre su punto, con la línea base sobre el trazado.
 */
export function textOnPathGlyphs(
  text: string, advances: number[], path: PathLayer, offsetPct: number, align: TextLayer["align"],
): { glyphs: PathGlyph[]; length: number } | null {
  const s = pathSampler(path);
  if (!s || s.length <= 0) return null;
  const chars = [...text.replace(/\n/g, " ")];
  const total = advances.reduce((a, b) => a + b, 0);
  const anchor = (Math.max(0, Math.min(100, offsetPct)) / 100) * s.length;
  let d = align === "center" ? anchor - total / 2 : align === "right" ? anchor - total : anchor;
  const glyphs: PathGlyph[] = [];
  chars.forEach((ch, i) => {
    const w = advances[i] ?? 0;
    const mid = d + w / 2;
    d += w;
    if (mid < 0 || mid > s.length || ch === " ") return;
    const p = s.at(mid / s.length);
    glyphs.push({ ch, x: p.x, y: p.y, angle: p.angle });
  });
  return { glyphs, length: s.length };
}
