import { describe, expect, it } from "vitest";
import {
  FILE_VERSION, addAsset, addBrandLogo, addDeck, addSlide, bookPages, buildBrandManual, contentOf, createDocument, deckPages, deckSlides, decksOf, duplicateSlide,
  layersInArtboard, moveSlide, newAsset, removeDeck, removeSlide, setBrandName, validateDocument, SLIDE_LAYOUTS,
} from "./index";

const base = () => createDocument({ name: "p", width: 800, height: 600 } as never);
const reread = (d: ReturnType<typeof base>) => validateDocument(JSON.parse(JSON.stringify(d)), FILE_VERSION);

describe("presentaciones", () => {
  it("crea, ordena, duplica y quita láminas sin tocar las páginas del documento", () => {
    let d = base();
    const pages = bookPages(d).length;
    const made = addDeck(d, { name: "Propuesta" }); d = made.doc;
    for (const l of SLIDE_LAYOUTS) d = addSlide(d, made.deck.id, l.id).doc;
    let deck = decksOf(d)[0];
    expect(deck.slides).toHaveLength(SLIDE_LAYOUTS.length);
    expect(bookPages(d)).toHaveLength(pages);
    for (const ab of deckSlides(d, deck)) expect(layersInArtboard(d, ab).length).toBeGreaterThan(0);
    d = moveSlide(d, deck.id, deck.slides[0], 2);
    expect(decksOf(d)[0].slides[2]).toBe(deck.slides[0]);
    d = duplicateSlide(d, deck.id, deck.slides[1]).doc;
    expect(decksOf(d)[0].slides).toHaveLength(SLIDE_LAYOUTS.length + 1);
    deck = decksOf(d)[0];
    d = removeSlide(d, deck.id, deck.slides[0]);
    expect(decksOf(d)[0].slides).toHaveLength(SLIDE_LAYOUTS.length);
    expect(deckPages(d, deck.id)).toHaveLength(SLIDE_LAYOUTS.length);
    expect(decksOf(reread(d))[0]).toEqual(decksOf(d)[0]);
    d = removeDeck(d, deck.id);
    expect(decksOf(d)).toHaveLength(0);
    expect(d.layers).toHaveLength(0);
  });

  it("genera el manual desde el kit y al repetirlo lo reemplaza", () => {
    let d = setBrandName(base(), "Marea");
    const logo = newAsset("data:image/png;base64,AAAA", 400, 200);
    d = addBrandLogo(addAsset(d, logo), logo, "Marea principal");
    const a = buildBrandManual(d, { deckId: "manual01" });
    const names = deckSlides(a.doc, a.deck).map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining(["Portada", "Contenido", "Logotipo", "Área y tamaño", "Sobre fondos", "Usos incorrectos", "Colores", "Combinaciones", "Tipografía", "Jerarquía", "Aplicaciones", "Cierre"]));
    expect(a.doc.layers.some((l) => l.kind === "text" && l.text.includes("HEX #"))).toBe(true);
    expect(a.doc.layers.some((l) => l.kind === "raster" && l.assetId === logo.id)).toBe(true);
    const b = buildBrandManual(a.doc, { deckId: "manual01" });
    expect(decksOf(b.doc)).toHaveLength(1);
    expect(b.doc.layers).toHaveLength(a.doc.layers.length);
    expect(b.doc.artboards).toHaveLength(a.doc.artboards.length);
    expect(decksOf(reread(b.doc))[0].slides).toEqual(b.deck.slides);
  });

  it("funciona sin logotipo y descarta referencias rotas al abrir", () => {
    const m = buildBrandManual(base());
    expect(m.deck.slides.length).toBeGreaterThan(8);
    const raw = JSON.parse(JSON.stringify(m.doc));
    raw.content.decks.push({ id: "x", name: "rota", slides: ["no-existe", m.deck.slides[0]] });
    const back = validateDocument(raw, FILE_VERSION);
    expect(contentOf(back).decks![1].slides).toEqual([]);
  });
});
