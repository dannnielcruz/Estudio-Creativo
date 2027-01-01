import { variableOutline } from "./width";
/** Operaciones de trazado de Vector: contorno de trazo, desplazar trazado, simplificar y cortar (tijeras). */
import polygonClipping from "polygon-clipping";
import type { PathLayer, Subpath } from "./types";
import { anchor, flattenSubpath, type Pt } from "./path";
import { regionOf, regionToSubpaths, booleanRegions } from "./boolean";

type Ring = [number, number][];
type Multi = Ring[][];

// polygon-clipping 0.15 se rompe («segment … SweepLine tree») cuando dos vértices difieren solo en el ruido del coseno.
const snap = (v: number) => Math.round(v * 1e6) / 1e6;
const circle = (c: Pt, r: number, n = 28): Ring => {
  const k = Math.max(12, Math.min(48, Math.round(n + r / 4)));
  const ring: Ring = [];
  for (let i = 0; i < k; i++) { const a = (i / k) * Math.PI * 2; ring.push([snap(c.x + Math.cos(a) * r), snap(c.y + Math.sin(a) * r)]); }
  ring.push(ring[0]);
  return ring;
};
const poly = (pts: Pt[]): Ring => { const r: Ring = pts.map((p) => [p.x, p.y]); r.push([pts[0].x, pts[0].y]); return r; };

export interface StrokeSpec { width: number; join?: "miter" | "round" | "bevel"; cap?: "butt" | "round" | "square"; miterLimit?: number }

/** Región ocupada por el trazo de `subpaths` con el grosor, unión y remate dados. No incluye guiones. */
export function strokeRegion(subpaths: Subpath[], spec: StrokeSpec): Multi {
  const h = spec.width / 2;
  if (h <= 0) return [];
  const join = spec.join ?? "round", cap = spec.cap ?? "butt", limit = spec.miterLimit ?? 4;
  const parts: Ring[][] = [];
  for (const sp of subpaths) {
    const raw = flattenSubpath(sp, 0.2);
    const pts = raw.filter((p, i) => i === 0 || Math.hypot(p.x - raw[i - 1].x, p.y - raw[i - 1].y) > 1e-6);
    if (pts.length < 2) { if (pts.length === 1 && cap === "round") parts.push([circle(pts[0], h)]); continue; }
    const closed = sp.closed && pts.length >= 3;
    const n = pts.length, segs = closed ? n : n - 1;
    const dirs: Pt[] = [];
    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[(i + 1) % n], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      dirs.push({ x: (b.x - a.x) / l, y: (b.y - a.y) / l });
    }
    for (let i = 0; i < segs; i++) {
      const a = { ...pts[i] }, b = { ...pts[(i + 1) % n] }, d = dirs[i];
      if (!closed && cap === "square") {
        if (i === 0) { a.x -= d.x * h; a.y -= d.y * h; }
        if (i === segs - 1) { b.x += d.x * h; b.y += d.y * h; }
      }
      const nx = -d.y * h, ny = d.x * h;
      parts.push([poly([{ x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny }, { x: b.x - nx, y: b.y - ny }, { x: a.x - nx, y: a.y - ny }])]);
    }
    // uniones en los vértices interiores
    const first = closed ? 0 : 1, last = closed ? n : n - 1;
    for (let i = first; i < last; i++) {
      const p = pts[i], d0 = dirs[(i - 1 + segs) % segs], d1 = dirs[i % segs];
      if (join === "round") { parts.push([circle(p, h)]); continue; }
      const cross = d0.x * d1.y - d0.y * d1.x;
      if (Math.abs(cross) < 1e-6) continue;
      const side = cross > 0 ? -1 : 1; // lado exterior de la curva
      const e0 = { x: p.x + side * -d0.y * h, y: p.y + side * d0.x * h }, e1 = { x: p.x + side * -d1.y * h, y: p.y + side * d1.x * h };
      parts.push([poly([p, e0, e1])]);
      if (join === "miter") {
        const cosT = d0.x * d1.x + d0.y * d1.y, ratio = 1 / Math.sqrt(Math.max(1e-9, (1 + cosT) / 2));
        if (ratio <= limit) {
          const mx = e0.x + e1.x - 2 * p.x, my = e0.y + e1.y - 2 * p.y, ml = Math.hypot(mx, my) || 1;
          const tip = { x: p.x + (mx / ml) * h * ratio, y: p.y + (my / ml) * h * ratio };
          parts.push([poly([e0, tip, e1, p])]);
        }
      }
    }
    if (!closed && cap === "round") { parts.push([circle(pts[0], h)]); parts.push([circle(pts[n - 1], h)]); }
  }
  if (!parts.length) return [];
  const [first, ...rest] = parts;
  return polygonClipping.union(first as never, ...(rest as never[])) as Multi;
}

