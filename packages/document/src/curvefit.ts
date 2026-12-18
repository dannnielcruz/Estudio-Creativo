import type { Anchor, Subpath } from "./types";
import { anchor, type Pt } from "./path";

/**
 * Ajuste de curvas Bézier a una polilínea cerrada (algoritmo de Schneider, «An Algorithm for Automatically
 * Fitting Digitized Curves»). Sirve para que los booleanos de Vector devuelvan curvas y no miles de segmentos:
 * el multipolígono del recorte se parte en esquinas, tramos rectos y tramos curvos, y cada tramo curvo se ajusta
 * con el menor número de cúbicas que quede a `tol` de los puntos.
 */

const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
const len = (a: Pt) => Math.hypot(a.x, a.y);
const norm = (a: Pt): Pt => {
  const l = len(a);
  return l < 1e-12 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
};

type Bez = [Pt, Pt, Pt, Pt];
const bezAt = (b: Bez, t: number): Pt => {
  const s = 1 - t;
  const k = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
  return {
    x: k[0] * b[0].x + k[1] * b[1].x + k[2] * b[2].x + k[3] * b[3].x,
    y: k[0] * b[0].y + k[1] * b[1].y + k[2] * b[2].y + k[3] * b[3].y,
  };
};
const bezD1 = (b: Bez, t: number): Pt => {
  const s = 1 - t;
  return add(add(mul(sub(b[1], b[0]), 3 * s * s), mul(sub(b[2], b[1]), 6 * s * t)), mul(sub(b[3], b[2]), 3 * t * t));
};
const bezD2 = (b: Bez, t: number): Pt =>
  add(mul(add(sub(b[2], mul(b[1], 2)), b[0]), 6 * (1 - t)), mul(add(sub(b[3], mul(b[2], 2)), b[1]), 6 * t));

function chordParams(pts: Pt[]): number[] {
  const u = [0];
  for (let i = 1; i < pts.length; i++) u.push(u[i - 1] + len(sub(pts[i], pts[i - 1])));
  const total = u[u.length - 1] || 1;
  return u.map((x) => x / total);
}

function generateBezier(pts: Pt[], u: number[], t1: Pt, t2: Pt): Bez {
  const first = pts[0],
    last = pts[pts.length - 1];
  let c00 = 0,
    c01 = 0,
    c11 = 0,
    x0 = 0,
    x1 = 0;
  for (let i = 0; i < pts.length; i++) {
    const t = u[i],
      s = 1 - t;
    const b0 = s * s * s,
      b1 = 3 * s * s * t,
      b2 = 3 * s * t * t,
      b3 = t * t * t;
    const a1 = mul(t1, b1),
      a2 = mul(t2, b2);
    c00 += dot(a1, a1);
    c01 += dot(a1, a2);
    c11 += dot(a2, a2);
    const tmp = sub(pts[i], add(mul(first, b0 + b1), mul(last, b2 + b3)));
    x0 += dot(a1, tmp);
    x1 += dot(a2, tmp);
  }
  const det = c00 * c11 - c01 * c01;
  const alpha1 = Math.abs(det) > 1e-12 ? (x0 * c11 - x1 * c01) / det : 0;
  const alpha2 = Math.abs(det) > 1e-12 ? (c00 * x1 - c01 * x0) / det : 0;
  const seg = len(sub(last, first)),
    eps = 1e-6 * seg;
  if (alpha1 < eps || alpha2 < eps) {
    const d = seg / 3;
    return [first, add(first, mul(t1, d)), add(last, mul(t2, d)), last];
  }
  return [first, add(first, mul(t1, alpha1)), add(last, mul(t2, alpha2)), last];
}

function reparam(b: Bez, pts: Pt[], u: number[]): number[] {
  return u.map((t, i) => {
    const d = sub(bezAt(b, t), pts[i]),
      d1 = bezD1(b, t),
      d2 = bezD2(b, t);
    const num = dot(d, d1),
      den = dot(d1, d1) + dot(d, d2);
    return Math.abs(den) < 1e-12 ? t : Math.min(1, Math.max(0, t - num / den));
  });
}

function maxError(b: Bez, pts: Pt[], u: number[]): { err: number; at: number } {
  let err = 0,
    at = Math.floor(pts.length / 2);
  for (let i = 1; i < pts.length - 1; i++) {
    const d = sub(bezAt(b, u[i]), pts[i]);
    const e = dot(d, d);
    if (e >= err) {
      err = e;
      at = i;
    }
  }
  return { err, at };
}

function fitCubic(pts: Pt[], t1: Pt, t2: Pt, tol: number, out: Bez[]) {
  if (pts.length === 2) {
    const d = len(sub(pts[1], pts[0])) / 3;
    out.push([pts[0], add(pts[0], mul(t1, d)), add(pts[1], mul(t2, d)), pts[1]]);
    return;
  }
  let u = chordParams(pts);
  let b = generateBezier(pts, u, t1, t2);
  let { err, at } = maxError(b, pts, u);
  if (err < tol * tol) {
    out.push(b);
    return;
  }
  if (err < tol * tol * 16) {
    for (let i = 0; i < 6; i++) {
      u = reparam(b, pts, u);
      b = generateBezier(pts, u, t1, t2);
      ({ err, at } = maxError(b, pts, u));
      if (err < tol * tol) {
        out.push(b);
        return;
      }
    }
  }
  at = Math.min(pts.length - 2, Math.max(1, at));
  let tc = norm(sub(pts[at - 1], pts[at + 1]));
  if (tc.x === 0 && tc.y === 0) tc = norm({ x: -(pts[at + 1].y - pts[at - 1].y), y: pts[at + 1].x - pts[at - 1].x });
  fitCubic(pts.slice(0, at + 1), t1, tc, tol, out);
  fitCubic(pts.slice(at), mul(tc, -1), t2, tol, out);
}

