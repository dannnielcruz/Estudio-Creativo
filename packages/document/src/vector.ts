import { uid } from "./ids";
import { widthReach } from "./width";
import { gridPoint, regularGrid, resampleGrid } from "./meshgrid";
import type { Pt } from "./path";
import { updateLayer, addLayer } from "./document";
import { booleanRegions, regionToSubpaths, type BooleanOp } from "./boolean";
import { transformEnvelope } from "./envelope";
import { boundsOf, multiply, cloneSubpaths, ellipsePath, linePath, polygonPath, rectPath, starPath, transformSubpaths, type Box, type Matrix } from "./path";
import type { Artboard, Gradient, Layer, MeshPaint, Paint, PathLayer, Pattern, PatternKind, StudioDocument, Subpath } from "./types";

export type VectorShape = "rect" | "ellipse" | "polygon" | "star" | "line";
export const SHAPE_NAMES: Record<VectorShape, string> = { rect: "Rectángulo", ellipse: "Elipse", polygon: "Polígono", star: "Estrella", line: "Línea" };

export function newPathLayer(p: Partial<PathLayer> & { subpaths: Subpath[] }): PathLayer {
  return {
    id: uid("layer"), kind: "path", name: "Trazado", visible: true, locked: false, opacity: 1, blendMode: "normal",
    x: 0, y: 0, fill: "#6d5efc", stroke: null, strokeWidth: 0, dash: [], cap: "butt", join: "miter", miterLimit: 4,
    fillRule: "nonzero", groupId: null,
    ...p,
  };
}

export interface ShapeOptions { sides: number; points: number; innerRatio: number; radius: number }
export const defaultShapeOptions = (): ShapeOptions => ({ sides: 6, points: 5, innerRatio: 0.45, radius: 0 });

/** Construye una forma vectorial dentro de un cuadro w × h (los signos se normalizan fuera). */
export function buildShape(shape: VectorShape, w: number, h: number, o: Partial<ShapeOptions> = {}): Subpath[] {
  const opt = { ...defaultShapeOptions(), ...o };
  switch (shape) {
    case "rect": return rectPath(w, h, opt.radius);
    case "ellipse": return ellipsePath(w, h);
    case "polygon": return polygonPath(w, h, opt.sides);
    case "star": return starPath(w, h, opt.points, opt.innerRatio);
    case "line": return linePath(w, h);
  }
}

export function newShapeFromDrag(shape: VectorShape, x0: number, y0: number, x1: number, y1: number,
  style: Partial<PathLayer> = {}, o: Partial<ShapeOptions> = {}): PathLayer {
  const x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
  const isLine = shape === "line";
  const subpaths = isLine ? linePath(x1 - x0, y1 - y0) : buildShape(shape, w, h, o);
  return newPathLayer({
    name: SHAPE_NAMES[shape], subpaths, x: isLine ? x0 : x, y: isLine ? y0 : y,
    ...(isLine ? { fill: null, stroke: style.stroke ?? "#111111", strokeWidth: style.strokeWidth || 4, cap: "round" as const } : {}),
    ...style, ...(isLine ? { fill: null } : {}),
  });
}

// ---------- Geometría de capas ----------

export function layerBox(l: PathLayer): Box {
  const b = boundsOf(l.subpaths);
  const half = l.stroke && l.strokeWidth > 0 ? (l.strokeWidth / 2) * widthReach(l) : 0;
  return { x: l.x + b.x - half, y: l.y + b.y - half, width: b.width + half * 2, height: b.height + half * 2 };
}

/** Caja visual de cualquier capa vectorial/forma (otras capas usan su caja natural). */
export function boxOfLayer(l: Layer): Box {
  if (l.kind === "path") return layerBox(l);
  if (l.kind === "raster") return { x: l.x, y: l.y, width: l.width, height: l.height };
  if (l.kind === "shape") return { x: l.x + Math.min(0, l.width), y: l.y + Math.min(0, l.height), width: Math.abs(l.width), height: Math.abs(l.height) };
  return { x: l.x, y: l.y, width: l.fontSize * Math.max(1, l.text.length) * 0.55, height: l.fontSize * 1.2 };
}

