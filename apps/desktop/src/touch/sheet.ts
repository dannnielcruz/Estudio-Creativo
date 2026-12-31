/** Hoja inferior de la tablet en vertical: tres alturas y a cuál se va al soltarla. */
export type Stop = "low" | "mid" | "high";
export const STOPS: Stop[] = ["low", "mid", "high"];

export function stopHeight(stop: Stop, viewportH: number): number {
  if (stop === "low") return Math.max(128, Math.round(viewportH * 0.095));
  return Math.round(viewportH * (stop === "mid" ? 0.45 : 0.85));
}

/** `velocity` en px/ms, positiva si la hoja está subiendo: un empujón corto la lleva al siguiente punto. */
export function snapStop(height: number, velocity: number, viewportH: number): Stop {
  const target = height + velocity * 220;
  return STOPS.reduce((best, s) => (Math.abs(stopHeight(s, viewportH) - target) < Math.abs(stopHeight(best, viewportH) - target) ? s : best));
}
