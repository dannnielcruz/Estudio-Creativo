/** Paneles de abajo en vertical: límites al cambiar su alto arrastrando. */
export const DOCK_MIN = 56; // solo la cabecera: plegados
export const DOCK_SNAP = 140; // por debajo de esto no cabe nada útil: se pliegan

export function clampDock(h: number, viewportH: number): number {
  if (h < DOCK_SNAP) return DOCK_MIN;
  return Math.round(Math.min(h, viewportH * 0.55));
}
