import { describe, expect, it } from "vitest";
import {
  DECK_TEMPLATES, ELEMENTS, FILE_VERSION, VIDEO_TEMPLATES, addDeckFromTemplate, addVideoTemplate, applyBrand, brandOf, brandStatus, createDocument,
  decksOf, insertElement, parseBrandFile, savedFromDoc, serializeBrandFile, setBrandName, unlinkBrand, ignoreBrandUpdate, linkBrand, validateDocument,
} from "./index";

const base = () => createDocument({ name: "p", width: 800, height: 600 } as never);
const reread = (d: ReturnType<typeof base>) => validateDocument(JSON.parse(JSON.stringify(d)), FILE_VERSION);

describe("marcas guardadas", () => {
  it("guarda, avisa del cambio sin aplicarlo, y viaja por archivo", () => {
    const source = setBrandName(base(), "Acme");
    const saved = savedFromDoc(source, { id: "brand_1", now: 1 });
    const project = applyBrand(base(), saved);
    expect(brandOf(project).name).toBe("Acme");
    expect(brandStatus(project, saved).link).toBe("linked");
    const newer = savedFromDoc(setBrandName(source, "Acme Dos"), { id: "brand_1", now: 2 });
    expect(brandStatus(project, newer).libraryChanged).toBe(true);
    expect(brandOf(project).name).toBe("Acme");
    expect(brandStatus(ignoreBrandUpdate(project, newer.hash), newer).libraryChanged).toBe(false);
    expect(brandStatus(unlinkBrand(project), newer).link).toBe("none");
    expect(brandOf(reread(linkBrand(project, saved))).source?.id).toBe("brand_1");
    const back = parseBrandFile(serializeBrandFile(saved));
    expect(back.id).toBe("brand_1");
    expect(back.kit.name).toBe("Acme");
    expect(() => parseBrandFile("{}")).toThrow();
  });
});

describe("plantillas y elementos", () => {
  it.each(DECK_TEMPLATES.map((t) => t.id))("presentación %s es válida y se relee", (id) => {
    const d = addDeckFromTemplate(base(), id, { id: "deck_t", name: "T" }).doc;
    expect(decksOf(d)[0].slides.length).toBeGreaterThanOrEqual(6);
    expect(JSON.parse(JSON.stringify(decksOf(reread(d))[0]))).toEqual(JSON.parse(JSON.stringify(decksOf(d)[0])));
  });
  it.each(VIDEO_TEMPLATES.map((t) => t.id))("video %s pone clips que se releen", (id) => {
    const d = addVideoTemplate(base(), id, 0, "clip_t").doc;
    const clips = d.timeline.tracks.flatMap((t) => (t as { clips?: unknown[] }).clips ?? []);
    expect(clips.length).toBeGreaterThan(0);
    expect(reread(d).timeline).toEqual(JSON.parse(JSON.stringify(d.timeline)));
  });
  it.each(ELEMENTS.map((e) => e.id))("elemento %s se inserta como capas válidas", (id) => {
    const start = base();
    const d = insertElement(start, id, { artboardId: start.artboards[0].id, x: 10, y: 10, width: 200, idBase: "el_t" }).doc;
    expect(d.layers.length).toBeGreaterThan(start.layers.length);
    expect(reread(d).layers).toEqual(JSON.parse(JSON.stringify(d.layers)));
  });
});
