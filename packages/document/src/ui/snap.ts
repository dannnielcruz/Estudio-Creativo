/** Guías inteligentes de UI: imán a bordes y centros de otros objetos al mover o cambiar de tamaño. */

export interface SnapBox { x: number; y: number; w: number; h: number }
/** Línea guía: en `axis` "x" es vertical en x = pos (de y = a a y = b); en "y", horizontal en y = pos (de x = a a x = b). */
export interface SnapGuide { axis: "x" | "y"; pos: number; a: number; b: number }
export interface SnapResult { dx: number; dy: number; guides: SnapGuide[] }

const xsOf = (b: SnapBox) => [b.x, b.x + b.w / 2, b.x + b.w];
const ysOf = (b: SnapBox) => [b.y, b.y + b.h / 2, b.y + b.h];

/** Menor desplazamiento (|d| ≤ thr) que lleva algún valor de `vals` sobre algún valor de `targets`; null si ninguno. */
function bestDelta(vals: number[], targets: number[], thr: number): number | null {
  let best: number | null = null;
  for (const v of vals) for (const t of targets) { const d = t - v; if (Math.abs(d) <= thr && (best === null || Math.abs(d) < Math.abs(best))) best = d; }
  return best;
}

/** Guías que quedan al colocar `box`: una por cada coincidencia exacta (±0.5) con otro objeto. */
export function guidesFor(box: SnapBox, others: SnapBox[]): SnapGuide[] {
  const out: SnapGuide[] = [];
  const seen = new Set<string>();
  for (const o of others) {
    for (const mx of xsOf(box)) for (const ox of xsOf(o)) if (Math.abs(mx - ox) < 0.5) {
      const key = "x" + Math.round(ox * 2); const a = Math.min(box.y, o.y), b = Math.max(box.y + box.h, o.y + o.h);
      const prev = out.find((g) => g.axis === "x" && Math.abs(g.pos - ox) < 0.5);
      if (prev) { prev.a = Math.min(prev.a, a); prev.b = Math.max(prev.b, b); } else if (!seen.has(key)) { seen.add(key); out.push({ axis: "x", pos: ox, a, b }); }
    }
    for (const my of ysOf(box)) for (const oy of ysOf(o)) if (Math.abs(my - oy) < 0.5) {
      const key = "y" + Math.round(oy * 2); const a = Math.min(box.x, o.x), b = Math.max(box.x + box.w, o.x + o.w);
      const prev = out.find((g) => g.axis === "y" && Math.abs(g.pos - oy) < 0.5);
      if (prev) { prev.a = Math.min(prev.a, a); prev.b = Math.max(prev.b, b); } else if (!seen.has(key)) { seen.add(key); out.push({ axis: "y", pos: oy, a, b }); }
    }
  }
  return out;
}

/** Imán al mover: ajusta `box` (bordes y centro) a los de `others` dentro de `thr` px de documento. */
export function snapBoxMove(box: SnapBox, others: SnapBox[], thr: number): SnapResult {
  const dx = bestDelta(xsOf(box), others.flatMap(xsOf), thr) ?? 0, dy = bestDelta(ysOf(box), others.flatMap(ysOf), thr) ?? 0;
  const moved = { ...box, x: box.x + dx, y: box.y + dy };
  return { dx, dy, guides: guidesFor(moved, others) };
}

/** Imán al cambiar de tamaño: solo los bordes que se arrastran (`edges`) buscan coincidencia. Devuelve cuánto mover cada uno. */
export function snapBoxEdges(box: SnapBox, edges: { l?: boolean; r?: boolean; t?: boolean; b?: boolean }, others: SnapBox[], thr: number): { l: number; r: number; t: number; b: number; guides: SnapGuide[] } {
  const tx = others.flatMap(xsOf), ty = others.flatMap(ysOf);
  const l = edges.l ? bestDelta([box.x], tx, thr) ?? 0 : 0, r = edges.r ? bestDelta([box.x + box.w], tx, thr) ?? 0 : 0;
  const t = edges.t ? bestDelta([box.y], ty, thr) ?? 0 : 0, b = edges.b ? bestDelta([box.y + box.h], ty, thr) ?? 0 : 0;
  const next = { x: box.x + l, y: box.y + t, w: box.w - l + r, h: box.h - t + b };
  return { l, r, t, b, guides: guidesFor(next, others) };
}

/** Distancias (px) entre dos cajas en cada eje cuando no se solapan (para medir con Alt). */
export function gapBetween(a: SnapBox, b: SnapBox): { x: number; y: number } {
  const gx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), 0), gy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h), 0);
  return { x: gx, y: gy };
}