const turn = (a: Pt, b: Pt, c: Pt): number => {
  const u = norm(sub(b, a)),
    v = norm(sub(c, b));
  return Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) * (180 / Math.PI);
};

/** Ajusta un anillo cerrado (sin repetir el primer punto) a nodos Bézier. Con pocos puntos o sin curvas devuelve la polilínea. */
export function fitRing(ring: Pt[], tol = 0.4, cornerDeg = 32, jumpCuts = true): Subpath {
  const n = ring.length;
  const poly = (): Subpath => ({ closed: true, nodes: ring.map((p) => anchor(p.x, p.y)) });
  if (n < 8) return poly();
  const at = (i: number) => ring[((i % n) + n) % n];
  const edge = (i: number) => len(sub(at(i + 1), at(i)));
  // Puntos de corte: esquinas reales y cambios bruscos de longitud de arista (recta ↔ curva).
  const cut: { i: number; corner: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const corner = turn(at(i - 1), at(i), at(i + 1)) > cornerDeg;
    const a = edge(i - 1),
      b = edge(i);
    const jump = jumpCuts && Math.max(a, b) > 3 * Math.min(a, b) && Math.max(a, b) > tol * 6;
    if (corner || jump) cut.push({ i, corner });
  }
  if (!cut.length) cut.push({ i: 0, corner: false });
  if (cut.length === 1) cut.push({ i: (cut[0].i + (n >> 1)) % n, corner: false }); // un lazo completo no se ajusta con un solo tramo
  const beziers: Bez[] = [];
  const m = cut.length;
  for (let k = 0; k < m; k++) {
    const s = cut[k],
      e = cut[(k + 1) % m];
    let count = (((e.i - s.i) % n) + n) % n;
    if (count === 0) count = n;
    const pts: Pt[] = [];
    for (let j = 0; j <= count; j++) pts.push(at(s.i + j));
    const tan = (i: number, corner: boolean, dir: 1 | -1): Pt =>
      corner ? norm(sub(at(i + dir), at(i))) : mul(norm(sub(at(i + 1), at(i - 1))), dir);
    const t1 = tan(s.i, s.corner, 1),
      t2 = tan(e.i, e.corner, -1);
    const chord = len(sub(pts[pts.length - 1], pts[0]));
    const straight =
      pts.length === 2 ||
      (chord > tol &&
        pts.every(
          (p) =>
            Math.abs((pts[pts.length - 1].x - pts[0].x) * (pts[0].y - p.y) - (pts[0].x - p.x) * (pts[pts.length - 1].y - pts[0].y)) /
              chord <
            tol * 0.5,
        ));
    if (straight) beziers.push([pts[0], pts[0], pts[pts.length - 1], pts[pts.length - 1]]);
    else fitCubic(pts, t1, t2, tol, beziers);
  }
  const nodes: Anchor[] = [];
  for (const b of beziers) {
    if (!nodes.length) nodes.push(anchor(b[0].x, b[0].y));
    const cur = nodes[nodes.length - 1];
    cur.outX = b[1].x - b[0].x;
    cur.outY = b[1].y - b[0].y;
    nodes.push(anchor(b[3].x, b[3].y, b[2].x - b[3].x, b[2].y - b[3].y));
  }
  const last = nodes.pop()!;
  nodes[0].inX = last.inX;
  nodes[0].inY = last.inY;
  return nodes.length >= 3 ? { closed: true, nodes } : poly();
}

/** Ajusta una línea libre (puntos de un trazo a mano) a nodos Bézier. `tol` en las mismas unidades que los puntos. Con 2 puntos devuelve un segmento recto. */
export function fitOpen(raw: Pt[], tol = 1.5): Subpath {
  const pts: Pt[] = [];
  for (const p of raw) if (!pts.length || len(sub(p, pts[pts.length - 1])) > 1e-6) pts.push(p);
  if (pts.length < 3) return { closed: false, nodes: pts.map((p) => anchor(p.x, p.y)) };
  const k = Math.min(3, pts.length - 1);
  const t1 = norm(sub(pts[k], pts[0])), t2 = norm(sub(pts[pts.length - 1 - k], pts[pts.length - 1]));
  const beziers: Bez[] = [];
  fitCubic(pts, t1, t2, tol, beziers);
  const nodes: Anchor[] = [];
  for (const b of beziers) {
    if (!nodes.length) nodes.push(anchor(b[0].x, b[0].y));
    const cur = nodes[nodes.length - 1];
    cur.outX = b[1].x - b[0].x; cur.outY = b[1].y - b[0].y;
    nodes.push(anchor(b[3].x, b[3].y, b[2].x - b[3].x, b[2].y - b[3].y));
  }
  return { closed: false, nodes };
}
