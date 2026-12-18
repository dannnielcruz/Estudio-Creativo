import { useEffect, type RefObject } from "react";

/** Alt/Opción o Mayús + rueda desplazan hacia los lados (izquierda-derecha) en lugar de arriba-abajo. */
export const sideways = (e: { altKey: boolean; shiftKey: boolean }) => e.altKey || e.shiftKey;

/** Desplazamiento (dx, dy) de una rueda: con Alt/Mayús todo el giro se convierte en horizontal (macOS ya intercambia los ejes con Mayús: se usa el mayor). */
export function wheelDelta(e: { altKey: boolean; shiftKey: boolean; deltaX: number; deltaY: number }): [number, number] {
  if (!sideways(e)) return [e.deltaX, e.deltaY];
  return [Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY, 0];
}

/** Zonas con barras de desplazamiento propias (líneas de tiempo, escenarios): Alt/Mayús + rueda mueve el scroll horizontal. */
export function useSidewaysWheel(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const h = (e: WheelEvent) => {
      if (!sideways(e) || e.ctrlKey || e.metaKey) return;
      e.preventDefault(); el.scrollLeft += wheelDelta(e)[0];
    };
    el.addEventListener("wheel", h, { passive: false }); return () => el.removeEventListener("wheel", h);
  });
}
