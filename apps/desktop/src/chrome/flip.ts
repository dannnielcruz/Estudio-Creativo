import { useLayoutEffect, useRef } from "react";
import { reducedMotion } from "../anim/reduced";
import { springTiming } from "../anim/tokens";

export { reducedMotion };

/**
 * FLIP: anima (solo `transform` y `opacity`) los hijos con `data-flip="<id>"` de un contenedor cuando cambia la lista:
 * los que se mueven se deslizan a su sitio y los nuevos aparecen. `deps` debe cambiar cuando cambie el orden/lista.
 */
export function useFlip<T extends HTMLElement>(deps: unknown[]) {
  const ref = useRef<T>(null);
  const prev = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const root = ref.current; if (!root) return;
    const base = root.getBoundingClientRect();
    const els = Array.from(root.querySelectorAll<HTMLElement>("[data-flip]"));
    // Posición relativa al contenedor: desplazar el panel no cuenta como movimiento.
    const next = new Map(els.map((el) => { const r = el.getBoundingClientRect(); return [el.dataset.flip!, { x: r.left - base.left, y: r.top - base.top }]; }));
    // Si no queda ninguno de antes (otro proyecto), no se anima nada.
    const known = els.some((el) => prev.current.has(el.dataset.flip!));
    if (known && !reducedMotion() && els.length < 200) {
      for (const el of els) {
        const was = prev.current.get(el.dataset.flip!), now = next.get(el.dataset.flip!)!;
        if (!was) el.animate([{ opacity: 0, transform: "scale(.94)" }, { opacity: 1, transform: "none" }], springTiming("standard"));
        else if (Math.abs(was.x - now.x) >= 1 || Math.abs(was.y - now.y) >= 1) el.animate([{ transform: `translate(${was.x - now.x}px, ${was.y - now.y}px)` }, { transform: "none" }], springTiming("smooth"));
      }
    }
    prev.current = next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}
