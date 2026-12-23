/** Ayudas del modo de dibujo: simetría, corrección de formas al mantener y guías de perspectiva. Geometría pura. */
export interface Pt { x: number; y: number }

export type Symmetry = "off" | "vertical" | "horizontal" | "both" | "radial";

/** Transformaciones que hay que pintar (la primera es la identidad) alrededor del centro `c`. */
export function mirrors(mode: Symmetry, c: Pt, spokes = 6): ((p: Pt) => Pt)[] {
  const id = (p: Pt) => ({ x: p.x, y: p.y });
  const v = (p: Pt) => ({ x: 2 * c.x - p.x, y: p.y });
  const h = (p: Pt) => ({ x: p.x, y: 2 * c.y - p.y });
  if (mode === "vertical") return [id, v];
  if (mode === "horizontal") return [id, h];
  if (mode === "both") return [id, v, h, (p) => h(v(p))];
  if (mode === "radial") {
    const n = Math.max(3, Math.min(16, Math.round(spokes)));
    return Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n, cos = Math.cos(a), sin = Math.sin(a);
      return (p: Pt) => ({ x: c.x + (p.x - c.x) * cos - (p.y - c.y) * sin, y: c.y + (p.x - c.x) * sin + (p.y - c.y) * cos });
    });
  }
  return [id];
}

export interface Shape { kind: "line" | "ellipse" | "rectangle" | "triangle"; points: Pt[] }

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Puntos repartidos a `step` px a lo largo de una línea quebrada. */
export function resample(path: Pt[], step: number): Pt[] {
  const out: Pt[] = [{ ...path[0] }];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], n = Math.max(1, Math.ceil(dist(a, b) / Math.max(0.5, step)));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
}

function offLine(p: Pt, a: Pt, b: Pt) {
  const l = dist(a, b);
  return l ? Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / l : dist(p, a);
}

/** Simplificación de Ramer-Douglas-Peucker. */
function simplify(p: Pt[], eps: number): Pt[] {
  if (p.length < 3) return p;
  let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = offLine(p[i], p[0], p[p.length - 1]); if (d > far) { far = d; at = i; } }
  if (far <= eps) return [p[0], p[p.length - 1]];
  return [...simplify(p.slice(0, at + 1), eps).slice(0, -1), ...simplify(p.slice(at), eps)];
}