/** Contorno de trazo: convierte el trazo de la capa en una forma rellena (coordenadas relativas a la capa). Ignora guiones. */
export function outlineStroke(layer: Pick<PathLayer, "subpaths" | "strokeWidth" | "join" | "cap" | "miterLimit"> & Pick<PathLayer, "widths">): Subpath[] {
  if (layer.widths?.length) {
    // ancho variable: las piezas del contorno se funden en una sola región limpia
    const pieces = variableOutline(layer.subpaths, { width: layer.strokeWidth, widths: layer.widths, join: layer.join, cap: layer.cap, miterLimit: layer.miterLimit, pieces: true });
    if (!pieces.length) return [];
    // La unión es sensible a bordes casi iguales: se redondea antes y, si aun así falla, quedan las piezas sueltas
    // (con relleno «nonzero» se ven igual).
    const round = (v: number) => Math.round(v * 100) / 100;
    try {
      return regionToSubpaths(booleanRegions("union", pieces.map((p) => ({ subpaths: [{ closed: true, nodes: p.nodes.map((a) => ({ ...a, x: round(a.x), y: round(a.y) })) }], x: 0, y: 0 }))));
    } catch {
      return pieces;
    }
  }
  return regionToSubpaths(strokeRegion(layer.subpaths, { width: layer.strokeWidth, join: layer.join, cap: layer.cap, miterLimit: layer.miterLimit }));
}

/** Desplaza los trazados cerrados `distance` px (positivo = hacia afuera, negativo = hacia adentro). Los abiertos se ignoran. */
export function offsetSubpaths(subpaths: Subpath[], distance: number): Subpath[] {
  const closed = subpaths.filter((s) => s.closed && s.nodes.length >= 3);
  if (!closed.length || Math.abs(distance) < 1e-6) return closed;
  const base = regionOf(closed);
  const band = strokeRegion(closed, { width: Math.abs(distance) * 2, join: "round" });
  const fn = distance > 0 ? polygonClipping.union : polygonClipping.difference;
  const region = fn(base as never, ...(band.length ? [band as never] : [])) as Multi;
  return regionToSubpaths(region);
}

// ---------- Simplificar ----------

