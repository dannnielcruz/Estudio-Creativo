import {
  addCarouselSlide, carouselOfSlide, carouselSlides, moveCarouselSlide, removeCarouselSlide, type Artboard, type Carousel, type StudioDocument,
} from "@estudio/document";
import { useApp } from "../store";
import { useContent } from "./contentStore";

/** Lámina elegida en Contenido (o la primera del primer carrusel si la mesa elegida no es de ninguno). */
export function currentSlide(): { doc: StudioDocument; car: Carousel; ab: Artboard; index: number } | null {
  const doc = useApp.getState().doc; if (!doc) return null;
  const id = useContent.getState().selectedId ?? doc.artboards[0]?.id;
  const car = id ? carouselOfSlide(doc, id) : undefined; if (!car) return null;
  const ab = doc.artboards.find((a) => a.id === id)!;
  return { doc, car, ab, index: car.slideIds.indexOf(ab.id) };
}

const select = (id: string | null) => useContent.getState().set({ selectedId: id });

export function goToSlide(delta: number) {
  const s = currentSlide(); if (!s) return;
  const next = s.car.slideIds[s.index + delta]; if (next) select(next);
}
export function moveSlide(carouselId: string, from: number, to: number) {
  useApp.getState().commit("Mover lámina", (d) => moveCarouselSlide(d, carouselId, from, to));
}
export function moveCurrentSlide(delta: number) {
  const s = currentSlide(); if (!s || s.index + delta < 0 || s.index + delta >= s.car.slideIds.length) return;
  moveSlide(s.car.id, s.index, s.index + delta);
}
export function duplicateCurrentSlide() {
  const s = currentSlide(); if (!s) return;
  useApp.getState().commit("Duplicar lámina", (d) => addCarouselSlide(d, s.car.id, s.ab.id));
  const after = currentSlide(); const next = after?.car.slideIds[s.index + 1]; if (next) select(next);
}
export function removeCurrentSlide() {
  const s = currentSlide(); if (!s || s.car.slideIds.length <= 1) return;
  const near = s.car.slideIds[s.index + 1] ?? s.car.slideIds[s.index - 1];
  useApp.getState().commit("Quitar lámina", (d) => removeCarouselSlide(d, s.car.id, s.ab.id));
  select(near);
}
/** Abre la vista previa del carrusel de la lámina elegida; si no hay ninguna elegida, del primero. */
export function openPreview() {
  const doc = useApp.getState().doc; if (!doc) return;
  let s = currentSlide();
  if (!s) {
    const car = doc.content?.carousels[0];
    const first = car && carouselSlides(doc, car)[0];
    if (!first) { useApp.getState().toast("Crea un carrusel para ver su vista previa."); return; }
    select(first.id); s = currentSlide();
  }
  if (s) useContent.getState().set({ view: "crear", tab: "redes", preview: true });
}
