import { describe, expect, it } from "vitest";
import {
  addImportedPost, addProfilePost, createCarousel, createDocument, moveProfilePost, newAsset, normalizeContent, profileOf, pruneAssets, removeArtboardWithLayers,
  setProfileAvatar, setProfileText, updateProfilePost, visiblePosts,
} from "./index";

const png = () => newAsset("data:image/png;base64,AAAA", 10, 10);

describe("perfil", () => {
  it("guarda datos, orden y recorte, conserva sus imágenes y sobrevive a la validación", () => {
    let d = createDocument({ width: 100, height: 100 });
    const car = createCarousel(d, { slides: 2 });
    d = setProfileText(car.doc, { name: "Estudio", handle: "estudio", bio: "Hola" });
    d = setProfileAvatar(d, png());
    const a = addImportedPost(d, png());
    const b = addProfilePost(a.doc, { kind: "carrusel", carouselId: car.carousel.id });
    d = updateProfilePost(moveProfilePost(b.doc, a.id, 0), a.id, { kind: "reel", fy: 0.2 });
    expect(profileOf(d).posts.map((p) => p.id)).toEqual([a.id, b.id]);
    expect(Object.keys(pruneAssets(d).assets)).toHaveLength(2);
    expect(normalizeContent(JSON.parse(JSON.stringify(d.content)), d)!.profile).toEqual(profileOf(d));
  });

  it("una mesa borrada deja de verse en la cuadrícula", () => {
    const car = createCarousel(createDocument({ width: 100, height: 100 }), { slides: 2 });
    const extra = createCarousel(car.doc, { slides: 2 });
    const slide = extra.carousel.slideIds[0];
    const d = addProfilePost(extra.doc, { kind: "foto", artboardId: slide }).doc;
    expect(visiblePosts(d)).toHaveLength(1);
    expect(visiblePosts(removeArtboardWithLayers(d, slide))).toHaveLength(0);
  });
});
