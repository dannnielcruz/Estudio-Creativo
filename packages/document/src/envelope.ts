/** Envolventes (distorsión de envoltura) de Vector: deforman trazados sin perder el original. */
import { boundsOf, cloneSubpaths, multiply, segmentCount, segmentPoints, transformSubpaths, IDENTITY, type Box, type Matrix, type Pt } from "./path";
import { gridPoint, regularGrid } from "./meshgrid";
import { uid } from "./ids";
import type { Anchor, Envelope, EnvelopePreset, EnvelopeWarp, PathLayer, StudioDocument, Subpath } from "./types";

export const ENVELOPE_PRESETS: { id: EnvelopePreset; label: string }[] = [
  { id: "arc", label: "Arco" }, { id: "arch", label: "Arqueado" }, { id: "bulge", label: "Abombado" }, { id: "flag", label: "Bandera" },
  { id: "wave", label: "Onda" }, { id: "fish", label: "Pez" }, { id: "rise", label: "Ascenso" }, { id: "squeeze", label: "Apretar" }, { id: "inflate", label: "Inflar" },
];

export const defaultWarp = (): EnvelopeWarp => ({ type: "preset", preset: "arc", bend: 0.5, vertical: false });
export const meshWarp = (cols = 3, rows = 3): EnvelopeWarp => ({ type: "mesh", cols, rows, points: regularGrid(cols, rows) });

/** Función que lleva un punto del original (coordenadas de la capa) a su sitio deformado. */
export function warpFunction(warp: EnvelopeWarp, box: Box): (p: Pt) => Pt {
  const w = box.width || 1, h = box.height || 1;
  if (warp.type === "mesh") return (p) => {
    const q = gridPoint(warp.points, warp.cols, warp.rows, (p.x - box.x) / w, (p.y - box.y) / h);
    return { x: box.x + q.x * w, y: box.y + q.y * h };
  };
  // En vertical se aplica el mismo efecto con los ejes intercambiados.
  const vert = warp.vertical, W = vert ? h : w, H = vert ? w : h, b = Math.max(-1, Math.min(1, warp.bend));
  const f = (x: number, y: number): [number, number] => {
    const u = x / W, v = y / H, cx = W / 2, cy = H / 2, s = Math.sin(Math.PI * u);
    switch (warp.preset) {
      case "arc": {
        if (Math.abs(b) < 1e-4) return [x, y];
        const k = b * Math.PI, R = W / k, a = (u - 0.5) * k, r = R - (y - cy);
        return [cx + r * Math.sin(a), cy + R - r * Math.cos(a)];
      }
      case "arch": return [x, y - b * H * 0.5 * s];
      case "bulge": return [x, cy + (y - cy) * (1 + b * s)];
      case "flag": return [x, y - b * H * 0.3 * Math.sin(2 * Math.PI * u)];
      case "wave": return [x, y - b * H * 0.25 * Math.sin(2 * Math.PI * (u - v * 0.25))];
      case "fish": return [x, cy + (y - cy) * (1 + b * 0.7 * Math.sin(2 * Math.PI * u))];
      case "rise": return [x, y - b * H * 0.5 * (u * u * (3 - 2 * u) - 0.5)];
      case "squeeze": return [cx + (x - cx) * (1 - b * 0.6 * Math.sin(Math.PI * v)), y];
      case "inflate": { const k = 1 + b * 0.5 * Math.sin(Math.PI * Math.min(1, Math.max(0, u))) * Math.sin(Math.PI * Math.min(1, Math.max(0, v))); return [cx + (x - cx) * k, cy + (y - cy) * k]; }
    }
  };
  return (p) => {
    const lx = p.x - box.x, ly = p.y - box.y;
    const [a, c] = f(vert ? ly : lx, vert ? lx : ly);
    return vert ? { x: box.x + c, y: box.y + a } : { x: box.x + a, y: box.y + c };
  };
}

const PIECES = 8;
const mix = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** Trozo [t0, t1] de una cúbica. */
function slice(p: [Pt, Pt, Pt, Pt], t0: number, t1: number): [Pt, Pt, Pt, Pt] {
  const at = (a: number, b: number, c: number): Pt => {
    const q0 = mix(p[0], p[1], a), q1 = mix(p[1], p[2], a), q2 = mix(p[2], p[3], a);
    return mix(mix(q0, q1, b), mix(q1, q2, b), c);
  };
  return [at(t0, t0, t0), at(t0, t0, t1), at(t0, t1, t1), at(t1, t1, t1)];
}

