import { useLayoutEffect, useRef } from "react";

/** Prefiere movimiento reducido: sin desplazamientos ni escalas. */
export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * FLIP: anima (solo `transform`) los hijos con `data-flip="<id>"` de un contenedor cuando cambia su orden.
 * `deps` debe cambiar cuando cambie el orden/lista.
 */
export function useFlip<T extends HTMLElement>(deps: unknown[], duration = 260) {
  const ref = useRef<T>(null);
  const prev = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const root = ref.current; if (!root) return;
    const next = new Map<string, number>();
    const els = Array.from(root.querySelectorAll<HTMLElement>("[data-flip]"));
    for (const el of els) next.set(el.dataset.flip!, el.getBoundingClientRect().top);
    if (!reducedMotion()) {
      for (const el of els) {
        const was = prev.current.get(el.dataset.flip!); const now = next.get(el.dataset.flip!)!;
        if (was === undefined || Math.abs(was - now) < 1) continue;
        el.animate([{ transform: `translateY(${was - now}px)` }, { transform: "translateY(0)" }], { duration, easing: "cubic-bezier(.32,.72,0,1)" });
      }
    }
    prev.current = next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}
