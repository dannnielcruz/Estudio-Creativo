import { anchor, flattenSubpath, type Pt } from "./path";
import type { LineCap, LineJoin, PathLayer, Subpath, WidthPoint } from "./types";

/**
 * Trazo de ancho variable (ADR 0132). Cada punto de ancho fija cuánto mide el trazo a la izquierda y a la derecha
 * en una posición del trazado (0..1 de su longitud), como múltiplo de medio grosor. El lienzo, el SVG, el PDF y el
 * EPS dibujan el mismo contorno relleno.
 */

export const MAX_WIDTH_POINTS = 200;
export const MAX_WIDTH_FACTOR = 20;

export const WIDTH_PRESETS: { id: string; name: string; points: [t: number, w: number][] }[] = [
  { id: "end", name: "Afinar al final", points: [[0, 1], [1, 0]] },
  { id: "start", name: "Afinar al inicio", points: [[0, 0], [1, 1]] },
  { id: "both", name: "Afinar ambas puntas", points: [[0, 0], [0.5, 1], [1, 0]] },
  { id: "bulb", name: "Abultado al centro", points: [[0, 0.4], [0.5, 1.8], [1, 0.4]] },
  { id: "brush", name: "Golpe de pincel", points: [[0, 0.2], [0.15, 1.5], [0.6, 0.9], [1, 0]] },
  { id: "calli", name: "Caligráfico", points: [[0, 0.25], [0.25, 1.5], [0.5, 0.25], [0.75, 1.5], [1, 0.25]] },
];

export const presetWidths = (id: string): WidthPoint[] | undefined =>
  WIDTH_PRESETS.find((p) => p.id === id)?.points.map(([t, w]) => ({ t, l: w, r: w }));

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Ordena, acota y limita. Sin puntos devuelve undefined (trazo uniforme). */
export function normalizeWidths(points: WidthPoint[] | undefined): WidthPoint[] | undefined {
  if (!points?.length) return undefined;
  return points.slice(0, MAX_WIDTH_POINTS)
    .map((p) => ({ t: clamp(p.t, 0, 1), l: clamp(p.l, 0, MAX_WIDTH_FACTOR), r: clamp(p.r, 0, MAX_WIDTH_FACTOR) }))
    .sort((a, b) => a.t - b.t);
}

export const reverseWidths = (w: WidthPoint[]): WidthPoint[] => w.map((p) => ({ t: 1 - p.t, l: p.l, r: p.r })).reverse();

/** Curva suave que pasa por los puntos sin pasarse (cúbica monótona de Fritsch–Carlson). Con dos puntos es una recta. */
function curve(xs: number[], ys: number[]): (x: number) => number {
  const n = xs.length;
  if (n === 1) return () => ys[0];
  const d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / Math.max(1e-9, x - xs[i]));
  const m = ys.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = Math.max(1e-9, xs[i + 1] - xs[i]), u = (x - xs[i]) / h, u2 = u * u, u3 = u2 * u;
    return ys[i] * (2 * u3 - 3 * u2 + 1) + m[i] * h * (u3 - 2 * u2 + u) + ys[i + 1] * (-2 * u3 + 3 * u2) + m[i + 1] * h * (u3 - u2);
  };
}

/** Factores (izquierdo, derecho) en cualquier posición del trazado. */
export function widthFunction(points: WidthPoint[]): (t: number) => { l: number; r: number } {
  const p = normalizeWidths(points) ?? [{ t: 0, l: 1, r: 1 }];
  const xs = p.map((q) => q.t), l = curve(xs, p.map((q) => q.l)), r = curve(xs, p.map((q) => q.r));
  return (t) => ({ l: Math.max(0, l(t)), r: Math.max(0, r(t)) });
}

/** Cuánto sobresale como mucho respecto a medio grosor (1 = trazo normal). */
export const widthReach = (l: Pick<PathLayer, "widths">): number => (l.widths?.length ? Math.max(...l.widths.map((p) => Math.max(p.l, p.r))) : 1);

// ---------- Geometría del trazado por longitud ----------

interface Sample { x: number; y: number; d: number }

function polyline(sp: Subpath): Sample[] {
  const pts = flattenSubpath(sp, 0.1);
  if (sp.closed && pts.length > 1) pts.push(pts[0]);
  const out: Sample[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    const len = prev ? Math.hypot(p.x - prev.x, p.y - prev.y) : 0;
    if (prev && len < 1e-7) continue;
    out.push({ x: p.x, y: p.y, d: prev ? prev.d + len : 0 });
  }
  return out;
}