/** La forma que se quiso dibujar, o `null` si no se parece a ninguna. */
export function recognizeShape(raw: Pt[]): Shape | null {
  if (raw.length < 3) return null;
  const pts = resample(raw, 4);
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const size = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (size < 24) return null;
  const a = pts[0], b = pts[pts.length - 1];

  if (dist(a, b) > size * 0.8 && pts.every((p) => offLine(p, a, b) <= size * 0.08)) {
    // Casi horizontal, vertical o a 45°: se ajusta del todo.
    const ang = Math.atan2(b.y - a.y, b.x - a.x), q = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4), l = dist(a, b);
    const end = Math.abs(ang - q) < (4 * Math.PI) / 180 ? { x: a.x + Math.cos(q) * l, y: a.y + Math.sin(q) * l } : b;
    return { kind: "line", points: [a, end] };
  }
  if (dist(a, b) > size * 0.25) return null;

  // Vértices de la figura cerrada: se simplifica partiendo del punto más alejado del inicio.
  let farAt = 0;
  for (let i = 1; i < pts.length; i++) if (dist(pts[i], a) > dist(pts[farAt], a)) farAt = i;
  const eps = size * 0.07;
  const corners = [...simplify(pts.slice(0, farAt + 1), eps).slice(0, -1), ...simplify(pts.slice(farAt), eps)];
  if (corners.length > 1 && dist(corners[0], corners[corners.length - 1]) < size * 0.25) corners.pop();
  // El arranque puede caer en mitad de un lado: ese vértice sobra.
  if (corners.length > 3 && offLine(corners[0], corners[corners.length - 1], corners[1]) <= eps) corners.shift();

  // Elipse: centro y ejes principales por la distribución de puntos.
  const n = pts.length, cx = xs.reduce((s, v) => s + v, 0) / n, cy = ys.reduce((s, v) => s + v, 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of pts) { sxx += (p.x - cx) ** 2; syy += (p.y - cy) ** 2; sxy += (p.x - cx) * (p.y - cy); }
  let th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  if (Math.abs(sxx - syy) < (sxx + syy) * 0.08 && Math.abs(sxy) < (sxx + syy) * 0.04) th = 0;
  const local = pts.map((p) => ({ u: (p.x - cx) * Math.cos(th) + (p.y - cy) * Math.sin(th), v: -(p.x - cx) * Math.sin(th) + (p.y - cy) * Math.cos(th) }));
  const us = local.map((q) => q.u), vs = local.map((q) => q.v);
  const rx = (Math.max(...us) - Math.min(...us)) / 2, ry = (Math.max(...vs) - Math.min(...vs)) / 2;
  const ou = (Math.max(...us) + Math.min(...us)) / 2, ov = (Math.max(...vs) + Math.min(...vs)) / 2;
  const err = rx && ry ? local.reduce((s, q) => s + Math.abs(Math.hypot((q.u - ou) / rx, (q.v - ov) / ry) - 1), 0) / n : 1;
  const world = (u: number, v: number) => ({ x: cx + u * Math.cos(th) - v * Math.sin(th), y: cy + u * Math.sin(th) + v * Math.cos(th) });

  if (corners.length === 3 && err > 0.09) return { kind: "triangle", points: [...corners, corners[0]] };
  if (corners.length === 4 && err > 0.06) {
    // Rectángulo derecho si sus lados ya van casi a plomo; si no, se respetan los cuatro vértices.
    const straight = corners.every((p, i) => { const q = corners[(i + 1) % 4]; const d = Math.abs(Math.atan2(q.y - p.y, q.x - p.x)) % (Math.PI / 2); return Math.min(d, Math.PI / 2 - d) < (12 * Math.PI) / 180; });
    if (straight) {
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      return { kind: "rectangle", points: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }] };
    }
    return { kind: "rectangle", points: [...corners, corners[0]] };
  }
  if (err > 0.14) return null;
  // Casi redonda: círculo.
  const r = Math.abs(rx - ry) < Math.max(rx, ry) * 0.12;
  const ex = r ? (rx + ry) / 2 : rx, ey = r ? (rx + ry) / 2 : ry;
  return { kind: "ellipse", points: Array.from({ length: 73 }, (_, i) => { const t = (i / 72) * 2 * Math.PI; return world(ou + Math.cos(t) * ex, ov + Math.sin(t) * ey); }) };
}

export type Perspective = "off" | "one" | "two";

/** Direcciones permitidas desde `start`: hacia los puntos de fuga, más la vertical (y la horizontal con un solo punto). */
export function perspectiveDirs(mode: Perspective, vps: Pt[], start: Pt): Pt[] {
  if (mode === "off") return [];
  const unit = (dx: number, dy: number) => { const l = Math.hypot(dx, dy) || 1; return { x: dx / l, y: dy / l }; };
  const used = vps.slice(0, mode === "one" ? 1 : 2).map((v) => unit(v.x - start.x, v.y - start.y));
  return [...used, { x: 0, y: 1 }, ...(mode === "one" ? [{ x: 1, y: 0 }] : [])];
}

/** La dirección que mejor sigue el arranque del trazo. */
export function pickDir(dirs: Pt[], start: Pt, p: Pt): Pt {
  const dx = p.x - start.x, dy = p.y - start.y;
  return dirs.reduce((best, d) => (Math.abs(d.x * dx + d.y * dy) > Math.abs(best.x * dx + best.y * dy) ? d : best));
}

export const project = (start: Pt, dir: Pt, p: Pt): Pt => {
  const k = (p.x - start.x) * dir.x + (p.y - start.y) * dir.y;
  return { x: start.x + dir.x * k, y: start.y + dir.y * k };
};
