import { useEffect, useRef, type RefObject } from "react";
import { kindOf } from "./penInput";
import { VelocityTracker } from "../anim/gesture";
import { fling } from "../anim/fling";

const INTERACTIVE = ".clip,.tl-head,.tl-ruler,.mt-ruler,.kf,.mt-life,.handle,button,input,select,textarea,[data-no-pan]";

/** Razón de zoom y ancla de un pellizco entre dos puntos (puro, probado). */
export function pinchStep(prev: [number, number, number, number], next: [number, number, number, number]) {
  const d = (p: [number, number, number, number]) => Math.hypot(p[2] - p[0], p[3] - p[1]);
  const a = d(prev), b = d(next);
  return { ratio: a > 0 && b > 0 ? b / a : 1, anchorX: (next[0] + next[2]) / 2 };
}

/**
 * Gestos táctiles de una zona con desplazamiento (líneas de tiempo): un dedo sobre una zona vacía la desplaza en ambos ejes y
 * dos dedos hacen zoom horizontal con pellizco. Lo demás (clips, asas, cabezal, fotogramas) sigue recibiendo el puntero.
 * Requiere `touch-action: none` en la zona.
 */
export function useTimelineTouch(ref: RefObject<HTMLElement | null>, onPinch: (ratio: number, anchorX: number) => void) {
  const cb = useRef(onPinch); cb.current = onPinch;
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const pts = new Map<number, { x: number; y: number }>();
    let panId: number | null = null; let last = { x: 0, y: 0 }; let pinching = false;
    const speed = new VelocityTracker(); let coast = () => {};
    // Posición con decimales: `scrollLeft` redondea y al final de la inercia se comería los pasos pequeños.
    const glide = () => {
      let x = el.scrollLeft, y = el.scrollTop;
      return (dx: number, dy: number) => {
        const nx = Math.max(0, Math.min(el.scrollWidth - el.clientWidth, x - dx)), ny = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, y - dy));
        const moved = nx !== x || ny !== y;
        x = nx; y = ny; el.scrollLeft = x; el.scrollTop = y;
        return moved;
      };
    };
    const pair = (): [number, number, number, number] | null => { const a = [...pts.values()]; return a.length >= 2 ? [a[0].x, a[0].y, a[1].x, a[1].y] : null; };
    const down = (e: PointerEvent) => {
      if (kindOf(e) !== "touch") return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size >= 2) { pinching = true; panId = null; e.stopPropagation(); return; }
      if (!(e.target as HTMLElement).closest?.(INTERACTIVE)) { panId = e.pointerId; last = { x: e.clientX, y: e.clientY }; speed.reset(); speed.add(e.clientX, e.clientY, e.timeStamp); }
    };
    const move = (e: PointerEvent) => {
      if (kindOf(e) !== "touch" || !pts.has(e.pointerId)) return;
      if (pinching) {
        const before = pair(); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); const after = pair();
        if (before && after) { const r = el.getBoundingClientRect(); const s = pinchStep(before, after); if (s.ratio !== 1) cb.current(s.ratio, s.anchorX - r.left); }
        e.stopPropagation(); return;
      }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (e.pointerId === panId) { speed.add(e.clientX, e.clientY, e.timeStamp); el.scrollLeft -= e.clientX - last.x; el.scrollTop -= e.clientY - last.y; last = { x: e.clientX, y: e.clientY }; }
    };
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); if (e.pointerId === panId) { panId = null; if (e.type === "pointerup") coast = fling(speed.get(e.timeStamp), glide()); } if (pts.size < 2) pinching = false; };
    el.addEventListener("pointerdown", down, true); el.addEventListener("pointermove", move, true);
    el.addEventListener("pointerup", up, true); el.addEventListener("pointercancel", up, true);
    return () => { coast(); el.removeEventListener("pointerdown", down, true); el.removeEventListener("pointermove", move, true); el.removeEventListener("pointerup", up, true); el.removeEventListener("pointercancel", up, true); };
  }, [ref]);
}
