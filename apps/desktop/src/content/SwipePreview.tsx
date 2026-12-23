import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { brandOf, carouselSlides, parseHashtags, type Carousel, type StudioDocument } from "@estudio/document";
import { useSwipe } from "./useSwipe";
import { Icon } from "../components/Icon";
import { ArtboardCanvas, fitBox } from "./artboardRender";
import { useContent } from "./contentStore";

/** Cómo se ve el carrusel al deslizarlo: arrastre 1:1, inercia y ajuste a la lámina. Marco genérico, sin imitar ninguna app. */
export function SwipePreview({ doc, car, start }: { doc: StudioDocument; car: Carousel; start: number }) {
  const slides = carouselSlides(doc, car);
  const set = useContent((s) => s.set);
  const [win, setWin] = useState({ w: window.innerWidth, h: window.innerHeight });
  const close = useRef<HTMLButtonElement>(null);
  const first = slides[0];
  const box = fitBox(first.width, first.height, Math.min(420, win.w - 64), Math.max(160, win.h - 300), 1);
  const { index, last, goTo, track, handlers } = useSwipe(slides.length, box.width, start);

  useEffect(() => { const h = () => setWin({ w: window.innerWidth, h: window.innerHeight }); window.addEventListener("resize", h); return () => window.removeEventListener("resize", h); }, []);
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
        <div className="ct-swipe" style={{ width: box.width, height: box.height }} data-testid="preview-swipe" {...handlers}>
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
