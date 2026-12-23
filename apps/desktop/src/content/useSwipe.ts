import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Spring, fromResponse } from "../anim/spring";
import { reducedMotion } from "../anim/reduced";

const SPEC = fromResponse(0.38, 0.86);

/** Deslizar entre `count` páginas de `width` px: arrastre 1:1, inercia y ajuste a la página. */
export function useSwipe(count: number, width: number, start = 0) {
  const [index, setIndex] = useState(Math.max(0, Math.min(count - 1, start)));
  const track = useRef<HTMLDivElement>(null);
  const spring = useRef(new Spring(SPEC, -index * width));
  const raf = useRef(0);
  const drag = useRef<{ id: number; x: number; from: number; last: number; t: number; v: number } | null>(null);
  const last = Math.max(0, count - 1);

  const paint = useCallback(() => { if (track.current) track.current.style.transform = `translate3d(${spring.current.value}px,0,0)`; }, []);
  const run = useCallback(() => {
    cancelAnimationFrame(raf.current);
    let t = performance.now();
    const tick = (now: number) => {
      const done = spring.current.advance(Math.min(0.064, Math.max(0, (now - t) / 1000)));
      t = now; paint();
      if (!done) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [paint]);
  const goTo = useCallback((i: number, velocity?: number) => {
    const n = Math.max(0, Math.min(last, i));
    setIndex(n);
    if (reducedMotion()) { spring.current.set(-n * width); paint(); return; }
    spring.current.to(-n * width, velocity); run();
  }, [width, last, paint, run]);

  // al cambiar el ancho (girar la tablet) la página actual se queda en su sitio
  useEffect(() => { spring.current.set(-Math.min(index, last) * width); paint(); }, [width, last]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    cancelAnimationFrame(raf.current);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, from: spring.current.value, last: e.clientX, t: e.timeStamp, v: 0 };
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    const dt = e.timeStamp - d.t;
    if (dt > 0) d.v = ((e.clientX - d.last) / dt) * 1000;
    d.last = e.clientX; d.t = e.timeStamp;
    let x = d.from + e.clientX - d.x;
    // resistencia en los extremos
    if (x > 0) x *= 0.35; else if (x < -last * width) x = -last * width + (x + last * width) * 0.35;
    spring.current.set(x); paint();
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const v = e.timeStamp - d.t > 100 ? 0 : d.v;
    const from = Math.round(-d.from / width);
    const projected = -(spring.current.value + v * 0.2) / width;
    goTo(Math.max(from - 1, Math.min(from + 1, Math.round(projected))), v);
  };

  return { index: Math.min(index, last), last, goTo, track, handlers: { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up } };
}