export function unionBox(boxes: Box[]): Box {
  if (!boxes.length) return { x: 0, y: 0, width: 0, height: 0 };
  const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.width)), y1 = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** Aplica una matriz (en coordenadas de documento) a las capas indicadas. Vectores: modifica nodos; otras: solo posición/tamaño. */
export function transformLayers(doc: StudioDocument, ids: string[], m: Matrix): StudioDocument {
  const set = new Set(ids);
  const [a, b0, c0, d, e, f] = m;
  const det = Math.sqrt(Math.abs(a * d - b0 * c0));
  const layers = doc.layers.map((l): Layer => {
    if (!set.has(l.id)) return l;
    if (l.kind === "path") {
      // pasa a doc-coords, transforma y vuelve a coords locales de la capa
      const abs = transformSubpaths(l.subpaths, [1, 0, 0, 1, l.x, l.y]);
      const t = transformSubpaths(abs, m);
      const b = boundsOf(t);
      const local = multiply([1, 0, 0, 1, -b.x, -b.y], multiply(m, [1, 0, 0, 1, l.x, l.y]));
      return { ...l, x: b.x, y: b.y, subpaths: transformSubpaths(t, [1, 0, 0, 1, -b.x, -b.y]), strokeWidth: l.strokeWidth * (det || 1), ...(l.envelope ? { envelope: transformEnvelope(l.envelope, local) } : {}) };
    }
    if (l.kind === "raster") return { ...l, x: a * l.x + e, y: d * l.y + f, width: l.width * Math.abs(a), height: l.height * Math.abs(d) };
    if (l.kind === "shape") return { ...l, x: a * l.x + e, y: d * l.y + f, width: l.width * a, height: l.height * d };
    return { ...l, x: a * l.x + e, y: d * l.y + f };
  });
  return { ...doc, layers, updatedAt: Date.now() };
}

export const rotationAbout = (deg: number, cx: number, cy: number): Matrix => {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
};
export const scaleAbout = (sx: number, sy: number, cx: number, cy: number): Matrix => [sx, 0, 0, sy, cx - sx * cx, cy - sy * cy];

// ---------- Grupos ----------

/** Une capas en un grupo (comparten groupId). Devuelve el id del grupo. */
export function groupLayers(doc: StudioDocument, ids: string[]): { doc: StudioDocument; groupId: string | null } {
  if (ids.length < 2) return { doc, groupId: null };
  const groupId = uid("group");
  const set = new Set(ids);
  return { doc: { ...doc, layers: doc.layers.map((l) => (set.has(l.id) ? { ...l, groupId } : l)), updatedAt: Date.now() }, groupId };
}

export function ungroupLayers(doc: StudioDocument, ids: string[]): StudioDocument {
  const groups = new Set(doc.layers.filter((l) => ids.includes(l.id) && l.groupId).map((l) => l.groupId));
  if (!groups.size) return doc;
  return { ...doc, layers: doc.layers.map((l) => (l.groupId && groups.has(l.groupId) ? { ...l, groupId: null } : l)), updatedAt: Date.now() };
}

/** Amplía una selección para incluir a todos los miembros de sus grupos. */
export function expandGroups(doc: StudioDocument, ids: string[]): string[] {
  const groups = new Set(doc.layers.filter((l) => ids.includes(l.id) && l.groupId).map((l) => l.groupId));
  const out = new Set(ids);
  for (const l of doc.layers) if (l.groupId && groups.has(l.groupId)) out.add(l.id);
  return doc.layers.filter((l) => out.has(l.id)).map((l) => l.id);
}

// ---------- Alinear y distribuir ----------

export type AlignMode = "left" | "centerX" | "right" | "top" | "centerY" | "bottom";
export type DistributeMode = "horizontal" | "vertical";

function moveBy(doc: StudioDocument, deltas: Map<string, { dx: number; dy: number }>): StudioDocument {
  let changed = false;
  const layers = doc.layers.map((l) => {
    const d = deltas.get(l.id);
    if (!d || (!d.dx && !d.dy)) return l;
    changed = true;
    return { ...l, x: l.x + d.dx, y: l.y + d.dy } as Layer;
  });
  return changed ? { ...doc, layers, updatedAt: Date.now() } : doc;
}

