/** Geometría pura de rellenar/expandir (sin DOM): regiones, huecos y máscaras en píxeles de trabajo. */
export interface Rect { x: number; y: number; width: number; height: number }
export type Side = "top" | "right" | "bottom" | "left";

export const rectOf = (r: Rect): Rect => ({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) });

export function intersect(a: Rect, b: Rect): Rect | null {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y), x1 = Math.min(a.x + a.width, b.x + b.width), y1 = Math.min(a.y + a.height, b.y + b.height);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
}

export function bounds(rs: Rect[]): Rect {
  const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y));
  const x1 = Math.max(...rs.map((r) => r.x + r.width)), y1 = Math.max(...rs.map((r) => r.y + r.height));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function pad(r: Rect, by: number, within: Rect): Rect {
  return intersect({ x: r.x - by, y: r.y - by, width: r.width + 2 * by, height: r.height + 2 * by }, within) ?? r;
}

/** Contexto que se le deja ver al modelo alrededor del hueco. */
export const contextPad = (hole: Rect) => Math.round(Math.min(512, Math.max(64, Math.max(hole.width, hole.height) * 0.35)));

export interface Expand { top: number; right: number; bottom: number; left: number }

/** Lienzo nuevo (en coordenadas del lienzo actual) y las franjas vacías, en coordenadas del lienzo nuevo. */
export function expansion(width: number, height: number, e: Expand): { crop: Rect; holes: Rect[] } {
  const t = Math.max(0, Math.round(e.top)) || 0, r = Math.max(0, Math.round(e.right)), b = Math.max(0, Math.round(e.bottom)), l = Math.max(0, Math.round(e.left));
  const W = width + l + r, H = height + t + b;
  const holes: Rect[] = [];
  if (t) holes.push({ x: 0, y: 0, width: W, height: t });
  if (b) holes.push({ x: 0, y: H - b, width: W, height: b });
  if (l) holes.push({ x: 0, y: t, width: l, height: height });
  if (r) holes.push({ x: W - r, y: t, width: r, height: height });
  return { crop: { x: l ? -l : 0, y: t ? -t : 0, width: W, height: H }, holes };
}

/** Hueco en píxeles de trabajo para una región escalada a `size`. */
export function toWork(hole: Rect, region: Rect, size: { width: number; height: number }): Rect {
  const sx = size.width / region.width, sy = size.height / region.height;
  return { x: (hole.x - region.x) * sx, y: (hole.y - region.y) * sy, width: hole.width * sx, height: hole.height * sy };
}
