/**
 * Giro de la vista del lienzo (Foto y Vector). Es solo de pantalla: no toca el documento ni la exportación.
 * El zoom y el desplazamiento se siguen calculando sin girar; el giro se aplica alrededor del centro del visor.
 */
export interface Pt { x: number; y: number }

/** Gira `p` alrededor de `c` los grados indicados. */
export function rotateAbout(p: Pt, c: Pt, deg: number): Pt {
  if (!deg) return { x: p.x, y: p.y };
  const a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a), dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

/** Punto de pantalla → coordenadas del visor sin girar. */
export function viewPoint(e: { clientX: number; clientY: number }, vp: Element, rot = 0): Pt {
  const r = vp.getBoundingClientRect();
  return rotateAbout({ x: e.clientX - r.left, y: e.clientY - r.top }, { x: r.width / 2, y: r.height / 2 }, -rot);
}

/** Desplazamiento en pantalla → desplazamiento sin girar. */
export const viewDelta = (dx: number, dy: number, rot = 0): Pt => rotateAbout({ x: dx, y: dy }, { x: 0, y: 0 }, -rot);

/** Giro necesario antes de empezar a girar, para que un pellizco de zoom no tuerza la vista. */
export const ROTATE_THRESHOLD = 10;
/** Imán a 0°. */
export const ROTATE_SNAP = 5;

/** Deja el ángulo en (-180, 180] y lo pega a 0° si está cerca. */
export function snapAngle(deg: number): number {
  const d = ((((deg + 180) % 360) + 360) % 360) - 180;
  return Math.abs(d) < ROTATE_SNAP ? 0 : d === -180 ? 180 : d;
}
