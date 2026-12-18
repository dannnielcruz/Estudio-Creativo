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

/**
 * Factor de zoom de un evento de rueda, proporcional al giro y acotado por evento:
 * una muesca de ratón (~100 px) acerca ~13 % (como un paso de zoom) y el trackpad es fino y continuo.
 */
export function zoomFactor(e: { deltaY: number; deltaMode?: number }): number {
  const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 100 : e.deltaY;
  const notch = Math.abs(dy) >= 50; // ratón con muescas
  const k = notch ? 0.0012 : 0.01; const lim = notch ? 120 : 30;
  return Math.exp(-Math.max(-lim, Math.min(lim, dy)) * k);
}