/** Alinea a la selección o, con `to`, a un rectángulo (p. ej. una mesa de trabajo). */
export function alignLayers(doc: StudioDocument, ids: string[], mode: AlignMode, to?: Box): StudioDocument {
  const items = doc.layers.filter((l) => ids.includes(l.id));
  if (!items.length || (!to && items.length < 2)) return doc;
  const boxes = new Map(items.map((l) => [l.id, boxOfLayer(l)]));
  const ref = to ?? unionBox([...boxes.values()]);
  const deltas = new Map<string, { dx: number; dy: number }>();
  for (const [id, b] of boxes) {
    let dx = 0, dy = 0;
    if (mode === "left") dx = ref.x - b.x;
    else if (mode === "right") dx = ref.x + ref.width - (b.x + b.width);
    else if (mode === "centerX") dx = ref.x + ref.width / 2 - (b.x + b.width / 2);
    else if (mode === "top") dy = ref.y - b.y;
    else if (mode === "bottom") dy = ref.y + ref.height - (b.y + b.height);
    else dy = ref.y + ref.height / 2 - (b.y + b.height / 2);
    deltas.set(id, { dx, dy });
  }
  return moveBy(doc, deltas);
}

/**
 * Reparte espacios iguales entre los elementos (mínimo 3). Con `exact`, deja justo `exact.gap` px entre cada par
 * (bastan 2) y no mueve `exact.anchor` (o el primero).
 */
export function distributeLayers(doc: StudioDocument, ids: string[], mode: DistributeMode, exact?: { gap: number; anchor?: string | null }): StudioDocument {
  const items = doc.layers.filter((l) => ids.includes(l.id));
  if (items.length < (exact ? 2 : 3)) return doc;
  const horiz = mode === "horizontal";
  const boxes = items.map((l) => ({ id: l.id, b: boxOfLayer(l) }))
    .sort((p, q) => (horiz ? p.b.x - q.b.x : p.b.y - q.b.y));
  const size = (b: Box) => (horiz ? b.width : b.height);
  const start = (b: Box) => (horiz ? b.x : b.y);
  const first = boxes[0].b, last = boxes[boxes.length - 1].b;
  const total = start(last) + size(last) - start(first);
  const gap = exact ? exact.gap : (total - boxes.reduce((s, p) => s + size(p.b), 0)) / (boxes.length - 1);
  const deltas = new Map<string, { dx: number; dy: number }>();
  let pos = start(first);
  for (const p of boxes) {
    const d = pos - start(p.b);
    deltas.set(p.id, horiz ? { dx: d, dy: 0 } : { dx: 0, dy: d });
    pos += size(p.b) + gap;
  }
  const held = exact?.anchor ? deltas.get(exact.anchor) : undefined;
  if (held) { const { dx, dy } = held; for (const [id, d] of deltas) deltas.set(id, { dx: d.dx - dx, dy: d.dy - dy }); }
  return moveBy(doc, deltas);
}

// ---------- Operaciones booleanas ----------

/** Combina capas vectoriales/formas. El resultado hereda el estilo de la capa de más abajo y reemplaza a las originales. */
export function booleanLayers(doc: StudioDocument, ids: string[], op: BooleanOp): { doc: StudioDocument; layer: PathLayer | null } {
  const paths = doc.layers.filter((l): l is PathLayer => l.kind === "path" && ids.includes(l.id));
  if (paths.length < 2) return { doc, layer: null };
  const region = booleanRegions(op, paths.map((p) => ({ subpaths: p.subpaths, x: p.x, y: p.y })));
  const abs = regionToSubpaths(region);
  if (!abs.length) {
    return { doc: { ...doc, layers: doc.layers.filter((l) => !ids.includes(l.id)), updatedAt: Date.now() }, layer: null };
  }
  const b = boundsOf(abs);
  const base = paths[0];
  const layer: PathLayer = {
    ...base, id: uid("layer"), name: base.name.replace(/ \(.*\)$/, "") + ` (${OP_NAMES[op]})`,
    x: b.x, y: b.y, subpaths: transformSubpaths(abs, [1, 0, 0, 1, -b.x, -b.y]),
    fill: base.fill ?? paths.find((p) => p.fill)?.fill ?? "#6d5efc", fillRule: "evenodd", groupId: null,
  };
  const top = paths[paths.length - 1];
  const layers: Layer[] = [];
  for (const l of doc.layers) {
    if (l.id === top.id) layers.push(layer);
    else if (!ids.includes(l.id) || l.kind !== "path") layers.push(l);
  }
  return { doc: { ...doc, layers, updatedAt: Date.now() }, layer };
}
export const OP_NAMES: Record<BooleanOp, string> = { union: "unión", subtract: "resta", intersect: "intersección", exclude: "exclusión" };

