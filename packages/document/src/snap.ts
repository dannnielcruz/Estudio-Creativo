/**
 * Guías automáticas con imán, compartidas por Foto, Vector, UI/Web, Motion y Contenido (ADR 0070).
 * Al mover una caja se alinean sus bordes y su centro con los demás objetos, el lienzo (o las mesas),
 * las guías del usuario y la cuadrícula, y se iguala la separación entre objetos. Todo es puro.
 */

export interface SnapRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapTargets {
  /** Lienzo, mesas o láminas: su borde y su centro atraen; la línea cruza todo el lienzo. */
  canvas?: SnapRect[];
  /** Otros objetos: atraen por borde y centro, y cuentan para igualar separaciones. */
  objects?: SnapRect[];
  /** Guías del usuario: posiciones verticales (x) y horizontales (y). */
  guidesX?: number[];
  guidesY?: number[];
  /** Cuadrícula: > 0 = paso en px. */
  grid?: number;
}

/** Línea de alineación: en "x" es vertical en x = pos (de y = a hasta y = b). */
export interface SnapLine {
  axis: "x" | "y";
  pos: number;
  a: number;
  b: number;
}

/** Separación igualada: en "x" es un tramo horizontal de `from` a `to` a la altura `at`. */
export interface SnapGap {
  axis: "x" | "y";
  from: number;
  to: number;
  at: number;
}

/** Posición a la que quedó pegada la caja en cada eje; se devuelve en el movimiento siguiente. */
export interface SnapLock {
  x?: number;
  y?: number;
}

export interface SmartSnap {
  dx: number;
  dy: number;
  lines: SnapLine[];
  gaps: SnapGap[];
  lock: SnapLock;
}

export interface SnapOptions {
  /** Distancia (px del documento) a la que el imán atrapa. */
  tolerance: number;
  /** Distancia a la que suelta lo que ya atrapó (por omisión 1.6 × tolerancia). */
  release?: number;
  lock?: SnapLock;
  /** Ejes activos (p. ej. al arrastrar con Mayús solo se pega el eje libre). */
  axes?: { x?: boolean; y?: boolean };
}

export type PointerKind = "mouse" | "pen" | "touch";

/** Alcance del imán en px de pantalla: el dedo y el lápiz necesitan más que el ratón. */
export const SNAP_SCREEN_PX: Record<PointerKind, number> = { mouse: 8, pen: 12, touch: 16 };

export const snapTolerance = (pointerType: string, zoom: number): number =>
  SNAP_SCREEN_PX[pointerType === "pen" || pointerType === "touch" ? pointerType : "mouse"] / zoom;

const EPS = 0.5;

type Axis = "x" | "y";
const start = (r: SnapRect, a: Axis) => (a === "x" ? r.x : r.y);
const size = (r: SnapRect, a: Axis) => (a === "x" ? r.width : r.height);
const end = (r: SnapRect, a: Axis) => start(r, a) + size(r, a);
const other = (a: Axis): Axis => (a === "x" ? "y" : "x");
const points = (r: SnapRect, a: Axis) => [start(r, a), start(r, a) + size(r, a) / 2, end(r, a)];
const overlaps = (p: SnapRect, q: SnapRect, a: Axis) =>
  start(p, a) < end(q, a) - EPS && end(p, a) > start(q, a) + EPS;
const contains = (big: SnapRect, small: SnapRect) =>
  big !== small &&
  big.x <= small.x + EPS &&
  big.y <= small.y + EPS &&
  big.x + big.width >= small.x + small.width - EPS &&
  big.y + big.height >= small.y + small.height - EPS;

/** Objetos en la misma fila (o columna) que `moving`, sin los que están dentro de otro (hijos de un marco). */
function rowOf(moving: SnapRect, objects: SnapRect[], axis: Axis): SnapRect[] {
  const cross = other(axis);
  const row = objects.filter((o) => overlaps(o, moving, cross) && !contains(o, moving));
  return row
    .filter((o) => !row.some((big) => contains(big, o)))
    .sort((p, q) => start(p, axis) - start(q, axis));
}

/** Posiciones (inicio de la caja en `axis`) que igualan separaciones. */
function spacingPositions(moving: SnapRect, objects: SnapRect[], axis: Axis): number[] {
  const row = rowOf(moving, objects, axis);
  const w = size(moving, axis);
  const mid = start(moving, axis) + w / 2;
  const out: number[] = [];
  const before = row.filter((o) => start(o, axis) + size(o, axis) / 2 < mid);
  const after = row.filter((o) => start(o, axis) + size(o, axis) / 2 >= mid);
  // Centrado entre el vecino anterior y el siguiente.
  const l = before.reduce<SnapRect | null>((m, o) => (!m || end(o, axis) > end(m, axis) ? o : m), null);
  const r = after[0];
  if (l && r && start(r, axis) - end(l, axis) > w) {
    out.push(end(l, axis) + (start(r, axis) - end(l, axis) - w) / 2);
  }
  // Repetir la separación que ya hay entre dos vecinos.
  for (let i = 0; i + 1 < row.length; i++) {
    const gap = start(row[i + 1], axis) - end(row[i], axis);
    if (gap <= EPS) continue;
    out.push(end(row[i + 1], axis) + gap);
    out.push(start(row[i], axis) - gap - w);
  }
  return out;
}

