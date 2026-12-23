import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { createPortal } from "react-dom";
import { brandOf, carouselSlides, parseHashtags, type Carousel, type StudioDocument } from "@estudio/document";
import { Spring, fromResponse } from "../anim/spring";
import { reducedMotion } from "../anim/reduced";
import { Icon } from "../components/Icon";
import { ArtboardCanvas, fitBox } from "./artboardRender";
import { useContent } from "./contentStore";

const SPEC = fromResponse(0.38, 0.86);

/** Cómo se ve el carrusel al deslizarlo: arrastre 1:1, inercia y ajuste a la lámina. Marco genérico, sin imitar ninguna app. */
export function SwipePreview({ doc, car, start }: { doc: StudioDocument; car: Carousel; start: number }) {
  const slides = carouselSlides(doc, car);
  const set = useContent((s) => s.set);
  const [win, setWin] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [index, setIndex] = useState(Math.max(0, start));
  const track = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const first = slides[0];
  const box = fitBox(first.width, first.height, Math.min(420, win.w - 64), Math.max(160, win.h - 300), 1);
  const spring = useRef(new Spring(SPEC, -Math.max(0, start) * box.width));
  const raf = useRef(0);
  const drag = useRef<{ id: number; x: number; from: number; last: number; t: number; v: number } | null>(null);
  const last = slides.length - 1;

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
    if (reducedMotion()) { spring.current.set(-n * box.width); paint(); return; }
    spring.current.to(-n * box.width, velocity); run();
  }, [box.width, last, paint, run]);

  useEffect(() => { const h = () => setWin({ w: window.innerWidth, h: window.innerHeight }); window.addEventListener("resize", h); return () => window.removeEventListener("resize", h); }, []);
  // al cambiar el ancho (girar la tablet) la lámina actual se queda en su sitio
  useEffect(() => { spring.current.set(-index * box.width); paint(); }, [box.width]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => before?.focus?.();
  }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") set({ preview: false });
      else if (e.key === "ArrowRight") goTo(index + 1);
      else if (e.key === "ArrowLeft") goTo(index - 1);
      else if (e.key === "Tab") return;
      else if (e.key === "Enter" || e.key === " ") return;
      e.preventDefault(); e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [goTo, index, set]);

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
    if (x > 0) x *= 0.35; else if (x < -last * box.width) x = -last * box.width + (x + last * box.width) * 0.35;
    spring.current.set(x); paint();
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const v = e.timeStamp - d.t > 100 ? 0 : d.v;
    const from = Math.round(-d.from / box.width);
    const projected = -(spring.current.value + v * 0.2) / box.width;
    goTo(Math.max(from - 1, Math.min(from + 1, Math.round(projected))), v);
  };

  const kit = brandOf(doc);
  const tags = parseHashtags(car.hashtags ?? "").join(" ");
  return createPortal(
    <div className="ct-pv" role="dialog" aria-modal="true" aria-label="Vista previa del carrusel" data-testid="swipe-preview" onPointerDown={(e) => { if (e.target === e.currentTarget) set({ preview: false }); }}>
      <div className="ct-phone" style={{ width: box.width + 24 }}>
        <div className="ct-phone-top">
          <span className="ct-avatar" aria-hidden>{kit.name.slice(0, 1).toUpperCase()}</span>
          <strong>{kit.name}</strong>
          <span className="grow" />
          <span className="ct-count" data-testid="preview-count" aria-live="polite">{index + 1}/{slides.length}</span>
          <button ref={close} className="btn sm icon" aria-label="Cerrar vista previa" onClick={() => set({ preview: false })}><Icon name="x" size={16} /></button>
        </div>
        <div className="ct-swipe" style={{ width: box.width, height: box.height }} data-testid="preview-swipe" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <div className="ct-track" ref={track}>
            {slides.map((s, i) => (
              <div key={s.id} className="ct-page" style={{ width: box.width, height: box.height }} aria-hidden={i !== index}>
                {Math.abs(i - index) <= 2 && <ArtboardCanvas doc={doc} ab={s} width={box.width} height={box.height} label={car.alt?.[s.id] || `Lámina ${i + 1}`} />}
              </div>
            ))}
          </div>
        </div>
        <div className="ct-dots">
          <button className="btn sm icon" aria-label="Lámina anterior" disabled={index === 0} onClick={() => goTo(index - 1)}><Icon name="stepBack" size={14} /></button>
          {slides.map((s, i) => <button key={s.id} className={"ct-pip" + (i === index ? " on" : "")} aria-label={`Ir a la lámina ${i + 1}`} aria-current={i === index} data-clickable onClick={() => goTo(i)} />)}
          <button className="btn sm icon" aria-label="Lámina siguiente" disabled={index === last} onClick={() => goTo(index + 1)}><Icon name="stepFwd" size={14} /></button>
        </div>
        <div className="ct-pv-text" data-testid="preview-caption">
          {car.caption?.trim() ? <p>{car.caption}</p> : <p className="muted">Sin texto de publicación todavía.</p>}
          {tags && <p className="ct-tags">{tags}</p>}
        </div>
      </div>
    </div>,
    document.querySelector(".app") ?? document.body,
  );
}