/** Convierte una forma simple (rectángulo, elipse, línea de Foto) en trazado editable. */
export function shapeToPath(doc: StudioDocument, id: string): StudioDocument {
  const l = doc.layers.find((x) => x.id === id);
  if (!l || l.kind !== "shape") return doc;
  const w = Math.abs(l.width), h = Math.abs(l.height);
  const isLine = l.shape === "line";
  const path = newPathLayer({
    ...pickBase(l), id: l.id, name: l.name, x: isLine ? l.x : l.x + Math.min(0, l.width), y: isLine ? l.y : l.y + Math.min(0, l.height),
    subpaths: isLine ? linePath(l.width, l.height) : l.shape === "ellipse" ? ellipsePath(w, h) : rectPath(w, h, l.radius),
    fill: isLine ? null : l.fill, stroke: l.stroke, strokeWidth: l.strokeWidth, cap: isLine ? "round" : "butt",
  });
  return { ...doc, layers: doc.layers.map((x) => (x.id === id ? path : x)), updatedAt: Date.now() };
}
const pickBase = (l: Layer) => ({ visible: l.visible, locked: l.locked, opacity: l.opacity, blendMode: l.blendMode, groupId: l.groupId ?? null });

export function addPathLayer(doc: StudioDocument, layer: PathLayer, aboveId?: string | null): StudioDocument { return addLayer(doc, layer, aboveId); }
export function setPathStyle(doc: StudioDocument, ids: string[], patch: Partial<PathLayer>): StudioDocument {
  return ids.reduce((d, id) => (d.layers.find((l) => l.id === id)?.kind === "path" ? updateLayer<PathLayer>(d, id, patch) : d), doc);
}
export function setSubpaths(doc: StudioDocument, id: string, subpaths: Subpath[]): StudioDocument {
  return updateLayer<PathLayer>(doc, id, { subpaths: cloneSubpaths(subpaths) });
}

// ---------- Rellenos / degradados ----------

export const isGradient = (p: Paint | null | undefined): p is Gradient => !!p && typeof p === "object" && p.type !== "pattern" && p.type !== "mesh";
export const isMesh = (p: Paint | null | undefined): p is MeshPaint => !!p && typeof p === "object" && p.type === "mesh";
export const isPattern = (p: Paint | null | undefined): p is Pattern => !!p && typeof p === "object" && p.type === "pattern";

/** Color sólido que representa un relleno donde no se puede dibujar tal cual (Lottie, CSS...): el color, el del medio del degradado o el del motivo. */
export function paintFallbackColor(p: Paint): string {
  if (typeof p === "string") return p;
  if (isPattern(p)) return p.fg;
  if (isMesh(p)) return meshColorAt(p, 0.5, 0.5);
  return p.stops[Math.floor(p.stops.length / 2)]?.color ?? "#000000";
}

export function defaultPattern(kind: PatternKind = "dots", fg = "#6d5efc"): Pattern {
  return { type: "pattern", kind, fg, bg: "#ffffff", size: 24, angle: 0 };
}

