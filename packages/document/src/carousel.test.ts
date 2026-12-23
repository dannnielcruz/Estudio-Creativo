import { describe, expect, it } from "vitest";
import {
  addCarouselMaster, addCarouselSlide, addSpanElement, captionText, carouselSlides, contentOf, createCarousel, createDocument, layersInArtboard, moveCarouselSlide,
  normalizeContent, parseHashtags, removeCarouselSlide, setCarouselText, setSlideAlt, setSlideMaster, textLayersIn, visibleLayers, type StudioDocument,
} from "./index";

const make = (n = 4) => createCarousel(createDocument({ width: 100, height: 100 }), { slides: n, name: "Verano" });
const car = (d: StudioDocument) => contentOf(d).carousels[0];
const slides = (d: StudioDocument) => carouselSlides(d, car(d));
const contiguous = (d: StudioDocument) => slides(d).forEach((s, i, all) => { if (i) expect(s.x).toBe(all[i - 1].x + all[i - 1].width); });
const indicator = (d: StudioDocument) => slides(d).map((s) => textLayersIn(d, s.id).find((l) => l.name === "Indicador")!.text);

describe("carrusel como tira", () => {
  it("las láminas quedan pegadas y siguen así al mover, duplicar y quitar", () => {
    let d = make().doc;
    contiguous(d);
    const second = slides(d)[1].id;
    const before = layersInArtboard(d, slides(d)[1]).length;
    d = moveCarouselSlide(d, car(d).id, 1, 3);
    contiguous(d);
    expect(slides(d)[3].id).toBe(second);
    expect(layersInArtboard(d, slides(d)[3])).toHaveLength(before);
    d = addCarouselSlide(d, car(d).id, slides(d)[0].id);
    contiguous(d);
    expect(indicator(d)).toEqual(["1/5", "2/5", "3/5", "4/5", "5/5"]);
    d = removeCarouselSlide(d, car(d).id, slides(d)[2].id);
    contiguous(d);
    expect(indicator(d)).toEqual(["1/4", "2/4", "3/4", "4/4"]);
  });

  it("un elemento que cruza se ve en las dos láminas, encima de sus fondos, y no es de ninguna", () => {
    let d = make(3).doc;
    const r = addSpanElement(d, car(d).id, slides(d)[0].id, "banda");
    d = r.doc;
    const id = r.layer!.id;
    const [a, b, c] = slides(d);
    for (const s of [a, b]) {
      expect(layersInArtboard(d, s).some((l) => l.id === id)).toBe(false);
      const seen = visibleLayers(d, s).map((l) => l.id);
      expect(seen.indexOf(id)).toBeGreaterThan(0);
    }
    expect(visibleLayers(d, c).some((l) => l.id === id)).toBe(false);
  });

  it("al insertar o quitar láminas el cruce acompaña a las que vienen detrás", () => {
    let d = make(4).doc;
    d = addSpanElement(d, car(d).id, slides(d)[2].id, "banda").doc;
    const id = car(d).span![0];
    const rel = () => d.layers.find((l) => l.id === id)!.x - slides(d)[0].x;
    const x = rel();
    d = addCarouselSlide(d, car(d).id, slides(d)[0].id);
    expect(rel()).toBe(x + 1080);
    d = removeCarouselSlide(d, car(d).id, slides(d)[0].id);
    expect(rel()).toBe(x);
  });

  it("en el lienzo común el fondo de una lámina duplicada no tapa lo que cruza", () => {
    let d = make(3).doc;
    d = addSpanElement(d, car(d).id, slides(d)[0].id, "banda").doc;
    d = addCarouselSlide(d, car(d).id, slides(d)[0].id);
    const span = d.layers.findIndex((l) => l.id === car(d).span![0]);
    const bgs = d.layers.map((l, i) => (l.name === "Fondo" ? i : -1)).filter((i) => i >= 0);
    expect(bgs).toHaveLength(4);
    expect(Math.max(...bgs)).toBeLessThan(span);
  });

  it("la maestra se dibuja en cada lámina salvo las que la desactivan", () => {
    let d = make(3).doc;
    d = addCarouselMaster(d, car(d).id).doc;
    const [a, b] = slides(d);
    d = setSlideMaster(d, car(d).id, b.id, false);
    const names = (id: string) => visibleLayers(d, d.artboards.find((x) => x.id === id)!).map((l) => l.name);
    expect(names(a.id)).toContain("Cuenta");
    expect(names(b.id)).not.toContain("Cuenta");
  });

  it("el texto de la publicación se guarda, se limpia al quitar la lámina y sobrevive a la validación", () => {
    let d = make(3).doc;
    const [a, b] = slides(d);
    d = setCarouselText(d, car(d).id, { caption: "Llegó el verano", hashtags: "moda, #Verano moda" });
    d = setSlideAlt(setSlideAlt(d, car(d).id, a.id, "Portada naranja"), car(d).id, b.id, "Paso uno");
    expect(captionText(car(d))).toBe("Llegó el verano\n\n#moda #Verano\n\nTexto alternativo por lámina:\n1. Portada naranja\n2. Paso uno\n");
    d = addCarouselMaster(addSpanElement(d, car(d).id, a.id, "circulo").doc, car(d).id).doc;
    expect(normalizeContent(JSON.parse(JSON.stringify(d.content)), d)!.carousels[0]).toEqual(car(d));
    d = removeCarouselSlide(d, car(d).id, b.id);
    expect(Object.keys(car(d).alt!)).toEqual([a.id]);
  });

  it("hashtags", () => expect(parseHashtags("  #uno,dos  #Uno ##tres! ")).toEqual(["#uno", "#dos", "#tres"]));
});
