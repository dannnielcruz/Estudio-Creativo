import type { DocGuide, StudioDocument } from "./types";
import { uid } from "./ids";

export const MAX_GUIDES = 200;

/** Con `free` (lienzos infinitos como Vector o UI) la guía no se limita al tamaño del documento. */
const clampPos = (doc: StudioDocument, axis: DocGuide["axis"], pos: number, free = false) =>
  free ? Math.round(pos) : Math.round(Math.min(Math.max(pos, 0), axis === "x" ? doc.width : doc.height));

/** Añade una guía vertical (`x`) u horizontal (`y`) a `pos` píxeles. Devuelve el documento y el id nuevo. */
export function addGuide(doc: StudioDocument, axis: DocGuide["axis"], pos: number, free = false): { doc: StudioDocument; id: string } {
  const list = doc.guides ?? [];
  if (list.length >= MAX_GUIDES) return { doc, id: "" };
  const g: DocGuide = { id: uid("guide"), axis, pos: clampPos(doc, axis, pos, free) };
  return { doc: { ...doc, guides: [...list, g] }, id: g.id };
}

export function moveGuide(doc: StudioDocument, id: string, pos: number, free = false): StudioDocument {
  const list = doc.guides ?? [];
  const g = list.find((x) => x.id === id);
  if (!g) return doc;
  const p = clampPos(doc, g.axis, pos, free);
  return p === g.pos ? doc : { ...doc, guides: list.map((x) => (x.id === id ? { ...x, pos: p } : x)) };
}

export function removeGuide(doc: StudioDocument, id: string): StudioDocument {
  const list = doc.guides ?? [];
  if (!list.some((g) => g.id === id)) return doc;
  const next = list.filter((g) => g.id !== id);
  const { guides: _drop, ...rest } = doc;
  return next.length ? { ...doc, guides: next } : (rest as StudioDocument);
}

export function clearGuides(doc: StudioDocument): StudioDocument {
  if (!doc.guides?.length) return doc;
  const { guides: _drop, ...rest } = doc;
  return rest as StudioDocument;
}

/**
 * Imán: ajusta un rectángulo en movimiento para que sus bordes o su centro caigan sobre una guía,
 * el borde del lienzo o su centro, si quedan a menos de `tol` píxeles. Devuelve el desplazamiento a sumar y las
 * líneas activas (para dibujarlas). Con `grid` > 0 también se pega a la cuadrícula (múltiplos de `grid`).
 */
export function snapRect(
  doc: StudioDocument, r: { x: number; y: number; width: number; height: number }, tol: number, grid = 0,
): { dx: number; dy: number; x: number | null; y: number | null } {
  const xs = [0, doc.width / 2, doc.width, ...(doc.guides ?? []).filter((g) => g.axis === "x").map((g) => g.pos)];
  const ys = [0, doc.height / 2, doc.height, ...(doc.guides ?? []).filter((g) => g.axis === "y").map((g) => g.pos)];
  const pick = (edges: number[], targets: number[]) => {
    let best: { d: number; t: number } | null = null;
    for (const e of edges) for (const t of grid > 0 ? [...targets, Math.round(e / grid) * grid] : targets) {
      const d = t - e;
      if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, t };
    }
    return best;
  };
  const bx = pick([r.x, r.x + r.width / 2, r.x + r.width], xs);
  const by = pick([r.y, r.y + r.height / 2, r.y + r.height], ys);
  return { dx: bx?.d ?? 0, dy: by?.d ?? 0, x: bx?.t ?? null, y: by?.t ?? null };
}

export interface GuideTargets { x: number[]; y: number[] }
type Box = { x: number; y: number; width: number; height: number };

/** Posiciones con imán para una guía que se arrastra: bordes y centro de cada caja (lienzo, mesas, pantallas o capas). */
export function guideTargets(boxes: Box[]): GuideTargets {
  const x: number[] = [], y: number[] = [];
  for (const b of boxes) {
    x.push(b.x, b.x + b.width / 2, b.x + b.width);
    y.push(b.y, b.y + b.height / 2, b.y + b.height);
  }
  return { x, y };
}

/** Lleva `pos` al objetivo más cercano si queda a menos de `tol`; si no, la deja igual (se suelta al seguir arrastrando). */
export function snapGuidePos(pos: number, targets: number[], tol: number): number {
  let best = pos, dist = tol;
  for (const t of targets) {
    const d = Math.abs(t - pos);
    if (d <= dist) { best = t; dist = d; }
  }
  return best;
}
