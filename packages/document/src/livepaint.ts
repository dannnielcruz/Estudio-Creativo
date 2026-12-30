/** Pintura interactiva: rellena los recintos que forman los trazos al cruzarse, y los rehace cuando los trazos cambian. */
import { flattenSubpath, transformSubpaths, boundsOf, anchor, type Pt } from "./path";
import { uid } from "./ids";
import type { Layer, PathLayer, StudioDocument, Subpath } from "./types";

/** Un recinto: contorno exterior y huecos, como polígonos cerrados. */
export interface Face { outer: Pt[]; holes: Pt[][] }

const EPS = 0.05;
const area = (r: Pt[]) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j].x + r[i].x) * (r[i].y - r[j].y); return s / 2; };
const inRing = (r: Pt[], p: Pt) => {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i].y > p.y !== r[j].y > p.y && p.x < ((r[j].x - r[i].x) * (p.y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) inside = !inside;
  return inside;
};

/** Segmentos rectos de todos los trazos, en coordenadas de documento. */
function segmentsOf(layers: PathLayer[]): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  for (const l of layers) for (const sp of l.subpaths) {
    const pts = flattenSubpath(sp, 0.2).map((p) => ({ x: p.x + l.x, y: p.y + l.y }));
    if (sp.closed && pts.length > 2) pts.push(pts[0]);
    for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) > EPS) out.push([pts[i - 1], pts[i]]);
  }
  return out;
}

export interface Planar { cycles: { ring: Pt[]; area: number; comp: number }[] }

/** Grafo plano de los trazos: parte los segmentos en sus cruces y recorre cada cara. */
export function planarCycles(layers: PathLayer[]): Planar {
  const segs = segmentsOf(layers);
  if (segs.length > 20000) return { cycles: [] };
  const cuts: number[][] = segs.map(() => [0, 1]);
  const order = segs.map((_, i) => i).sort((a, b) => Math.min(segs[a][0].x, segs[a][1].x) - Math.min(segs[b][0].x, segs[b][1].x));
  for (let oi = 0; oi < order.length; oi++) {
    const i = order[oi], [a, b] = segs[i], maxX = Math.max(a.x, b.x) + EPS;
    for (let oj = oi + 1; oj < order.length; oj++) {
      const j = order[oj], [c, d] = segs[j];
      if (Math.min(c.x, d.x) > maxX) break;
      if (Math.min(c.y, d.y) > Math.max(a.y, b.y) + EPS || Math.max(c.y, d.y) < Math.min(a.y, b.y) - EPS) continue;
      const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y, den = rx * sy - ry * sx;
      const lr = Math.hypot(rx, ry), ls = Math.hypot(sx, sy);
      if (Math.abs(den) > 1e-9 * lr * ls) {
        const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den, u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
        // Margen: un trazo que casi toca a otro cuenta como que lo toca.
        if (t >= -EPS / lr && t <= 1 + EPS / lr && u >= -EPS / ls && u <= 1 + EPS / ls) { cuts[i].push(Math.min(1, Math.max(0, t))); cuts[j].push(Math.min(1, Math.max(0, u))); }
      } else if (Math.abs((c.x - a.x) * ry - (c.y - a.y) * rx) / lr <= EPS) {
        for (const p of [c, d]) { const t = ((p.x - a.x) * rx + (p.y - a.y) * ry) / (lr * lr); if (t > 0 && t < 1) cuts[i].push(t); }
        for (const p of [a, b]) { const u = ((p.x - c.x) * sx + (p.y - c.y) * sy) / (ls * ls); if (u > 0 && u < 1) cuts[j].push(u); }
      }
    }
  }
  const nodes: Pt[] = [], buckets = new Map<string, number[]>(), cell = EPS * 4;
  const nodeId = (p: Pt) => {
    const cx = Math.round(p.x / cell), cy = Math.round(p.y / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const n of buckets.get(`${cx + dx},${cy + dy}`) ?? []) if (Math.hypot(nodes[n].x - p.x, nodes[n].y - p.y) <= EPS * 2) return n;
    const id = nodes.push(p) - 1, k = `${cx},${cy}`;
    buckets.set(k, [...(buckets.get(k) ?? []), id]);
    return id;
  };
  const adj: Set<number>[] = [];
  segs.forEach(([a, b], i) => {
    const ts = cuts[i].sort((x, y) => x - y);
    let prev = nodeId({ x: a.x, y: a.y });
    for (let k = 1; k < ts.length; k++) {
      const n = nodeId({ x: a.x + (b.x - a.x) * ts[k], y: a.y + (b.y - a.y) * ts[k] });
      if (n !== prev) { (adj[prev] ??= new Set()).add(n); (adj[n] ??= new Set()).add(prev); prev = n; }
    }
  });
  // Cabos sueltos: no encierran nada.
  const loose = adj.map((s, i) => (s && s.size === 1 ? i : -1)).filter((i) => i >= 0);
  while (loose.length) {
    const n = loose.pop()!;
    for (const m of adj[n] ?? []) { adj[m].delete(n); if (adj[m].size === 1) loose.push(m); }
    adj[n]?.clear();
  }
  const comp: number[] = [];
  let comps = 0;
  adj.forEach((s, i) => {
    if (!s?.size || comp[i] !== undefined) return;
    const stack = [i]; comp[i] = comps;
    while (stack.length) for (const m of adj[stack.pop()!]) if (comp[m] === undefined) { comp[m] = comps; stack.push(m); }
    comps++;
  });
  const sorted = adj.map((s, i) => [...(s ?? [])].sort((a, b) => Math.atan2(nodes[a].y - nodes[i].y, nodes[a].x - nodes[i].x) - Math.atan2(nodes[b].y - nodes[i].y, nodes[b].x - nodes[i].x)));
  const used = new Set<string>();
  const cycles: Planar["cycles"] = [];
  sorted.forEach((list, start) => {
    for (const first of list) {
      if (used.has(`${start}>${first}`)) continue;
      const ring: number[] = [];
      let a = start, b = first;
      while (!used.has(`${a}>${b}`)) {
        used.add(`${a}>${b}`); ring.push(a);
        const l = sorted[b], k = l.indexOf(a);
        [a, b] = [b, l[(k - 1 + l.length) % l.length]];
      }
      const pts = ring.map((n) => nodes[n]);
      cycles.push({ ring: pts, area: area(pts), comp: comp[start] });
    }
  });
  return { cycles };
}

