/** Hoja inferior de la tablet en vertical: tres alturas y a cuál se va al soltarla. */
export type Stop = "low" | "mid" | "high";
export const STOPS: Stop[] = ["low", "mid", "high"];

export function stopHeight(stop: Stop, viewportH: number): number {
  // Con la interfaz agrandada quedan menos puntos de alto y la fila de vistazo necesita los mismos: 148 la deja entera.
  if (stop === "low") return viewportH < 1340 && viewportH >= 1100 ? 148 : Math.max(128, Math.round(viewportH * 0.095));
  return Math.round(viewportH * (stop === "mid" ? 0.45 : 0.85));
}

/** `velocity` en px/ms, positiva si la hoja está subiendo: un empujón corto la lleva al siguiente punto. */
export function snapStop(height: number, velocity: number, viewportH: number): Stop {
  const target = height + velocity * 220;
  return STOPS.reduce((best, s) => (Math.abs(stopHeight(s, viewportH) - target) < Math.abs(stopHeight(best, viewportH) - target) ? s : best));
}
