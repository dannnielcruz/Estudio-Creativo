import type { Anchor, Subpath } from "./types";

export interface Pt { x: number; y: number }
export interface Box { x: number; y: number; width: number; height: number }
/** Matriz afín [a, b, c, d, e, f] como en SVG/Canvas. */
export type Matrix = [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export const anchor = (x: number, y: number, inX = 0, inY = 0, outX = 0, outY = 0): Anchor => ({ x, y, inX, inY, outX, outY });
export const hasHandles = (a: Anchor) => a.inX !== 0 || a.inY !== 0 || a.outX !== 0 || a.outY !== 0;
const KAPPA = 0.5522847498307936;

export function fmt(n: number): string {
  const r = Math.round(n * 1000) / 1000;
  return Object.is(r, -0) ? "0" : String(r);
}

// ---------- Formas primitivas (coordenadas locales, esquina superior izquierda en 0,0) ----------

export function rectPath(w: number, h: number, radius = 0): Subpath[] {
  const aw = Math.abs(w), ah = Math.abs(h);
  const r = Math.max(0, Math.min(radius, aw / 2, ah / 2));
  if (r <= 0) {
    return [{ closed: true, nodes: [anchor(0, 0), anchor(aw, 0), anchor(aw, ah), anchor(0, ah)] }];
  }
  const c = r * KAPPA;
  return [{
    closed: true,
    nodes: [
      anchor(r, 0, -c, 0), anchor(aw - r, 0, 0, 0, c, 0),
      anchor(aw, r, 0, -c, 0, 0), anchor(aw, ah - r, 0, 0, 0, c),
      anchor(aw - r, ah, c, 0, 0, 0), anchor(r, ah, 0, 0, -c, 0),
      anchor(0, ah - r, 0, c, 0, 0), anchor(0, r, 0, 0, 0, -c),
    ],
  }];
}

export function ellipsePath(w: number, h: number): Subpath[] {
  const rx = Math.abs(w) / 2, ry = Math.abs(h) / 2;
  const cx = rx, cy = ry, kx = rx * KAPPA, ky = ry * KAPPA;
  return [{
    closed: true,
    nodes: [
      anchor(cx, 0, -kx, 0, kx, 0), anchor(cx * 2, cy, 0, -ky, 0, ky),
      anchor(cx, cy * 2, kx, 0, -kx, 0), anchor(0, cy, 0, ky, 0, -ky),
    ],
  }];
}

export function polygonPath(w: number, h: number, sides: number, rotation = -Math.PI / 2): Subpath[] {
  const n = Math.max(3, Math.round(sides));
  return [{ closed: true, nodes: ringPoints(w, h, n, rotation).map((p) => anchor(p.x, p.y)) }];
}

export function starPath(w: number, h: number, points: number, innerRatio = 0.5, rotation = -Math.PI / 2): Subpath[] {
  const n = Math.max(3, Math.round(points));
  const outer = ringPoints(w, h, n, rotation);
  const inner = ringPoints(w * innerRatio, h * innerRatio, n, rotation + Math.PI / n, w / 2, h / 2);
  const nodes: Anchor[] = [];
  for (let i = 0; i < n; i++) { nodes.push(anchor(outer[i].x, outer[i].y)); nodes.push(anchor(inner[i].x, inner[i].y)); }
  return [{ closed: true, nodes }];
}

function ringPoints(w: number, h: number, n: number, rot: number, cx = Math.abs(w) / 2, cy = Math.abs(h) / 2): Pt[] {
  const rx = Math.abs(w) / 2, ry = Math.abs(h) / 2;
  return Array.from({ length: n }, (_, i) => {
    const a = rot + (i * 2 * Math.PI) / n;
    return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
  });
}

export function linePath(dx: number, dy: number): Subpath[] {
  return [{ closed: false, nodes: [anchor(0, 0), anchor(dx, dy)] }];
}

// ---------- Geometría ----------

export const cloneSubpaths = (s: Subpath[]): Subpath[] => s.map((p) => ({ closed: p.closed, nodes: p.nodes.map((a) => ({ ...a })) }));

/** Segmento i va del nodo i al nodo i+1 (o al 0 si el trazado es cerrado). */
export function segmentCount(sp: Subpath): number {
  return sp.nodes.length < 2 ? 0 : sp.closed ? sp.nodes.length : sp.nodes.length - 1;
}

export function segmentPoints(sp: Subpath, i: number): [Pt, Pt, Pt, Pt] {
  const a = sp.nodes[i], b = sp.nodes[(i + 1) % sp.nodes.length];
  return [
    { x: a.x, y: a.y }, { x: a.x + a.outX, y: a.y + a.outY },
    { x: b.x + b.inX, y: b.y + b.inY }, { x: b.x, y: b.y },
  ];
}

const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

export function cubicAt(p: [Pt, Pt, Pt, Pt], t: number): Pt {
  const a = lerp(p[0], p[1], t), b = lerp(p[1], p[2], t), c = lerp(p[2], p[3], t);
  return lerp(lerp(a, b, t), lerp(b, c, t), t);
}

/** Aplana el trazado a una polilínea. */
export function flattenSubpath(sp: Subpath, tolerance = 0.25): Pt[] {
  const out: Pt[] = [];
  if (!sp.nodes.length) return out;
  out.push({ x: sp.nodes[0].x, y: sp.nodes[0].y });
  const segs = segmentCount(sp);
  for (let i = 0; i < segs; i++) {
    const p = segmentPoints(sp, i);
    const straight = p[1].x === p[0].x && p[1].y === p[0].y && p[2].x === p[3].x && p[2].y === p[3].y;
    if (straight) { out.push(p[3]); continue; }
    const len = dist(p[0], p[1]) + dist(p[1], p[2]) + dist(p[2], p[3]);
    const n = Math.max(6, Math.min(96, Math.ceil(Math.sqrt(len / tolerance) * 1.2)));
    for (let k = 1; k <= n; k++) out.push(cubicAt(p, k / n));
  }
  if (sp.closed && out.length > 1) {
    const f = out[0], l = out[out.length - 1];
    if (Math.abs(f.x - l.x) < 1e-9 && Math.abs(f.y - l.y) < 1e-9) out.pop();
  }
  return out;
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

export function boundsOf(subpaths: Subpath[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const sp of subpaths) for (const p of flattenSubpath(sp, 0.5)) {
    if (p.x < x0) x0 = p.x; if (p.y < y0) y0 = p.y; if (p.x > x1) x1 = p.x; if (p.y > y1) y1 = p.y;
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function transformSubpaths(subpaths: Subpath[], m: Matrix): Subpath[] {
  const [a, b, c, d, e, f] = m;
  return subpaths.map((sp) => ({
    closed: sp.closed,
    nodes: sp.nodes.map((n) => ({
      x: a * n.x + c * n.y + e, y: b * n.x + d * n.y + f,
      inX: a * n.inX + c * n.inY, inY: b * n.inX + d * n.inY,
      outX: a * n.outX + c * n.outY, outY: b * n.outX + d * n.outY,
    })),
  }));
}

export function multiply(m1: Matrix, m2: Matrix): Matrix {
  // m1 * m2 (aplica m2 primero)
  return [
    m1[0] * m2[0] + m1[2] * m2[1], m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3], m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4], m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

/** Inserta un nodo en el segmento `seg` en el parámetro `t` conservando la forma (de Casteljau). */
export function splitSegment(sp: Subpath, seg: number, t: number): Subpath {
  const [p0, p1, p2, p3] = segmentPoints(sp, seg);
  const a = lerp(p0, p1, t), b = lerp(p1, p2, t), c = lerp(p2, p3, t);
  const d = lerp(a, b, t), e = lerp(b, c, t), m = lerp(d, e, t);
  const nodes = sp.nodes.map((n) => ({ ...n }));
  const i = seg, j = (seg + 1) % nodes.length;
  nodes[i] = { ...nodes[i], outX: a.x - p0.x, outY: a.y - p0.y };
  nodes[j] = { ...nodes[j], inX: c.x - p3.x, inY: c.y - p3.y };
  nodes.splice(i + 1, 0, anchor(m.x, m.y, d.x - m.x, d.y - m.y, e.x - m.x, e.y - m.y));
  return { closed: sp.closed, nodes };
}

/** Punto más cercano de un trazado a (x, y): segmento, parámetro y distancia. */
export function closestOnSubpath(sp: Subpath, x: number, y: number): { seg: number; t: number; dist: number } | null {
  let best: { seg: number; t: number; dist: number } | null = null;
  for (let s = 0; s < segmentCount(sp); s++) {
    const p = segmentPoints(sp, s);
    const N = 24;
    for (let k = 0; k <= N; k++) {
      const q = cubicAt(p, k / N);
      const dd = Math.hypot(q.x - x, q.y - y);
      if (!best || dd < best.dist) best = { seg: s, t: k / N, dist: dd };
    }
  }
  if (best) { // refinar
    const p = segmentPoints(sp, best.seg);
    let lo = Math.max(0, best.t - 1 / 24), hi = Math.min(1, best.t + 1 / 24);
    for (let it = 0; it < 12; it++) {
      const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
      const d1 = dist(cubicAt(p, m1), { x, y }), d2 = dist(cubicAt(p, m2), { x, y });
      if (d1 < d2) hi = m2; else lo = m1;
    }
    const t = (lo + hi) / 2;
    best = { seg: best.seg, t, dist: dist(cubicAt(p, t), { x, y }) };
  }
  return best;
}

/** Quita nodos por índice; si el trazado queda con menos de 2 nodos, se elimina (devuelve null). */
export function removeNodes(sp: Subpath, indices: number[]): Subpath | null {
  const del = new Set(indices);
  const nodes = sp.nodes.filter((_, i) => !del.has(i)).map((n) => ({ ...n }));
  return nodes.length < 2 ? null : { closed: sp.closed && nodes.length >= 3, nodes };
}

/** ¿El ancla es suave (manijas opuestas y colineales)? */
export function isSmooth(a: Anchor): boolean {
  const li = Math.hypot(a.inX, a.inY), lo = Math.hypot(a.outX, a.outY);
  if (li < 1e-6 || lo < 1e-6) return false;
  const cross = (a.inX * a.outY - a.inY * a.outX) / (li * lo);
  const dot = (a.inX * a.outX + a.inY * a.outY) / (li * lo);
  return Math.abs(cross) < 0.02 && dot < 0;
}

/** Convierte un ancla en suave (manijas calculadas con sus vecinos) o en esquina (sin manijas). */
export function toggleSmooth(sp: Subpath, i: number): Subpath {
  const nodes = sp.nodes.map((n) => ({ ...n }));
  const a = nodes[i];
  if (isSmooth(a) || hasHandles(a)) { nodes[i] = { ...a, inX: 0, inY: 0, outX: 0, outY: 0 }; return { ...sp, nodes }; }
  const n = nodes.length;
  const prev = nodes[sp.closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
  const next = nodes[sp.closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
  let dx = next.x - prev.x, dy = next.y - prev.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return sp;
  dx /= len; dy /= len;
  const lp = Math.hypot(a.x - prev.x, a.y - prev.y) / 3, ln = Math.hypot(next.x - a.x, next.y - a.y) / 3;
  nodes[i] = { ...a, inX: i === 0 && !sp.closed ? 0 : -dx * lp, inY: i === 0 && !sp.closed ? 0 : -dy * lp,
    outX: i === n - 1 && !sp.closed ? 0 : dx * ln, outY: i === n - 1 && !sp.closed ? 0 : dy * ln };
  return { ...sp, nodes };
}

/** Invierte el sentido de un trazado. */
export function reverseSubpath(sp: Subpath): Subpath {
  return { closed: sp.closed, nodes: sp.nodes.map((n) => ({ ...n, inX: n.outX, inY: n.outY, outX: n.inX, outY: n.inY })).reverse() };
}

// ---------- Datos de trazado SVG (atributo d) ----------

export function subpathToD(sp: Subpath): string {
  if (!sp.nodes.length) return "";
  const first = sp.nodes[0];
  let d = `M${fmt(first.x)} ${fmt(first.y)}`;
  const seg = (a: Anchor, b: Anchor) => {
    if (!a.outX && !a.outY && !b.inX && !b.inY) return `L${fmt(b.x)} ${fmt(b.y)}`;
    return `C${fmt(a.x + a.outX)} ${fmt(a.y + a.outY)} ${fmt(b.x + b.inX)} ${fmt(b.y + b.inY)} ${fmt(b.x)} ${fmt(b.y)}`;
  };
  for (let i = 1; i < sp.nodes.length; i++) d += seg(sp.nodes[i - 1], sp.nodes[i]);
  if (sp.closed && sp.nodes.length > 1) {
    const last = sp.nodes[sp.nodes.length - 1];
    if (last.outX || last.outY || first.inX || first.inY) d += seg(last, first);
    d += "Z";
  }
  return d;
}

export const pathToD = (subpaths: Subpath[]): string => subpaths.map(subpathToD).join("");

const NUM = /[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/y;

/** Interpreta el atributo `d` de un <path> SVG (M L H V C S Q T A Z, absolutos y relativos). */
export function parsePathData(d: string): Subpath[] {
  const out: Subpath[] = [];
  let i = 0;
  const n = d.length;
  let cur: Subpath | null = null;
  let cx = 0, cy = 0, sx = 0, sy = 0;
  let lastCtrl: Pt | null = null; let lastCmd = "";

  const skip = () => { while (i < n && /[\s,]/.test(d[i])) i++; };
  const num = (): number => {
    skip(); NUM.lastIndex = i;
    const m = NUM.exec(d);
    if (!m) throw new Error("path");
    i = NUM.lastIndex; return parseFloat(m[0]);
  };
  const flag = (): number => { skip(); const c = d[i++]; if (c !== "0" && c !== "1") throw new Error("flag"); return +c; };
  const hasNum = (): boolean => { skip(); NUM.lastIndex = i; return NUM.test(d); };
  const start = (x: number, y: number) => { cur = { closed: false, nodes: [anchor(x, y)] }; out.push(cur); };
  const lineTo = (x: number, y: number) => { if (!cur) start(cx, cy); cur!.nodes.push(anchor(x, y)); cx = x; cy = y; };
  const cubicTo = (x1: number, y1: number, x2: number, y2: number, x: number, y: number) => {
    if (!cur) start(cx, cy);
    const last = cur!.nodes[cur!.nodes.length - 1];
    last.outX = x1 - last.x; last.outY = y1 - last.y;
    cur!.nodes.push(anchor(x, y, x2 - x, y2 - y));
    lastCtrl = { x: x2, y: y2 }; cx = x; cy = y;
  };

  try {
    let cmd = "";
    while (true) {
      skip();
      if (i >= n) break;
      const ch = d[i];
      if (/[a-zA-Z]/.test(ch)) { cmd = ch; i++; } else if (!cmd) break;
      const rel = cmd === cmd.toLowerCase();
      const C = cmd.toUpperCase();
      if (C === "Z") {
        if (cur) {
          const c0: Subpath = cur;
          if (c0.nodes.length > 1) {
            const f = c0.nodes[0], l = c0.nodes[c0.nodes.length - 1];
            if (Math.abs(f.x - l.x) < 1e-9 && Math.abs(f.y - l.y) < 1e-9) { f.inX = l.inX; f.inY = l.inY; c0.nodes.pop(); }
          }
          c0.closed = true;
        }
        cx = sx; cy = sy; cur = null; lastCtrl = null; lastCmd = "Z"; continue;
      }
      const ox = rel ? cx : 0, oy = rel ? cy : 0;
      if (C === "M") {
        const x = num() + ox, y = num() + oy; sx = x; sy = y; cx = x; cy = y; start(x, y);
        cmd = rel ? "l" : "L"; lastCtrl = null; lastCmd = "M";
        continue;
      }
      if (C === "L") { lineTo(num() + ox, num() + oy); lastCtrl = null; }
      else if (C === "H") { lineTo(num() + ox, cy); lastCtrl = null; }
      else if (C === "V") { lineTo(cx, num() + oy); lastCtrl = null; }
      else if (C === "C") { const a = num() + ox, b = num() + oy, c = num() + ox, dd = num() + oy, x = num() + ox, y = num() + oy; cubicTo(a, b, c, dd, x, y); }
      else if (C === "S") {
        const r = lastCtrl && /[CS]/i.test(lastCmd) ? { x: 2 * cx - lastCtrl.x, y: 2 * cy - lastCtrl.y } : { x: cx, y: cy };
        const c = num() + ox, dd = num() + oy, x = num() + ox, y = num() + oy; cubicTo(r.x, r.y, c, dd, x, y);
      } else if (C === "Q") {
        const qx = num() + ox, qy = num() + oy, x = num() + ox, y = num() + oy;
        cubicTo(cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy), x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), x, y);
        lastCtrl = { x: qx, y: qy };
      } else if (C === "T") {
        const q: Pt = lastCtrl && /[QT]/i.test(lastCmd) ? { x: 2 * cx - lastCtrl.x, y: 2 * cy - lastCtrl.y } : { x: cx, y: cy };
        const x = num() + ox, y = num() + oy;
        cubicTo(cx + (2 / 3) * (q.x - cx), cy + (2 / 3) * (q.y - cy), x + (2 / 3) * (q.x - x), y + (2 / 3) * (q.y - y), x, y);
        lastCtrl = q;
      } else if (C === "A") {
        const rx = num(), ry = num(), rot = num(), large = flag(), sweep = flag();
        const x = num() + ox, y = num() + oy;
        for (const s of arcToCubics(cx, cy, rx, ry, rot, large, sweep, x, y)) cubicTo(...s);
        if (!arcToCubics(cx, cy, rx, ry, rot, large, sweep, x, y).length) lineTo(x, y);
        lastCtrl = null;
      } else break;
      lastCmd = C;
      if (!hasNum() && !/[a-zA-Z]/.test(d[i] ?? "")) { skip(); if (i >= n) break; }
    }
  } catch { /* se conserva lo interpretado hasta el error */ }
  return out.filter((p) => p.nodes.length > 0);
}

type C6 = [number, number, number, number, number, number];

/** Arco SVG (parametrización por extremos) → curvas cúbicas. */
export function arcToCubics(x1: number, y1: number, rx: number, ry: number, rotDeg: number, large: number, sweep: number, x2: number, y2: number): C6[] {
  if ((x1 === x2 && y1 === y2)) return [];
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (rx === 0 || ry === 0) return [];
  const phi = (rotDeg * Math.PI) / 180, cp = Math.cos(phi), sp = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { const s = Math.sqrt(lam); rx *= s; ry *= s; }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let co = Math.sqrt(Math.max(0, num / den));
  if (large === sweep) co = -co;
  const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
  const cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a;
  };
  const th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dth > 0) dth -= 2 * Math.PI; else if (sweep && dth < 0) dth += 2 * Math.PI;
  const nseg = Math.max(1, Math.ceil(Math.abs(dth) / (Math.PI / 2) - 1e-9));
  const delta = dth / nseg, t = (4 / 3) * Math.tan(delta / 4);
  const res: C6[] = [];
  let a1 = th1;
  const pt = (a: number): Pt => ({ x: cx + cp * rx * Math.cos(a) - sp * ry * Math.sin(a), y: cy + sp * rx * Math.cos(a) + cp * ry * Math.sin(a) });
  const dv = (a: number): Pt => ({ x: -cp * rx * Math.sin(a) - sp * ry * Math.cos(a), y: -sp * rx * Math.sin(a) + cp * ry * Math.cos(a) });
  for (let k = 0; k < nseg; k++) {
    const a2 = a1 + delta, p1 = pt(a1), p2 = pt(a2), d1 = dv(a1), d2 = dv(a2);
    res.push([p1.x + t * d1.x, p1.y + t * d1.y, p2.x - t * d2.x, p2.y - t * d2.y, k === nseg - 1 ? x2 : p2.x, k === nseg - 1 ? y2 : p2.y]);
    a1 = a2;
  }
  return res;
}