function douglasPeucker(pts: Pt[], tol: number, closed: boolean): Pt[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  let a = 0, b = pts.length - 1;
  if (closed) { // parte el anillo por su punto más lejano al primero
    let far = 1, fd = -1;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i].x - pts[0].x, pts[i].y - pts[0].y); if (d > fd) { fd = d; far = i; } }
    const left = douglasPeucker(pts.slice(0, far + 1), tol, false), right = douglasPeucker([...pts.slice(far), pts[0]], tol, false);
    return [...left.slice(0, -1), ...right.slice(0, -1)];
  }
  keep[a] = keep[b] = 1;
  const stack: [number, number][] = [[a, b]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let md = -1, mi = -1;
    const dx = pts[e].x - pts[s].x, dy = pts[e].y - pts[s].y, l = Math.hypot(dx, dy);
    for (let i = s + 1; i < e; i++) {
      const d = l < 1e-9 ? Math.hypot(pts[i].x - pts[s].x, pts[i].y - pts[s].y) : Math.abs(dx * (pts[i].y - pts[s].y) - dy * (pts[i].x - pts[s].x)) / l;
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol && mi > 0) { keep[mi] = 1; stack.push([s, mi], [mi, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Simplifica un trazado: menos nodos (suaves, tipo Catmull-Rom) manteniendo la forma dentro de `tolerance` px. */
export function simplifySubpath(sp: Subpath, tolerance: number): Subpath {
  const pts = flattenSubpath(sp, Math.max(0.1, tolerance / 4));
  const closed = sp.closed && pts.length >= 3;
  const k = douglasPeucker(pts, Math.max(0.05, tolerance), closed);
  if (k.length < 2 || (closed && k.length < 3)) return sp;
  const n = k.length;
  const nodes = k.map((p, i) => {
    const prev = k[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], next = k[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const tx = (next.x - prev.x) / 6, ty = (next.y - prev.y) / 6;
    const endA = !closed && i === 0, endB = !closed && i === n - 1;
    return anchor(p.x, p.y, endA ? 0 : -tx, endA ? 0 : -ty, endB ? 0 : tx, endB ? 0 : ty);
  });
  return { closed, nodes };
}

// ---------- Tijeras ----------

/** Corta el trazado en los nodos indicados. Un cerrado cortado en un nodo se abre; en varios, se parte en tramos. */
export function cutAtNodes(sp: Subpath, indices: number[]): Subpath[] {
  const n = sp.nodes.length;
  const cuts = [...new Set(indices.filter((i) => i >= 0 && i < n))].sort((a, b) => a - b);
  if (!cuts.length) return [sp];
  const copy = (i: number) => ({ ...sp.nodes[i] });
  const piece = (from: number, to: number): Subpath => {
    const nodes = [];
    for (let i = from, first = true; ; i = (i + 1) % n, first = false) { nodes.push(copy(i)); if (i === to && !(first && from === to && sp.closed)) break; }
    nodes[0] = { ...nodes[0], inX: 0, inY: 0 };
    nodes[nodes.length - 1] = { ...nodes[nodes.length - 1], outX: 0, outY: 0 };
    return { closed: false, nodes };
  };
  const out: Subpath[] = [];
  if (sp.closed) {
    for (let k = 0; k < cuts.length; k++) out.push(piece(cuts[k], cuts[(k + 1) % cuts.length]));
  } else {
    const marks = [0, ...cuts.filter((c) => c > 0 && c < n - 1), n - 1];
    for (let k = 0; k < marks.length - 1; k++) out.push(piece(marks[k], marks[k + 1]));
  }
  return out.filter((p) => p.nodes.length >= 2);
}

// ---------- Recortar trazo (trim paths) ----------

/** Tramo del trazado entre las fracciones `start` y `end` de su longitud (cada subtrazado por separado). Devuelve polilíneas abiertas. */
export function trimSubpaths(subpaths: Subpath[], start: number, end: number): Subpath[] {
  const a = Math.min(1, Math.max(0, start)), b = Math.min(1, Math.max(0, end));
  if (a <= 0 && b >= 1) return subpaths;
  if (b - a < 1e-6) return [];
  const out: Subpath[] = [];
  for (const sp of subpaths) {
    const pts = flattenSubpath(sp, 0.2);
    if (sp.closed && pts.length > 1) pts.push({ ...pts[0] });
    if (pts.length < 2) continue;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const L = cum[cum.length - 1];
    if (L < 1e-9) continue;
    const at = (d: number): Pt => {
      let i = 1;
      while (i < cum.length - 1 && cum[i] < d) i++;
      const seg = cum[i] - cum[i - 1] || 1, u = Math.min(1, Math.max(0, (d - cum[i - 1]) / seg));
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * u };
    };
    const d0 = a * L, d1 = b * L;
    const run: Pt[] = [at(d0)];
    for (let i = 1; i < pts.length - 1; i++) if (cum[i] > d0 && cum[i] < d1) run.push(pts[i]);
    run.push(at(d1));
    out.push({ closed: false, nodes: run.map((p) => anchor(p.x, p.y)) });
  }
  return out;
}