/** Puntos a las distancias pedidas (ordenadas) sobre la polilínea. */
function sampleAt(line: Sample[], distances: number[]): Sample[] {
  let i = 0;
  return distances.map((d) => {
    while (i < line.length - 2 && line[i + 1].d < d) i++;
    const a = line[i], b = line[i + 1];
    const u = clamp((d - a.d) / (b.d - a.d || 1), 0, 1);
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, d };
  });
}

/** Posición y normal (hacia la «izquierda» del sentido del trazado) en la fracción `t` de un subtrazado. */
export function pointOnPath(sp: Subpath, t: number): { x: number; y: number; nx: number; ny: number } | null {
  const line = polyline(sp);
  if (line.length < 2) return null;
  const d = clamp(t, 0, 1) * line[line.length - 1].d;
  let i = 0;
  while (i < line.length - 2 && line[i + 1].d < d) i++;
  const a = line[i], b = line[i + 1], len = b.d - a.d || 1, u = clamp((d - a.d) / len, 0, 1);
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, nx: -(b.y - a.y) / len, ny: (b.x - a.x) / len };
}

/** Punto del subtrazado más cercano a (x, y): fracción de longitud, distancia y distancia con signo (+ = izquierda). */
export function locateOnPath(sp: Subpath, x: number, y: number): { t: number; dist: number; offset: number } | null {
  const line = polyline(sp);
  if (line.length < 2) return null;
  const total = line[line.length - 1].d;
  let best: { t: number; dist: number; offset: number } | null = null;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1], dx = b.x - a.x, dy = b.y - a.y, len = b.d - a.d || 1;
    const u = clamp(((x - a.x) * dx + (y - a.y) * dy) / (len * len), 0, 1);
    const dist = Math.hypot(x - a.x - dx * u, y - a.y - dy * u);
    if (!best || dist < best.dist) best = { t: (a.d + u * len) / total, dist, offset: ((x - a.x) * -dy + (y - a.y) * dx) / len };
  }
  return best;
}

// ---------- Contorno ----------

export interface VariableStroke { width: number; widths: WidthPoint[]; cap: LineCap; join: LineJoin; miterLimit: number; dash?: number[]; /** sin anillos: cada pieza es un polígono suelto (para fundirlas) */ pieces?: boolean }

interface W extends Sample { hl: number; hr: number }

const ring = (pts: Pt[]): Subpath => ({ closed: true, nodes: pts.map((p) => anchor(p.x, p.y)) });
/** Todas las piezas giran en el mismo sentido: con relleno «nonzero» el solape suma y no deja huecos. */
function piece(pts: Pt[]): Subpath {
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a.x * b.y - b.x * a.y; }
  return ring(area > 0 ? pts.slice().reverse() : pts);
}

/** Arco alrededor de `c`, de `from` girando `sweep` radianes, con el radio pasando de r0 a r1. */
function arc(c: Pt, from: number, sweep: number, r0: number, r1: number): Pt[] {
  const n = Math.max(2, Math.ceil((Math.abs(sweep) / Math.PI) * Math.max(8, Math.min(48, Math.sqrt(Math.max(r0, r1)) * 6))));
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n, a = from + sweep * u, r = r0 + (r1 - r0) * u;
    return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
  });
}

const CORNER = Math.cos((30 * Math.PI) / 180);

