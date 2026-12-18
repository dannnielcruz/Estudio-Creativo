/** Matemática de la transformación libre: una caja con centro, tamaño y giro, y lo que hace cada tirador. Pura (sin DOM). */
export interface TBox { cx: number; cy: number; w: number; h: number; /** grados */ rot: number }
/** Tirador: -1 izquierda/arriba, 0 centro, 1 derecha/abajo. */
export interface THandle { hx: -1 | 0 | 1; hy: -1 | 0 | 1 }
export const MIN_SIDE = 1;
export const MAX_SIDE = 16384;

const rad = (d: number) => (d * Math.PI) / 180;
/** Del plano del documento al de la caja sin girar (origen en su centro). */
export function toLocal(b: TBox, x: number, y: number) { const a = rad(-b.rot), dx = x - b.cx, dy = y - b.cy; return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) }; }
export function toDoc(b: TBox, x: number, y: number) { const a = rad(b.rot); return { x: b.cx + x * Math.cos(a) - y * Math.sin(a), y: b.cy + x * Math.sin(a) + y * Math.cos(a) }; }
const clampSide = (n: number) => Math.min(MAX_SIDE, Math.max(MIN_SIDE, n));

/**
 * Arrastra un tirador hasta el punto (px, py) del documento.
 * `keep` mantiene la proporción (Mayús); `center` escala desde el centro (Alt). Los tiradores de borde solo cambian una dimensión,
 * salvo con `keep`, que ajusta la otra en proporción.
 */
export function dragHandle(b: TBox, h: THandle, px: number, py: number, opts: { keep?: boolean; center?: boolean } = {}): TBox {
  const p = toLocal(b, px, py);
  const ax = opts.center ? 0 : (-h.hx * b.w) / 2, ay = opts.center ? 0 : (-h.hy * b.h) / 2; // ancla: el punto que no se mueve
  let w = b.w, hh = b.h;
  if (h.hx) w = opts.center ? Math.abs(p.x) * 2 : Math.abs(p.x - ax);
  if (h.hy) hh = opts.center ? Math.abs(p.y) * 2 : Math.abs(p.y - ay);
  if (opts.keep) {
    const ratio = b.w / b.h;
    if (h.hx && h.hy) { const s = Math.max(w / b.w, hh / b.h); w = b.w * s; hh = b.h * s; }
    else if (h.hx) hh = w / ratio; else w = hh * ratio;
  }
  w = clampSide(w); hh = clampSide(hh);
  // Nuevo centro: con ancla fija, el centro queda a medio camino entre el ancla y el tirador.
  let lx = 0, ly = 0;
  if (!opts.center) {
    const sx = p.x - ax < 0 ? -1 : 1, sy = p.y - ay < 0 ? -1 : 1; // si se cruza el ancla, la caja se voltea hacia el otro lado
    lx = h.hx ? ax + (sx * w) / 2 : 0;
    ly = h.hy ? ay + (sy * hh) / 2 : 0;
  }
  const c = toDoc(b, lx, ly);
  return { ...b, cx: c.x, cy: c.y, w, h: hh };
}

/** Gira la caja para que el punto (px, py) quede en el ángulo que formaba el ratón al empezar. `snap` redondea a múltiplos de 15°. */
export function rotateTo(b: TBox, startAngle: number, startRot: number, px: number, py: number, snap = false): TBox {
  const a = Math.atan2(py - b.cy, px - b.cx);
  let rot = startRot + ((a - startAngle) * 180) / Math.PI;
  if (snap) rot = Math.round(rot / 15) * 15;
  return { ...b, rot: normRot(rot) };
}
export const normRot = (r: number) => { let x = ((r % 360) + 360) % 360; if (x > 180) x -= 360; return Math.round(x * 100) / 100; };

export const moveBox = (b: TBox, dx: number, dy: number): TBox => ({ ...b, cx: b.cx + dx, cy: b.cy + dy });

/** Escala por factores (para los campos numéricos). `keep` aplica el factor de `sx` a ambos. */
export function scaleBox(b: TBox, sx: number, sy: number, keep: boolean): TBox {
  return { ...b, w: clampSide(b.w * sx), h: clampSide(b.h * (keep ? sx : sy)) };
}