/** Deforma trazados: cada segmento se parte en trozos cortos y se mueven anclas y manijas. */
export function warpSubpaths(subpaths: Subpath[], f: (p: Pt) => Pt): Subpath[] {
  return subpaths.map((sp) => {
    const n = segmentCount(sp);
    if (!n) return { closed: sp.closed, nodes: sp.nodes.map((a) => { const q = f(a); return { x: q.x, y: q.y, inX: 0, inY: 0, outX: 0, outY: 0 }; }) };
    const nodes: Anchor[] = [];
    for (let s = 0; s < n; s++) {
      let c = segmentPoints(sp, s);
      // Las rectas necesitan manijas propias para poder curvarse.
      const flat = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-9;
      if (flat(c[0], c[1]) && flat(c[2], c[3])) c = [c[0], mix(c[0], c[3], 1 / 3), mix(c[0], c[3], 2 / 3), c[3]];
      for (let k = 0; k < PIECES; k++) {
        const [a, b, cc, d] = slice(c, k / PIECES, (k + 1) / PIECES).map(f);
        if (!nodes.length) nodes.push({ x: a.x, y: a.y, inX: 0, inY: 0, outX: 0, outY: 0 });
        const prev = nodes[nodes.length - 1];
        prev.outX = b.x - prev.x; prev.outY = b.y - prev.y;
        nodes.push({ x: d.x, y: d.y, inX: cc.x - d.x, inY: cc.y - d.y, outX: 0, outY: 0 });
      }
    }
    if (sp.closed && nodes.length > 1) { const last = nodes.pop()!; nodes[0].inX = last.inX; nodes[0].inY = last.inY; }
    return { closed: sp.closed, nodes };
  });
}

export const envelopeResult = (env: Envelope): Subpath[] => transformSubpaths(warpSubpaths(env.source, warpFunction(env.warp, env.box)), env.m);

/** La envoltura sigue valiendo mientras nadie haya editado el resultado a mano (nodos, simplificar...). */
const checked = new WeakMap<Subpath[], { e: Envelope; ok: boolean }>();
export function envelopeOf(l: PathLayer): Envelope | null {
  const e = l.envelope;
  if (!e) return null;
  const hit = checked.get(l.subpaths);
  if (hit?.e === e) return hit.ok ? e : null;
  const ok = matches(e, l.subpaths);
  checked.set(l.subpaths, { e, ok });
  return ok ? e : null;
}

function matches(e: Envelope, subpaths: Subpath[]): boolean {
  const want = envelopeResult(e);
  if (want.length !== subpaths.length) return false;
  for (let i = 0; i < want.length; i++) {
    const a = want[i].nodes, b = subpaths[i].nodes;
    if (a.length !== b.length) return false;
    for (let j = 0; j < a.length; j++) if (Math.abs(a[j].x - b[j].x) > 0.05 || Math.abs(a[j].y - b[j].y) > 0.05) return false;
  }
  return true;
}

const paths = (doc: StudioDocument, ids: string[]) => doc.layers.filter((l): l is PathLayer => l.kind === "path" && ids.includes(l.id));

/** Pone (o cambia) la envoltura de los trazados elegidos, todos dentro de una misma caja. */
export function setEnvelope(doc: StudioDocument, ids: string[], warp: EnvelopeWarp): StudioDocument {
  const targets = paths(doc, ids);
  if (!targets.length) return doc;
  const current = targets.map(envelopeOf);
  const shared = current[0] && current.every((e) => e?.id === current[0]!.id) ? current[0] : null;
  let env: (l: PathLayer, i: number) => Envelope;
  if (shared) env = (_l, i) => ({ ...current[i]!, warp });
  else {
    const originals = targets.map((l, i) => (current[i] ? transformSubpaths(current[i]!.source, current[i]!.m) : l.subpaths));
    const boxes = targets.map((l, i) => transformSubpaths(originals[i], [1, 0, 0, 1, l.x, l.y])).map(boundsOf);
    const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
    const x1 = Math.max(...boxes.map((b) => b.x + b.width)), y1 = Math.max(...boxes.map((b) => b.y + b.height));
    const id = uid("env");
    env = (l, i) => ({ id, source: cloneSubpaths(originals[i]), box: { x: x0 - l.x, y: y0 - l.y, width: x1 - x0, height: y1 - y0 }, warp, m: [...IDENTITY] as Matrix });
  }
  const next = new Map(targets.map((l, i) => { const e = env(l, i); return [l.id, { ...l, envelope: e, subpaths: envelopeResult(e) }]; }));
  return { ...doc, layers: doc.layers.map((l) => next.get(l.id) ?? l), updatedAt: Date.now() };
}

/** Quita la envoltura: `restore` devuelve la forma original; si no, se queda deformada como trazado normal. */
export function removeEnvelope(doc: StudioDocument, ids: string[], restore: boolean): StudioDocument {
  let changed = false;
  const layers = doc.layers.map((l) => {
    if (l.kind !== "path" || !l.envelope || !ids.includes(l.id)) return l;
    changed = true;
    const e = envelopeOf(l);
    const { envelope: _drop, ...rest } = l;
    return restore && e ? { ...rest, subpaths: transformSubpaths(e.source, e.m) } : rest;
  });
  return changed ? { ...doc, layers, updatedAt: Date.now() } : doc;
}

/** Al mover, girar o escalar la capa: `m` actúa sobre las coordenadas locales ya deformadas. */
export const transformEnvelope = (e: Envelope, m: Matrix): Envelope => ({ ...e, m: multiply(m, e.m) });