/** Todas las posiciones del inicio de la caja en las que algo coincide en `axis`. */
function candidates(moving: SnapRect, t: SnapTargets, axis: Axis): number[] {
  const own = points(moving, axis).map((p) => p - start(moving, axis));
  const lines = [
    ...[...(t.canvas ?? []), ...(t.objects ?? [])].flatMap((r) => points(r, axis)),
    ...((axis === "x" ? t.guidesX : t.guidesY) ?? []),
  ];
  const out = lines.flatMap((line) => own.map((o) => line - o));
  const grid = t.grid ?? 0;
  if (grid > 0) {
    for (const o of own) out.push(Math.round((start(moving, axis) + o) / grid) * grid - o);
  }
  out.push(...spacingPositions(moving, t.objects ?? [], axis));
  return out;
}

function solveAxis(
  moving: SnapRect,
  t: SnapTargets,
  axis: Axis,
  o: SnapOptions,
): { delta: number; lock?: number } {
  const at = start(moving, axis);
  let best: number | null = null;
  for (const c of candidates(moving, t, axis)) {
    const d = Math.abs(c - at);
    if (d <= o.tolerance && (best === null || d < Math.abs(best - at))) best = c;
  }
  // Imán: lo ya atrapado aguanta hasta la distancia de suelta, salvo que otra opción quede claramente más cerca.
  const held = o.lock?.[axis];
  if (held !== undefined) {
    const d = Math.abs(held - at);
    const release = o.release ?? o.tolerance * 1.6;
    if (d <= release && (best === null || Math.abs(best - at) >= d * 0.5)) best = held;
  }
  return best === null ? { delta: 0 } : { delta: best - at, lock: best };
}

/** Líneas de alineación de la caja ya colocada: una por posición coincidente. */
function alignLines(box: SnapRect, t: SnapTargets, axis: Axis): SnapLine[] {
  const cross = other(axis);
  const found = new Map<number, SnapLine>();
  const add = (pos: number, a: number, b: number) => {
    const key = Math.round(pos * 2);
    const prev = found.get(key);
    if (prev) {
      prev.a = Math.min(prev.a, a);
      prev.b = Math.max(prev.b, b);
    } else found.set(key, { axis, pos, a, b });
  };
  const mine = points(box, axis);
  const hit = (v: number) => mine.some((m) => Math.abs(m - v) < EPS);
  for (const r of [...(t.canvas ?? []), ...(t.objects ?? [])]) {
    for (const v of points(r, axis)) {
      if (hit(v))
        add(v, Math.min(start(box, cross), start(r, cross)), Math.max(end(box, cross), end(r, cross)));
    }
  }
  for (const v of (axis === "x" ? t.guidesX : t.guidesY) ?? []) {
    if (hit(v)) add(v, start(box, cross) - 1e5, end(box, cross) + 1e5);
  }
  return [...found.values()];
}

/** Separaciones iguales de la fila que incluyen a la caja. */
function equalGaps(box: SnapRect, t: SnapTargets, axis: Axis): SnapGap[] {
  const cross = other(axis);
  const row = [...rowOf(box, t.objects ?? [], axis), box].sort((p, q) => start(p, axis) - start(q, axis));
  const gaps: (SnapGap & { size: number; own: boolean })[] = [];
  for (let i = 0; i + 1 < row.length; i++) {
    const p = row[i];
    const q = row[i + 1];
    const from = end(p, axis);
    const to = start(q, axis);
    if (to - from <= EPS) continue;
    const lo = Math.max(start(p, cross), start(q, cross));
    const hi = Math.min(end(p, cross), end(q, cross));
    const at = hi > lo ? (lo + hi) / 2 : start(box, cross) + size(box, cross) / 2;
    gaps.push({ axis, from, to, at, size: to - from, own: p === box || q === box });
  }
  const mine = gaps.filter((g) => g.own);
  const shown = gaps.filter((g) =>
    mine.some((m) => Math.abs(m.size - g.size) < EPS && gaps.some((h) => h !== m && Math.abs(h.size - m.size) < EPS)),
  );
  return shown.map(({ from, to, at }) => ({ axis, from, to, at }));
}

/** Imán al mover `moving` (ya en la posición que marca el puntero). Devuelve cuánto sumar y qué dibujar. */
export function smartSnap(moving: SnapRect, targets: SnapTargets, options: SnapOptions): SmartSnap {
  const useX = options.axes?.x !== false;
  const useY = options.axes?.y !== false;
  const sx = useX ? solveAxis(moving, targets, "x", options) : { delta: 0, lock: undefined };
  // El eje y se resuelve con x ya colocada: las filas y columnas dependen de dónde quedó.
  const placedX = { ...moving, x: moving.x + sx.delta };
  const sy = useY ? solveAxis(placedX, targets, "y", options) : { delta: 0, lock: undefined };
  const box = { ...placedX, y: moving.y + sy.delta };
  return {
    dx: sx.delta,
    dy: sy.delta,
    lines: [...(useX ? alignLines(box, targets, "x") : []), ...(useY ? alignLines(box, targets, "y") : [])],
    gaps: [...(useX ? equalGaps(box, targets, "x") : []), ...(useY ? equalGaps(box, targets, "y") : [])],
    lock: { x: sx.lock, y: sy.lock },
  };
}

/** Caja que envuelve a varias. */
export function unionRects(rects: SnapRect[]): SnapRect | null {
  if (!rects.length) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...rects.map((r) => r.x + r.width)) - x,
    height: Math.max(...rects.map((r) => r.y + r.height)) - y,
  };
}

/** Caja recta que envuelve a `r` girada `deg` grados alrededor de (cx, cy). */
export function rotatedRect(r: SnapRect, deg: number, cx = r.x + r.width / 2, cy = r.y + r.height / 2): SnapRect {
  if (!deg) return r;
  const a = (deg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const pts = [
    [r.x, r.y],
    [r.x + r.width, r.y],
    [r.x + r.width, r.y + r.height],
    [r.x, r.y + r.height],
  ].map(([x, y]) => [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