/** Piezas de una baldosa de motivo (en px de la baldosa), compartidas por Canvas y SVG. */
export type PatternShape = { t: "rect"; x: number; y: number; w: number; h: number } | { t: "circle"; cx: number; cy: number; r: number } | { t: "path"; d: string };
export function patternShapes(kind: PatternKind, s: number): PatternShape[] {
  const f = (n: number) => Math.round(n * 100) / 100;
  switch (kind) {
    case "dots": return [{ t: "circle", cx: s / 2, cy: s / 2, r: f(s * 0.2) }];
    case "stripes": return [{ t: "rect", x: 0, y: 0, w: s / 2, h: s }];
    case "grid": return [{ t: "rect", x: 0, y: 0, w: s, h: f(Math.max(1, s * 0.1)) }, { t: "rect", x: 0, y: 0, w: f(Math.max(1, s * 0.1)), h: s }];
    case "checker": return [{ t: "rect", x: 0, y: 0, w: s / 2, h: s / 2 }, { t: "rect", x: s / 2, y: s / 2, w: s / 2, h: s / 2 }];
    case "diamonds": return [{ t: "path", d: `M${s / 2} ${f(s * 0.1)}L${f(s * 0.9)} ${s / 2}L${s / 2} ${f(s * 0.9)}L${f(s * 0.1)} ${s / 2}Z` }];
    case "zigzag": return [{ t: "path", d: `M0 ${f(s * 0.5)}L${f(s * 0.25)} ${f(s * 0.2)}L${s / 2} ${f(s * 0.5)}L${f(s * 0.75)} ${f(s * 0.2)}L${s} ${f(s * 0.5)}L${s} ${f(s * 0.7)}L${f(s * 0.75)} ${f(s * 0.4)}L${s / 2} ${f(s * 0.7)}L${f(s * 0.25)} ${f(s * 0.4)}L0 ${f(s * 0.7)}Z` }];
  }
}

const hexRgb = (c: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim()); if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, (x) => x + x) : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
/** Color de una parada separado de su opacidad. La opacidad viaja dentro del color (`#rrggbbaa`): sin ella, 1. */
export function colorAlpha(c: string): { color: string; alpha: number } {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})$/i.exec(c.trim());
  return m ? { color: `#${m[1]}`, alpha: parseInt(m[2], 16) / 255 } : { color: c, alpha: 1 };
}
/** `#rrggbb`, o `#rrggbbaa` si hay transparencia. */
export function withStopAlpha(c: string, alpha: number): string {
  const { color } = colorAlpha(c);
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
  return a === 255 || !/^#[0-9a-f]{6}$/i.test(color) ? color : color + a.toString(16).padStart(2, "0");
}
export const hasStopAlpha = (p: Paint | null | undefined): boolean => isGradient(p) && p.stops.some((s) => colorAlpha(s.color).alpha < 1);

/** Color del degradado en la posición t (0..1), interpolando paradas hexadecimales; si no se pueden interpolar, la parada más cercana. */
export function gradientColorAt(g: Gradient, t: number): string {
  const st = [...g.stops].sort((a, b) => a.offset - b.offset);
  if (t <= st[0].offset) return st[0].color;
  if (t >= st[st.length - 1].offset) return st[st.length - 1].color;
  for (let i = 1; i < st.length; i++) if (t <= st[i].offset) {
    const a = st[i - 1], b = st[i], k = (t - a.offset) / (b.offset - a.offset || 1), x = colorAlpha(a.color), y = colorAlpha(b.color), ca = hexRgb(x.color), cb = hexRgb(y.color);
    if (!ca || !cb) return k < 0.5 ? a.color : b.color;
    const m = ca.map((v, j) => Math.round(v + (cb[j] - v) * k));
    return withStopAlpha(`#${m.map((v) => v.toString(16).padStart(2, "0")).join("")}`, x.alpha + (y.alpha - x.alpha) * k);
  }
  return st[st.length - 1].color;
}

export function defaultGradient(color = "#6d5efc", type: Gradient["type"] = "linear"): Gradient {
  return { type, angle: 90, stops: [{ offset: 0, color }, { offset: 1, color: "#ff6bb5" }] };
}

