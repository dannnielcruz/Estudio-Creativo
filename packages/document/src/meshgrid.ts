/** Rejilla de puntos de control (envolventes y mallas de degradado). Puntos en coordenadas 0..1 de la caja, por filas. */
import type { Pt } from "./path";

export const GRID_MAX = 8;

/** Rejilla regular de (cols+1)×(rows+1) puntos. */
export function regularGrid(cols: number, rows: number): Pt[] {
  const out: Pt[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) out.push({ x: i / cols, y: j / rows });
  return out;
}

const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);

/** Superficie suave (Catmull-Rom) que pasa por los puntos. `u`, `v` en 0..1; fuera de la caja se prolonga en línea recta. */
export function gridPoint(points: Pt[], cols: number, rows: number, u: number, v: number): Pt {
  const axis = (t: number, n: number) => { const s = t * n, i = Math.min(n - 1, Math.max(0, Math.floor(s))); return [i, s - i] as const; };
  const [i, tu] = axis(u, cols), [j, tv] = axis(v, rows);
  // Puntos fantasma más allá del borde: prolongan la pendiente para que la rejilla regular sea la identidad.
  const at = (x: number, y: number): Pt => {
    if (x < 0) { const a = at(0, y), b = at(1, y); return { x: 2 * a.x - b.x, y: 2 * a.y - b.y }; }
    if (x > cols) { const a = at(cols, y), b = at(cols - 1, y); return { x: 2 * a.x - b.x, y: 2 * a.y - b.y }; }
    if (y < 0) { const a = at(x, 0), b = at(x, 1); return { x: 2 * a.x - b.x, y: 2 * a.y - b.y }; }
    if (y > rows) { const a = at(x, rows), b = at(x, rows - 1); return { x: 2 * a.x - b.x, y: 2 * a.y - b.y }; }
    return points[y * (cols + 1) + x];
  };
  const clampT = (t: number) => Math.min(1, Math.max(0, t));
  const evalAt = (a: number, b: number): Pt => {
    const col = [-1, 0, 1, 2].map((dy) => {
      const p = [-1, 0, 1, 2].map((dx) => at(i + dx, j + dy));
      return { x: catmull(p[0].x, p[1].x, p[2].x, p[3].x, a), y: catmull(p[0].y, p[1].y, p[2].y, p[3].y, a) };
    });
    return { x: catmull(col[0].x, col[1].x, col[2].x, col[3].x, b), y: catmull(col[0].y, col[1].y, col[2].y, col[3].y, b) };
  };
  const cu = clampT(tu), cv = clampT(tv), base = evalAt(cu, cv), p = { x: base.x, y: base.y };
  // Fuera de la celda se prolonga con la pendiente del borde; cada eje parte del punto base (en las esquinas se suman).
  if (cu !== tu) { const h = cu > 0.5 ? -0.001 : 0.001, q = evalAt(cu + h, cv), k = (tu - cu) / h; p.x += (q.x - base.x) * k; p.y += (q.y - base.y) * k; }
  if (cv !== tv) { const h = cv > 0.5 ? -0.001 : 0.001, q = evalAt(cu, cv + h), k = (tv - cv) / h; p.x += (q.x - base.x) * k; p.y += (q.y - base.y) * k; }
  return p;
}

/** Cambia el número de divisiones conservando la forma actual. */
export function resampleGrid(points: Pt[], cols: number, rows: number, nextCols: number, nextRows: number): Pt[] {
  return regularGrid(nextCols, nextRows).map((p) => gridPoint(points, cols, rows, p.x, p.y));
}