function outlineRun(pts: W[], closed: boolean, s: VariableStroke, out: Subpath[]) {
  const n = pts.length - 1; // segmentos
  if (n < 1) return;
  const dir = pts.slice(0, n).map((p, i) => {
    const q = pts[i + 1], len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    return { x: (q.x - p.x) / len, y: (q.y - p.y) / len };
  });
  const side = (p: W, nx: number, ny: number) => ({ l: { x: p.x + nx * p.hl, y: p.y + ny * p.hl }, r: { x: p.x - nx * p.hr, y: p.y - ny * p.hr } });
  const flat = (i: number, seg: number) => side(pts[i], -dir[seg].y, dir[seg].x);
  /** Borde compartido por dos segmentos suaves (bisectriz); null si ahí hay que cortar y poner una unión. */
  const shared = (i: number, a: number, b: number): { l: Pt; r: Pt } | null => {
    const u = dir[a], v = dir[b], dot = u.x * v.x + u.y * v.y;
    if (dot < CORNER) return null;
    const bx = -u.y - v.y, by = u.x + v.x, bl = Math.hypot(bx, by) || 1, k = 1 / Math.sqrt((1 + dot) / 2);
    const e = side(pts[i], (bx / bl) * k, (by / bl) * k);
    // si algún borde retrocede (el ancho supera el radio de la curva) se corta, para no dejar lazos huecos
    const before = flat(i - 1 < 0 ? n - 1 : i - 1, a), after = flat((i + 1) % (n + 1), b);
    const ahead = (p: Pt, q: Pt, d: Pt) => (q.x - p.x) * d.x + (q.y - p.y) * d.y >= -1e-9;
    return ahead(before.l, e.l, u) && ahead(before.r, e.r, u) && ahead(e.l, after.l, v) && ahead(e.r, after.r, v) ? e : null;
  };
  const joinAt = (i: number, a: number, b: number) => {
    const u = dir[a], v = dir[b], p = pts[i], cross = u.x * v.y - u.y * v.x, dot = u.x * v.x + u.y * v.y;
    if (Math.abs(cross) < 1e-9 && dot > 0) return;
    const sharp = dot < CORNER;
    const kind: LineJoin = sharp ? s.join : "round";
    const left = cross < 0, h = left ? p.hl : p.hr;
    if (h <= 0) return;
    const sg = left ? 1 : -1;
    const a0 = Math.atan2(u.x * sg, -u.y * sg), a1 = Math.atan2(v.x * sg, -v.y * sg);
    let sweep = a1 - a0;
    while (sweep > Math.PI) sweep -= 2 * Math.PI;
    while (sweep < -Math.PI) sweep += 2 * Math.PI;
    if (Math.abs(cross) < 1e-9) sweep = -Math.PI * sg; // media vuelta
    const from = { x: p.x + Math.cos(a0) * h, y: p.y + Math.sin(a0) * h }, to = { x: p.x + Math.cos(a1) * h, y: p.y + Math.sin(a1) * h };
    if (kind === "round") { out.push(piece([p, ...arc(p, a0, sweep, h, h)])); return; }
    const k = 1 / Math.max(1e-6, Math.cos(sweep / 2));
    if (kind === "miter" && k <= s.miterLimit) {
      const am = a0 + sweep / 2;
      out.push(piece([p, from, { x: p.x + Math.cos(am) * h * k, y: p.y + Math.sin(am) * h * k }, to]));
    } else out.push(piece([p, from, to]));
  };

  const edges: ({ l: Pt; r: Pt } | null)[] = [];
  for (let i = 1; i < n; i++) edges[i] = shared(i, i - 1, i);
  const seam = closed ? shared(0, n - 1, 0) : null;
  if (!s.pieces && closed && seam && edges.slice(1).every(Boolean)) {
    // anillo sin cortes: dos contornos, uno por lado
    const all = [seam, ...(edges.slice(1) as { l: Pt; r: Pt }[])];
    out.push(ring(all.map((e) => e.l)), ring(all.map((e) => e.r).reverse()));
    return;
  }
  let left: Pt[] = [], right: Pt[] = [];
  for (let i = 0; i < n; i++) {
    if (!left.length) { const e = (i === 0 ? seam : null) ?? flat(i, i); left.push(e.l); right.push(e.r); }
    const next = i + 1 < n ? edges[i + 1] : closed ? seam : null;
    const e = next ?? flat(i + 1, i);
    left.push(e.l); right.push(e.r);
    if (!next || i === n - 1) {
      out.push(ring([...left, ...right.reverse()]));
      left = []; right = [];
      if (!next && (i + 1 < n || closed)) joinAt(i + 1 < n ? i + 1 : 0, i, (i + 1) % n);
    }
  }
  if (closed) return;
  if (s.cap === "butt") return;
  for (const [i, seg, back] of [[0, 0, true], [n, n - 1, false]] as const) {
    const p = pts[i], u = dir[seg], fwd = back ? -1 : 1;
    if (p.hl <= 0 && p.hr <= 0) continue;
    const l = flat(i, seg);
    if (s.cap === "square") {
      const e = (p.hl + p.hr) / 2, off = { x: u.x * e * fwd, y: u.y * e * fwd };
      out.push(piece([l.l, { x: l.l.x + off.x, y: l.l.y + off.y }, { x: l.r.x + off.x, y: l.r.y + off.y }, l.r]));
    } else {
      const aL = Math.atan2(u.x, -u.y);
      out.push(piece(arc(p, aL, back ? Math.PI : -Math.PI, p.hl, p.hr)));
    }
  }
}

