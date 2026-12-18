import polygonClipping from "polygon-clipping";
import type { Subpath } from "./types";
import { anchor, flattenSubpath, type Pt } from "./path";
import { fitRing } from "./curvefit";

export type BooleanOp = "union" | "subtract" | "intersect" | "exclude";
type Ring = [number, number][];
type Poly = Ring[];
type Multi = Poly[];

const toRing = (pts: Pt[]): Ring => {
  const r: Ring = pts.map((p) => [p.x, p.y]);
  if (r.length) r.push([r[0][0], r[0][1]]);
  return r;
};

/** Región (multipolígono) de un conjunto de trazados cerrados con regla par-impar. */
export function regionOf(subpaths: Subpath[], dx = 0, dy = 0): Multi {
  const polys: Multi = subpaths
    .filter((s) => s.nodes.length >= 3)
    .map((s) => [toRing(flattenSubpath(s, 0.2).map((p) => ({ x: p.x + dx, y: p.y + dy })))])
    .filter((p) => p[0].length >= 4);
  if (!polys.length) return [];
  if (polys.length === 1) return polygonClipping.union(polys[0] as never) as Multi;
  const [first, ...rest] = polys;
  return polygonClipping.xor(first as never, ...(rest as never[])) as Multi;
}

export interface BooleanInput { subpaths: Subpath[]; x: number; y: number }

/**
 * Combina formas. El primer elemento es el "sujeto" (la capa de más abajo);
 * en restar se le quitan las demás.
 */
export function booleanRegions(op: BooleanOp, shapes: BooleanInput[]): Multi {
  const regions = shapes.map((s) => regionOf(s.subpaths, s.x, s.y)).filter((r) => r.length);
  if (!regions.length) return [];
  if (regions.length === 1) return regions[0];
  const [a, ...rest] = regions;
  const fn = { union: polygonClipping.union, subtract: polygonClipping.difference, intersect: polygonClipping.intersection, exclude: polygonClipping.xor }[op];
  return fn(a as never, ...(rest as never[])) as Multi;
}

/** Quita puntos casi colineales para que el resultado se pueda editar con comodidad. */
export function simplifyRing(pts: Pt[], tol = 0.08): Pt[] {
  if (pts.length <= 3) return pts;
  const keep: Pt[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[(i - 1 + n) % n], c = pts[i], q = pts[(i + 1) % n];
    const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
    const d = len < 1e-9 ? Math.hypot(c.x - p.x, c.y - p.y) : Math.abs(dx * (c.y - p.y) - dy * (c.x - p.x)) / len;
    if (d > tol) keep.push(c);
  }
  return keep.length >= 3 ? keep : pts;
}

/** Convierte el resultado del recorte a trazados. Con `curves` (por defecto) ajusta Bézier a los tramos curvos; si no, deja polilíneas. */
export function regionToSubpaths(region: Multi, curves = true): Subpath[] {
  const out: Subpath[] = [];
  for (const poly of region) for (const ring of poly) {
    const pts = ring.slice(0, -1).map(([x, y]) => ({ x, y }));
    if (curves) { const f = fitRing(pts); if (f.nodes.length >= 3) { out.push(f); continue; } }
    const s = simplifyRing(pts);
    if (s.length >= 3) out.push({ closed: true, nodes: s.map((p) => anchor(p.x, p.y)) });
  }
  return out;
}

export function regionArea(region: Multi): number {
  let a = 0;
  for (const poly of region) poly.forEach((ring, i) => {
    let s = 0;
    for (let k = 0; k < ring.length - 1; k++) s += ring[k][0] * ring[k + 1][1] - ring[k + 1][0] * ring[k][1];
    a += (i === 0 ? 1 : -1) * Math.abs(s / 2);
  });
  return a;
}
