import type { BrushShape, PathBrush, PathLayer, Subpath } from "./types";
import { anchor, ellipsePath, flattenSubpath, polygonPath, rectPath, starPath, transformSubpaths, type Matrix } from "./path";

export const BRUSH_SHAPES: { id: BrushShape; label: string }[] = [
  { id: "circle", label: "Círculo" }, { id: "square", label: "Cuadrado" }, { id: "diamond", label: "Rombo" },
  { id: "star", label: "Estrella" }, { id: "leaf", label: "Hoja" }, { id: "arrow", label: "Flecha" },
];

export function defaultBrush(): PathBrush {
  return { shape: "circle", size: 12, spacing: 120, scatter: 0, sizeJitter: 0, rotateJitter: 0, follow: true, taper: "none", seed: 7 };
}

/** Forma unitaria centrada en (0,0), mide 1×1 y apunta hacia +x. */
function unitShape(shape: BrushShape): Subpath[] {
  const center: Matrix = [1, 0, 0, 1, -0.5, -0.5];
  switch (shape) {
    case "circle": return transformSubpaths(ellipsePath(1, 1), center);
    case "square": return transformSubpaths(rectPath(1, 1), center);
    case "diamond": return transformSubpaths(polygonPath(1, 1, 4, 0), center);
    case "star": return transformSubpaths(starPath(1, 1, 5, 0.45, 0), center);
    case "arrow": return [{ closed: true, nodes: [anchor(0.5, 0), anchor(-0.5, 0.5), anchor(-0.25, 0), anchor(-0.5, -0.5)] }];
    case "leaf": return [{ closed: true, nodes: [anchor(0.5, 0), anchor(0, 0.3, 0.3, 0, -0.3, 0), anchor(-0.5, 0), anchor(0, -0.3, -0.3, 0, 0.3, 0)] }];
  }
}

function rng(seed: number) {
  let a = (seed | 0) || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export interface Stamp { x: number; y: number; angle: number; size: number }

/** Posiciones de las copias de la forma a lo largo del trazado (coordenadas de la capa). Determinista por `seed`. */
export function brushStamps(subpaths: Subpath[], b: PathBrush, limit = 4000): Stamp[] {
  const rand = rng(b.seed);
  const out: Stamp[] = [];
  const step = Math.max(0.5, (b.size * Math.max(10, b.spacing)) / 100);
  for (const sp of subpaths) {
    const pts = flattenSubpath(sp, 0.25);
    if (sp.closed && pts.length > 1) pts.push(pts[0]);
    if (pts.length < 2) continue;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const total = cum[cum.length - 1];
    if (total <= 0) continue;
    let seg = 0;
    for (let d = 0; d <= total + 1e-6 && out.length < limit; d += step) {
      while (seg < pts.length - 2 && cum[seg + 1] < d) seg++;
      const len = cum[seg + 1] - cum[seg] || 1;
      const t = Math.min(1, Math.max(0, (d - cum[seg]) / len));
      const p0 = pts[seg], p1 = pts[seg + 1];
      const tangent = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      const nx = -Math.sin(tangent), ny = Math.cos(tangent);
      const off = (rand() * 2 - 1) * b.scatter;
      const u = total ? d / total : 0;
      const taper = b.taper === "none" ? 1 : b.taper === "end" ? 1 - u * 0.9 : Math.max(0.1, 1 - Math.abs(u * 2 - 1) ** 1.5 * 0.9);
      const size = Math.max(0.5, b.size * taper * (1 + (rand() * 2 - 1) * (b.sizeJitter / 100)));
      const angle = (b.follow ? tangent : 0) + ((rand() * 2 - 1) * b.rotateJitter * Math.PI) / 180;
      out.push({ x: p0.x + (p1.x - p0.x) * t + nx * off, y: p0.y + (p1.y - p0.y) * t + ny * off, angle, size });
    }
  }
  return out;
}

/** Todas las copias como un solo conjunto de subtrazados, listo para rellenar (lienzo, SVG, etc.). */
export function brushSubpaths(l: Pick<PathLayer, "subpaths" | "brush">): Subpath[] {
  if (!l.brush) return [];
  const unit = unitShape(l.brush.shape);
  const out: Subpath[] = [];
  for (const s of brushStamps(l.subpaths, l.brush)) {
    const c = Math.cos(s.angle) * s.size, sn = Math.sin(s.angle) * s.size;
    out.push(...transformSubpaths(unit, [c, sn, -sn, c, s.x, s.y]));
  }
  return out;
}