/** El recinto más pequeño que contiene el punto, con los huecos de lo que tenga dentro. */
export function faceAt(planar: Planar, p: Pt): Face | null {
  // Las caras interiores tienen área positiva; el contorno de cada componente, negativa.
  const hit = planar.cycles.filter((c) => c.area > 0.5 && inRing(c.ring, p)).sort((a, b) => a.area - b.area)[0];
  if (!hit) return null;
  const inside = planar.cycles.filter((c) => c.comp !== hit.comp && c.area < -0.5 && -c.area < hit.area && inRing(hit.ring, c.ring[0]));
  const holes = inside.filter((h) => !inside.some((o) => o !== h && -o.area > -h.area && inRing(o.ring, h.ring[0])));
  return { outer: hit.ring, holes: holes.map((h) => h.ring) };
}

const ringPath = (r: Pt[]): Subpath => ({ closed: true, nodes: r.map((p) => anchor(p.x, p.y)) });

/** Geometría (local + posición) de un recinto. */
function faceShape(f: Face): { x: number; y: number; subpaths: Subpath[] } {
  const abs = [f.outer, ...f.holes].map(ringPath);
  const b = boundsOf(abs);
  return { x: b.x, y: b.y, subpaths: transformSubpaths(abs, [1, 0, 0, 1, -b.x, -b.y]) };
}

/** Huella de los trazos de origen: cambia cuando cambia algo que afecte a los recintos. */
function signature(layers: PathLayer[]): string {
  let h = 2166136261;
  const add = (n: number) => { h = Math.imul(h ^ Math.round(n * 100), 16777619); };
  for (const l of layers) {
    add(l.x); add(l.y);
    for (const sp of l.subpaths) { add(sp.closed ? 1 : 0); for (const a of sp.nodes) { add(a.x); add(a.y); add(a.inX); add(a.inY); add(a.outX); add(a.outY); } }
  }
  return `${layers.length}:${(h >>> 0).toString(36)}`;
}