/** Contorno relleno (regla «nonzero») del trazo de ancho variable, en las coordenadas de los subtrazados. */
export function variableOutline(subpaths: Subpath[], s: VariableStroke): Subpath[] {
  const out: Subpath[] = [];
  if (s.width <= 0) return out;
  const f = widthFunction(s.widths);
  const stops = (normalizeWidths(s.widths) ?? []).map((p) => p.t);
  const dash = (s.dash ?? []).some((d) => d > 0) ? (s.dash!.length % 2 ? [...s.dash!, ...s.dash!] : s.dash!) : null;
  for (const sp of subpaths) {
    const line = polyline(sp);
    if (line.length < 2) continue;
    const total = line[line.length - 1].d;
    const step = Math.max(0.75, Math.min(6, total / 400));
    const marks = [...line.map((p) => p.d), ...stops.map((t) => t * total)];
    for (let d = step; d < total; d += step) marks.push(d);
    marks.sort((a, b) => a - b);
    const run = (from: number, to: number, closed: boolean) => {
      const ds = [from, ...marks.filter((d) => d > from + 1e-6 && d < to - 1e-6), to].filter((d, i, a) => !i || d - a[i - 1] > 1e-6);
      const pts: W[] = sampleAt(line, ds).map((p) => { const w = f(p.d / total); return { ...p, hl: (s.width / 2) * w.l, hr: (s.width / 2) * w.r }; });
      outlineRun(pts, closed, s, out);
    };
    if (!dash) { run(0, total, sp.closed); continue; }
    let d = 0, k = 0, guard = 0;
    while (d < total && guard++ < 5000) {
      const len = dash[k % dash.length];
      if (k % 2 === 0) run(d, Math.min(total, d + Math.max(0.01, len)), false);
      d += Math.max(k % 2 === 0 ? 0.01 : 0, len); k++;
    }
  }
  return out;
}

/** Contorno de una capa con ancho variable, o null si su trazo es uniforme (o no tiene, o usa pincel de arte). */
export function layerStrokeOutline(l: Pick<PathLayer, "subpaths" | "stroke" | "strokeWidth" | "widths" | "cap" | "join" | "miterLimit" | "dash" | "brush">): Subpath[] | null {
  if (!l.widths?.length || !l.stroke || l.strokeWidth <= 0 || l.brush) return null;
  return variableOutline(l.subpaths, { width: l.strokeWidth, widths: l.widths, cap: l.cap, join: l.join, miterLimit: l.miterLimit, dash: l.dash });
}

// ---------- Presión del lápiz ----------

export interface PressurePoint { x: number; y: number; pressure: number }

/** Convierte la presión de un trazo a mano en puntos de ancho: media presión ≈ el grosor elegido. */
export function widthsFromPressure(points: PressurePoint[], tolerance = 0.08): WidthPoint[] | undefined {
  if (points.length < 2) return undefined;
  const d = [0];
  for (let i = 1; i < points.length; i++) d.push(d[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  const total = d[d.length - 1];
  if (total <= 0) return undefined;
  const raw = points.map((p) => clamp(p.pressure * 2, 0.1, 2));
  const smooth = raw.map((_, i) => { const from = Math.max(0, i - 2), to = Math.min(raw.length, i + 3); return raw.slice(from, to).reduce((a, b) => a + b, 0) / (to - from); });
  let tol = tolerance;
  for (;;) {
    const keep = new Set([0, smooth.length - 1]);
    const split = (a: number, b: number) => {
      let worst = 0, at = -1;
      for (let i = a + 1; i < b; i++) {
        const u = (d[i] - d[a]) / (d[b] - d[a] || 1), err = Math.abs(smooth[i] - (smooth[a] + (smooth[b] - smooth[a]) * u));
        if (err > worst) { worst = err; at = i; }
      }
      if (worst > tol && at > 0) { keep.add(at); split(a, at); split(at, b); }
    };
    split(0, smooth.length - 1);
    if (keep.size <= 32) return [...keep].sort((a, b) => a - b).map((i) => { const w = Math.round(smooth[i] * 100) / 100; return { t: Math.round((d[i] / total) * 1000) / 1000, l: w, r: w }; });
    tol *= 1.5;
  }
}
