import type { Layer } from "../types";
import type { Box } from "../path";

/** Ancho aproximado de un texto sin medirlo (el paquete es puro; el lienzo real mide con el navegador). */
export function estimateTextWidth(text: string, size: number, bold = false): number {
  let w = 0;
  for (const ch of text) {
    if ("iljtf.,;:'|!".includes(ch)) w += 0.3;
    else if ("mwMW@%".includes(ch)) w += 0.85;
    else if (ch === " ") w += 0.28;
    else if (ch >= "A" && ch <= "Z") w += 0.66;
    else w += 0.54;
  }
  return w * size * (bold ? 1.06 : 1);
}

/** Parte un texto en renglones que quepan en `maxWidth` (separa por palabras). */
export function wrapText(text: string, size: number, maxWidth: number, bold = false): string {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && estimateTextWidth(next, size, bold) > maxWidth) { out.push(line); line = word; } else line = next;
    }
    out.push(line);
  }
  return out.join("\n");
}

/** Tamaño de letra más grande (≤ max) con el que el texto cabe en la caja, partido en renglones. */
export function fitText(text: string, box: { width: number; height: number }, max: number, min: number, bold = false, lh = 1.2) {
  for (let s = Math.round(max); s >= min; s -= Math.max(1, Math.round(s * 0.06))) {
    const wrapped = wrapText(text, s, box.width, bold);
    const lines = wrapped.split("\n");
    if (lines.length * s * lh <= box.height && lines.every((l) => estimateTextWidth(l, s, bold) <= box.width * 1.02)) return { text: wrapped, size: s };
  }
  return { text: wrapText(text, min, box.width, bold), size: min };
}

/** Caja aproximada de una capa (el texto se estima; el resto es exacto salvo trazos). */
export function approxBox(l: Layer): Box {
  if (l.kind === "text") {
    const lines = l.text.split("\n");
    // En cuadro manda el cuadro: el ancho es el suyo y las líneas se ajustan dentro.
    if (l.boxWidth) {
      const wrapped = lines.reduce((n, t) => n + Math.max(1, Math.ceil(estimateTextWidth(t, l.fontSize, l.bold) / l.boxWidth!)), 0);
      return { x: l.x, y: l.y, width: l.boxWidth, height: l.boxHeight ?? wrapped * l.fontSize * (l.lineHeight ?? 1.2) };
    }
    return { x: l.x, y: l.y, width: Math.max(1, ...lines.map((t) => estimateTextWidth(t, l.fontSize, l.bold))), height: Math.max(1, lines.length) * l.fontSize * 1.2 };
  }
  if (l.kind === "raster") return { x: l.x, y: l.y, width: l.width, height: l.height };
  if (l.kind === "shape") return { x: l.x + Math.min(0, l.width), y: l.y + Math.min(0, l.height), width: Math.abs(l.width), height: Math.abs(l.height) };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of l.subpaths) for (const n of s.nodes) {
    for (const [px, py] of [[n.x, n.y], [n.x + n.outX, n.y + n.outY], [n.x + n.inX, n.y + n.inY]]) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
  }
  if (!Number.isFinite(x0)) return { x: l.x, y: l.y, width: 1, height: 1 };
  const half = l.stroke && l.strokeWidth > 0 ? l.strokeWidth / 2 : 0;
  return { x: l.x + x0 - half, y: l.y + y0 - half, width: x1 - x0 + half * 2, height: y1 - y0 + half * 2 };
}