/** Puntos de un degradado dentro de una caja (para Canvas y SVG). */
export function gradientGeometry(g: Gradient, box: Box): { x1: number; y1: number; x2: number; y2: number } | { cx: number; cy: number; r: number } | { cx: number; cy: number; start: number } {
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  if (g.type === "conic") return { cx, cy, start: (g.angle * Math.PI) / 180 };
  const k = g.scale ?? 1;
  if (g.type === "radial") return { cx, cy, r: Math.max(1, Math.hypot(box.width, box.height) / 2) * k };
  const a = (g.angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
  const half = ((Math.abs(box.width * dx) + Math.abs(box.height * dy)) / 2 || 1) * k;
  return { x1: cx - dx * half, y1: cy - dy * half, x2: cx + dx * half, y2: cy + dy * half };
}

// ---------- Mallas de degradado ----------

export function defaultMesh(base = "#6d5efc", cols = 2, rows = 2): MeshPaint {
  const colors = regularGrid(cols, rows).map((p) => (Math.abs(p.x - 0.5) < 0.26 && Math.abs(p.y - 0.5) < 0.26 ? "#ff6bb5" : base));
  return { type: "mesh", cols, rows, colors, points: regularGrid(cols, rows) };
}

/** Color de la malla en la celda (i, j) con posición local (a, b) de 0..1: mezcla bilineal de las 4 esquinas. */
export function meshCellColor(m: MeshPaint, i: number, j: number, a: number, b: number): [number, number, number, number] {
  const corner = (x: number, y: number) => { const { color, alpha } = colorAlpha(m.colors[y * (m.cols + 1) + x]); return [...(hexRgb(color) ?? [0, 0, 0]), alpha]; };
  const tl = corner(i, j), tr = corner(i + 1, j), bl = corner(i, j + 1), br = corner(i + 1, j + 1);
  return tl.map((v, k) => (v + (tr[k] - v) * a) * (1 - b) + (bl[k] + (br[k] - bl[k]) * a) * b) as [number, number, number, number];
}
const rgbaHex = ([r, g, b, a]: number[]) => withStopAlpha(`#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`, a);
export function meshColorAt(m: MeshPaint, u: number, v: number): string {
  const i = Math.min(m.cols - 1, Math.floor(u * m.cols)), j = Math.min(m.rows - 1, Math.floor(v * m.rows));
  return rgbaHex(meshCellColor(m, i, j, u * m.cols - i, v * m.rows - j));
}

/** La malla troceada en cuadriláteros de color liso (coordenadas 0..1), para dibujar y exportar. */
export function meshQuads(m: MeshPaint, steps = 12): { pts: Pt[]; rgba: [number, number, number, number] }[] {
  const out: { pts: Pt[]; rgba: [number, number, number, number] }[] = [];
  for (let j = 0; j < m.rows; j++) for (let i = 0; i < m.cols; i++) {
    const at = (a: number, b: number) => gridPoint(m.points, m.cols, m.rows, (i + a / steps) / m.cols, (j + b / steps) / m.rows);
    for (let b = 0; b < steps; b++) for (let a = 0; a < steps; a++) {
      out.push({ pts: [at(a, b), at(a + 1, b), at(a + 1, b + 1), at(a, b + 1)], rgba: meshCellColor(m, i, j, (a + 0.5) / steps, (b + 0.5) / steps) });
    }
  }
  return out;
}

/** Cambia las divisiones conservando forma y colores. */
export function resizeMesh(m: MeshPaint, cols: number, rows: number): MeshPaint {
  return { type: "mesh", cols, rows, points: resampleGrid(m.points, m.cols, m.rows, cols, rows), colors: regularGrid(cols, rows).map((p) => meshColorAt(m, p.x, p.y)) };
}

// ---------- Mesas de trabajo ----------

export function addArtboard(doc: StudioDocument, rect: Omit<Artboard, "id" | "name"> & { name?: string }): { doc: StudioDocument; artboard: Artboard } {
  const artboard: Artboard = {
    id: uid("ab"), name: rect.name ?? `Mesa ${doc.artboards.length + 1}`,
    x: Math.round(rect.x), y: Math.round(rect.y), width: Math.max(1, Math.round(rect.width)), height: Math.max(1, Math.round(rect.height)),
  };
  return { doc: { ...doc, artboards: [...doc.artboards, artboard], updatedAt: Date.now() }, artboard };
}
export function updateArtboard(doc: StudioDocument, id: string, patch: Partial<Omit<Artboard, "id">>): StudioDocument {
  return { ...doc, artboards: doc.artboards.map((a) => (a.id === id ? { ...a, ...patch } : a)), updatedAt: Date.now() };
}
/** Elimina una mesa; siempre queda al menos una. */
export function removeArtboard(doc: StudioDocument, id: string): StudioDocument {
  if (doc.artboards.length <= 1) return doc;
  return { ...doc, artboards: doc.artboards.filter((a) => a.id !== id), updatedAt: Date.now() };
}
export function artboardBounds(doc: StudioDocument): Box {
  return unionBox([{ x: 0, y: 0, width: doc.width, height: doc.height }, ...doc.artboards]);
}
