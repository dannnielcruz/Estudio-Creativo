import { create } from "zustand";

interface Pt { x: number; y: number }

/** Medida de la herramienta Regla: dos puntos en coordenadas del documento. */
interface MeasureState { a: Pt | null; b: Pt | null; set(p: { a: Pt | null; b: Pt | null }): void }
export const useMeasure = create<MeasureState>((set) => ({ a: null, b: null, set: (p) => set(p) }));

/** Distancia, desplazamientos y ángulo (0° a la derecha, positivo hacia arriba, como en Photoshop). */
export function measure(a: Pt, b: Pt) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  let ang = (Math.atan2(-dy, dx) * 180) / Math.PI;
  if (Object.is(ang, -0)) ang = 0;
  return { dx, dy, len, ang };
}
export const measureText = (a: Pt, b: Pt) => {
  const m = measure(a, b); const f = (n: number) => (Math.round(n * 10) / 10).toString().replace(".", ",");
  return `D: ${f(m.len)} px · Á: ${f(m.ang)}° · ΔX: ${f(m.dx)} · ΔY: ${f(m.dy)}`;
};