const pathsById = (doc: StudioDocument, ids: string[]) => doc.layers.filter((l): l is PathLayer => l.kind === "path" && !l.live && ids.includes(l.id));

/** Trazos que sirven de líneas: los elegidos o, si no hay, todos los visibles. */
export function liveSources(doc: StudioDocument, ids: string[]): string[] {
  const picked = pathsById(doc, ids);
  return (picked.length ? picked : doc.layers.filter((l): l is PathLayer => l.kind === "path" && !l.live && l.visible)).map((l) => l.id);
}

/** Pinta el recinto bajo el punto: cambia el color si ya estaba pintado; si no, crea el relleno debajo de los trazos. */
export function paintRegion(doc: StudioDocument, ids: string[], p: Pt, fill: PathLayer["fill"]): { doc: StudioDocument; id: string | null } {
  for (let i = doc.layers.length - 1; i >= 0; i--) {
    const l = doc.layers[i];
    if (l.kind !== "path" || !l.live || !l.visible) continue;
    let inside = false;
    for (const sp of l.subpaths) if (inRing(flattenSubpath(sp), { x: p.x - l.x, y: p.y - l.y })) inside = !inside;
    if (inside) return { doc: { ...doc, layers: doc.layers.map((x) => (x.id === l.id ? { ...l, fill } : x)), updatedAt: Date.now() }, id: l.id };
  }
  const sources = liveSources(doc, ids);
  const lines = pathsById(doc, sources);
  const face = faceAt(planarCycles(lines), p);
  if (!face) return { doc, id: null };
  const layer: PathLayer = {
    id: uid("layer"), kind: "path", name: "Relleno interactivo", visible: true, locked: false, opacity: 1, blendMode: "normal", groupId: null,
    ...faceShape(face), fill, stroke: null, strokeWidth: 0, dash: [], cap: "butt", join: "miter", miterLimit: 4, fillRule: "evenodd",
    live: { sources, seed: { x: p.x, y: p.y }, sig: signature(lines) },
  };
  const at = doc.layers.findIndex((l) => sources.includes(l.id));
  // Como en un grupo de pintura interactiva: los trazos pasan a ser líneas para que su relleno no tape el recinto.
  const covers = (l: PathLayer) => !!l.fill && l.subpaths.reduce((n, sp) => (inRing(flattenSubpath(sp), { x: p.x - l.x, y: p.y - l.y }) ? !n : n), false);
  const layers: Layer[] = doc.layers.map((l) => {
    if (l.kind !== "path" || !sources.includes(l.id) || !covers(l)) return l;
    const lined = l.stroke && l.strokeWidth > 0;
    return { ...l, fill: null, ...(lined ? {} : { stroke: l.fill, strokeWidth: 1 }) };
  });
  layers.splice(Math.max(0, at), 0, layer);
  return { doc: { ...doc, layers, updatedAt: Date.now() }, id: layer.id };
}

/** Rehace los rellenos cuyos trazos cambiaron. Si el recinto desaparece, se queda como estaba. */
export function syncLivePaint(doc: StudioDocument): StudioDocument {
  const cache = new Map<string, Planar>();
  let changed = false;
  const layers = doc.layers.map((l) => {
    if (l.kind !== "path" || !l.live) return l;
    const lines = pathsById(doc, l.live.sources);
    const sig = signature(lines);
    if (sig === l.live.sig) return l;
    changed = true;
    // La semilla se mueve con los trazos cuando todos se desplazan juntos.
    let planar = cache.get(sig);
    if (!planar) { planar = planarCycles(lines); cache.set(sig, planar); }
    const face = faceAt(planar, l.live.seed);
    return { ...l, ...(face ? faceShape(face) : {}), live: { ...l.live, sig } };
  });
  return changed ? { ...doc, layers } : doc;
}

/** Suelta los rellenos: quedan como trazados normales. */
export function expandLivePaint(doc: StudioDocument, ids: string[]): StudioDocument {
  return { ...doc, layers: doc.layers.map((l) => { if (l.kind !== "path" || !l.live || !ids.includes(l.id)) return l; const { live: _drop, ...rest } = l; return rest; }), updatedAt: Date.now() };
}
