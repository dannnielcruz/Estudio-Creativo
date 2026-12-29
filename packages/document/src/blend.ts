/** Mezcla de formas (como Object ▸ Blend de Illustrator): pasos intermedios entre dos trazados. */
import { uid } from "./ids";
import { segmentCount, segmentPoints, splitSegment } from "./path";
import { shapeToPath } from "./vector";
import type { Anchor, Layer, PathLayer, StudioDocument, Subpath } from "./types";

export const BLEND_MAX_STEPS = 100;

/** Longitud aproximada de un segmento (polígono de control). */
const segLength = (sp: Subpath, i: number) => {
  const [a, b, c, d] = segmentPoints(sp, i);
  return Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(c.x - b.x, c.y - b.y) + Math.hypot(d.x - c.x, d.y - c.y);
};

/** Añade nodos (partiendo el segmento más largo) hasta llegar a `n`, sin cambiar el dibujo. */
function withNodes(sp: Subpath, n: number): Subpath {
  let out = sp;
  while (out.nodes.length < n && segmentCount(out) > 0) {
    let best = 0;
    for (let i = 1; i < segmentCount(out); i++) if (segLength(out, i) > segLength(out, best)) best = i;
    out = splitSegment(out, best, 0.5);
  }
  return out;
}

const flip = (a: Anchor): Anchor => ({ x: a.x, y: a.y, inX: a.outX, inY: a.outY, outX: a.inX, outY: a.inY });

/** En trazados cerrados, elige el nodo de inicio y el sentido de `b` que menos retuercen la mezcla. */
function alignRing(a: Subpath, b: Subpath): Subpath {
  if (!a.closed || !b.closed || a.nodes.length !== b.nodes.length) return b;
  const n = a.nodes.length;
  const center = (s: Subpath) => ({ x: s.nodes.reduce((t, p) => t + p.x, 0) / n, y: s.nodes.reduce((t, p) => t + p.y, 0) / n });
  const ca = center(a), cb = center(b);
  let best = b.nodes, cost = Infinity;
  for (const ring of [b.nodes, b.nodes.map(flip).reverse()]) {
    for (let off = 0; off < n; off++) {
      let c = 0;
      for (let i = 0; i < n && c < cost; i++) {
        const p = a.nodes[i], q = ring[(i + off) % n];
        c += (p.x - ca.x - (q.x - cb.x)) ** 2 + (p.y - ca.y - (q.y - cb.y)) ** 2;
      }
      if (c < cost) { cost = c; best = ring.map((_, i) => ring[(i + off) % n]); }
    }
  }
  return { closed: true, nodes: best };
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Color intermedio de dos colores hex; si alguno no lo es (degradado, motivo o nada), se toma el más cercano. */
export function blendColor<T>(a: T, b: T, t: number): T {
  const rgb = (v: unknown) => {
    const m = typeof v === "string" ? /^#([0-9a-f]{6})$/i.exec(v) : null;
    return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null;
  };
  const x = rgb(a), y = rgb(b);
  if (!x || !y) return t < 0.5 ? a : b;
  return ("#" + x.map((v, i) => Math.round(mix(v, y[i], t)).toString(16).padStart(2, "0")).join("")) as T;
}

/**
 * Crea `steps` formas entre las dos dadas (formas o trazados) y agrupa el conjunto.
 * Los subtrazados se emparejan por orden. Devuelve los ids de las capas intermedias (vacío si no se puede).
 */
export function blendLayers(doc: StudioDocument, fromId: string, toId: string, steps: number): { doc: StudioDocument; ids: string[] } {
  const prepared = shapeToPath(shapeToPath(doc, fromId), toId);
  const pick = (id: string) => prepared.layers.find((l): l is PathLayer => l.id === id && l.kind === "path");
  const i = prepared.layers.findIndex((l) => l.id === fromId), j = prepared.layers.findIndex((l) => l.id === toId);
  // La mezcla va de la capa de abajo a la de arriba.
  const a = pick(i < j ? fromId : toId), b = pick(i < j ? toId : fromId);
  const count = Math.min(BLEND_MAX_STEPS, Math.max(1, Math.round(steps)));
  if (!a || !b || a.id === b.id || !Number.isFinite(count)) return { doc, ids: [] };
  const pairs = a.subpaths.slice(0, b.subpaths.length).map((sa, k) => {
    const sb = b.subpaths[k], n = Math.max(sa.nodes.length, sb.nodes.length);
    const x = withNodes(sa, n), y = alignRing(x, withNodes(sb, n));
    return [x, y] as const;
  });
  const groupId = uid("group");
  const made: PathLayer[] = [];
  for (let s = 1; s <= count; s++) {
    const t = s / (count + 1);
    made.push({
      ...a,
      id: uid("layer"), name: `Mezcla ${s}`, groupId, symbol: undefined, mask: undefined,
      x: mix(a.x, b.x, t), y: mix(a.y, b.y, t),
      opacity: mix(a.opacity, b.opacity, t), strokeWidth: mix(a.strokeWidth, b.strokeWidth, t),
      fill: blendColor(a.fill, b.fill, t), stroke: blendColor(a.stroke, b.stroke, t),
      subpaths: pairs.map(([x, y]) => ({
        closed: x.closed && y.closed,
        nodes: x.nodes.slice(0, Math.min(x.nodes.length, y.nodes.length)).map((p, k) => {
          const q = y.nodes[k];
          return { x: mix(p.x, q.x, t), y: mix(p.y, q.y, t), inX: mix(p.inX, q.inX, t), inY: mix(p.inY, q.inY, t), outX: mix(p.outX, q.outX, t), outY: mix(p.outY, q.outY, t) };
        }),
      })),
    });
  }
  // Orden final: origen, pasos y destino, juntos en el sitio de la capa de abajo.
  const rest: Layer[] = [];
  for (const l of prepared.layers) {
    if (l.id === a.id) rest.push({ ...a, groupId }, ...made, { ...b, groupId });
    else if (l.id !== b.id) rest.push(l);
  }
  return { doc: { ...prepared, layers: rest, updatedAt: Date.now() }, ids: made.map((l) => l.id) };
}
