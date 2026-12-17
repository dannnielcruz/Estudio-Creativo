import type { LayoutGrid } from "./types";
import { uid } from "../ids";

export interface GuideRect { x: number; y: number; w: number; h: number }

export function newGrid(kind: LayoutGrid["kind"] = "columns", p: Partial<LayoutGrid> = {}): LayoutGrid {
  return { id: uid("grid"), kind, count: kind === "grid" ? 0 : 12, size: kind === "grid" ? 8 : 0, gutter: kind === "grid" ? 0 : 16, margin: kind === "grid" ? 0 : 24, align: "stretch", color: "#ff4d6d", visible: true, ...p };
}

/** Rectángulos que dibuja una cuadrícula de diseño dentro de un frame de tamaño w × h. */
export function gridGuides(g: LayoutGrid, w: number, h: number): GuideRect[] {
  if (g.kind === "grid") {
    const s = Math.max(2, g.size); const out: GuideRect[] = [];
    for (let x = s; x < w; x += s) out.push({ x, y: 0, w: 1, h });
    for (let y = s; y < h; y += s) out.push({ x: 0, y, w, h: 1 });
    return out;
  }
  const horizontal = g.kind === "columns"; const total = horizontal ? w : h;
  const n = Math.max(1, Math.round(g.count));
  const inner = total - g.margin * 2;
  let band: number; let start: number;
  if (g.align === "stretch" || g.size <= 0) { band = (inner - g.gutter * (n - 1)) / n; start = g.margin; }
  else {
    band = g.size; const used = band * n + g.gutter * (n - 1);
    start = g.align === "start" ? g.margin : g.align === "end" ? total - g.margin - used : (total - used) / 2;
  }
  if (band <= 0) return [];
  const out: GuideRect[] = [];
  for (let i = 0; i < n; i++) { const p = start + i * (band + g.gutter); out.push(horizontal ? { x: p, y: 0, w: band, h } : { x: 0, y: p, w, h: band }); }
  return out;
}
