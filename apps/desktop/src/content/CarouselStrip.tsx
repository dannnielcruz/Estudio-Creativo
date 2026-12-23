import { useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { carouselSlides, contentOf, type Artboard, type Carousel, type StudioDocument } from "@estudio/document";
import { Icon } from "../components/Icon";
import { ArtboardCanvas, fitBox } from "./artboardRender";
import { useContent } from "./contentStore";
import { duplicateCurrentSlide, moveSlide, removeCurrentSlide } from "./carouselActions";

function Thumb({ doc, ab, selected, label, children, ...rest }: { doc: StudioDocument; ab: Artboard; selected: boolean; label: string; children?: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  const set = useContent((s) => s.set);
  const b = fitBox(ab.width, ab.height, 92, 68, 1);
  return (
    <div {...rest} className={"ct-slot " + (rest.className ?? "")}>
      <button role="option" aria-selected={selected} className={"ct-thumb" + (selected ? " on" : "")} data-testid="artboard-thumb" data-name={ab.name} onClick={() => set({ selectedId: ab.id })} title={`${ab.name} · ${ab.width}×${ab.height}`}>
        <span className="ct-thumb-art"><ArtboardCanvas doc={doc} ab={ab} width={b.width} height={b.height} /></span>
        <small>{label}</small>
      </button>
      {children}
    </div>
  );
}

/** Láminas de un carrusel: se reordenan arrastrando (con el ratón desde la miniatura; con el dedo desde el asa). */
function Group({ doc, car, selected }: { doc: StudioDocument; car: Carousel; selected: string }) {
  const slides = carouselSlides(doc, car);
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number; dx: number } | null>(null);
  const start = useRef<{ x: number; from: number; centers: number[]; id: number } | null>(null);
  const on = slides.some((s) => s.id === selected);

  const down = (from: number) => (e: RPointerEvent<HTMLDivElement>) => {
    const grip = (e.target as Element).closest(".ct-grip");
    if (e.button !== 0 || (e.pointerType === "touch" && !grip)) return;
    const centers = [...ref.current!.querySelectorAll<HTMLElement>(".ct-slot")].map((n) => { const r = n.getBoundingClientRect(); return r.left + r.width / 2; });
    start.current = { x: e.clientX, from, centers, id: e.pointerId };
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const s = start.current; if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    if (!drag && Math.abs(dx) < 8) return;
    if (!drag) e.currentTarget.setPointerCapture(e.pointerId);
    const at = s.centers[s.from] + dx;
    let to = 0;
    for (let i = 0; i < s.centers.length; i++) if (i !== s.from && s.centers[i] < at) to++;
    setDrag({ from: s.from, to, dx });
  };
  const up = () => {
    const d = drag; start.current = null; setDrag(null);
    if (d && d.from !== d.to) moveSlide(car.id, d.from, d.to);
  };

  return (
    <div className={"ct-group" + (on ? " on" : "")} role="group" aria-label={car.name} ref={ref} data-testid="carousel-strip">
      {slides.map((s, i) => (
        <Thumb key={s.id} doc={doc} ab={s} selected={s.id === selected} label={`${i + 1}/${slides.length}`}
          className={drag?.from === i ? "dragging" : drag && drag.to === i ? (drag.to > drag.from ? "drop-after" : "drop-before") : ""}
          style={drag?.from === i ? { transform: `translateX(${drag.dx}px)` } : undefined}
          onPointerDown={down(i)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <span className="ct-grip" aria-hidden data-testid="slide-grip"><Icon name="grip" size={14} /></span>
        </Thumb>
      ))}
      {on && (
        <div className="ct-group-actions">
          <button className="btn sm icon" aria-label="Duplicar lámina" title="Duplicar lámina" data-testid="strip-duplicate" onClick={duplicateCurrentSlide}><Icon name="copy" size={15} /></button>
          <button className="btn sm icon" aria-label="Quitar lámina" title="Quitar lámina" data-testid="strip-remove" disabled={slides.length <= 1} onClick={removeCurrentSlide}><Icon name="trash" size={15} /></button>
        </div>
      )}
    </div>
  );
}

/** Todas las mesas del proyecto; las de un carrusel van juntas y en su orden. */
export function ArtboardStrip({ doc, selected }: { doc: StudioDocument; selected: string }) {
  const cars = contentOf(doc).carousels;
  const done = new Set<string>();
  const items: ReactNode[] = [];
  for (const a of doc.artboards) {
    const car = cars.find((c) => c.slideIds.includes(a.id));
    if (!car) {
      const master = cars.some((c) => c.masterId === a.id);
      items.push(<Thumb key={a.id} doc={doc} ab={a} selected={a.id === selected} label={master ? "Maestra" : a.name} />);
    } else if (!done.has(car.id)) {
      done.add(car.id);
      items.push(<Group key={car.id} doc={doc} car={car} selected={selected} />);
    }
  }
  return <div className="ct-strip" role="listbox" aria-label="Mesas del proyecto">{items}</div>;
}
