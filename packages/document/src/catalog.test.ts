import { describe, expect, it } from "vitest";
import { addAsset, addLayer, createDocument, newAsset, newRasterLayer } from "./document";
import { ALL_GROUPS, allTags, catalogPhotos, filterPhotos, metaOf, mergeGroups, resetSettings, setPhotoMeta, syncSettings } from "./catalog";
import { defaultAdjustments, makeAdjustments, setLayerAdjustments, isNeutral } from "./develop";
import { suggestLens } from "./lens";
import type { RasterLayer } from "./types";

function docWith(n: number) {
  let d = createDocument({ name: "t", width: 100, height: 100, background: null });
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = newAsset("data:image/png;base64,AA", 10, 10, "image/png");
    const l = newRasterLayer(d, "Foto " + (i + 1), a.id, { width: 10, height: 10 });
    d = addLayer(addAsset(d, a), l, null); ids.push(l.id);
  }
  return { d, ids };
}
const layer = (d: ReturnType<typeof docWith>["d"], id: string) => d.layers.find((l) => l.id === id) as RasterLayer;

describe("catálogo", () => {
  it("valora, marca, etiqueta y filtra", () => {
    const { d, ids } = docWith(4);
    let x = setPhotoMeta(d, [ids[0], ids[1]], { rating: 4 });
    x = setPhotoMeta(x, [ids[1]], { flag: "pick", label: "green", addTags: ["Boda", " playa "] });
    x = setPhotoMeta(x, [ids[2]], { flag: "reject" });
    const photos = catalogPhotos(x);
    expect(filterPhotos(photos, { minRating: 4 }).map((l) => l.id)).toEqual([ids[0], ids[1]]);
    expect(filterPhotos(photos, { flag: "pick" }).map((l) => l.id)).toEqual([ids[1]]);
    expect(filterPhotos(photos, { flag: "any" })).toHaveLength(2);
    expect(filterPhotos(photos, { label: "green" })).toHaveLength(1);
    expect(filterPhotos(photos, { tag: "boda" })).toHaveLength(1);
    expect(allTags(photos)).toEqual(["boda", "playa"]);
  });
  it("quitar la valoración limpia el campo", () => {
    const { d, ids } = docWith(1);
    const x = setPhotoMeta(setPhotoMeta(d, ids, { rating: 3 }), ids, { rating: null });
    expect(layer(x, ids[0]).meta).toBeUndefined();
  });
  it("sincroniza solo los grupos elegidos", () => {
    const { d, ids } = docWith(3);
    const src = makeAdjustments({ exposure: 1, saturation: 30, lensDistortion: 20, clarity: 40 });
    let x = setLayerAdjustments(d, ids[1], makeAdjustments({ contrast: 10 }));
    x = syncSettings(x, src, [ids[1], ids[2]], ["light", "lens"]);
    const a = layer(x, ids[1]).adjustments!;
    expect(a.exposure).toBe(1); expect(a.lensDistortion).toBe(20);
    expect(a.saturation).toBe(0); expect(a.clarity).toBe(0);
    expect(a.contrast).toBe(0); // el grupo "luz" se copió entero, incluido contraste de la fuente (0)
    expect(layer(x, ids[0]).adjustments).toBeUndefined();
  });
  it("restablece en lote", () => {
    const { d, ids } = docWith(2);
    let x = syncSettings(d, makeAdjustments({ exposure: 2, saturation: 10 }), ids);
    x = resetSettings(x, ids, ["light"]);
    expect(layer(x, ids[0]).adjustments?.exposure).toBe(0);
    expect(layer(x, ids[0]).adjustments?.saturation).toBe(10);
    x = resetSettings(x, ids);
    expect(isNeutral(layer(x, ids[0]).adjustments)).toBe(true);
    expect(layer(x, ids[0]).adjustments).toBeUndefined();
  });
  it("mergeGroups no toca lo no pedido", () => {
    const base = makeAdjustments({ sharpen: 50 });
    expect(mergeGroups(base, makeAdjustments({ exposure: 1 }), ["light"]).sharpen).toBe(50);
    expect(mergeGroups(undefined, defaultAdjustments(), ALL_GROUPS).exposure).toBe(0);
  });
  it("metaOf de capa sin meta es vacío", () => { const { d, ids } = docWith(1); expect(metaOf(layer(d, ids[0]))).toEqual({}); });
});

describe("sugerencia de lente", () => {
  it("angular corrige más que teleobjetivo", () => {
    expect(suggestLens(16).lensDistortion).toBeGreaterThan(suggestLens(50).lensDistortion);
    expect(suggestLens(undefined)).toEqual({ lensDistortion: 0, lensVignette: 0, lensCa: 0 });
  });
});
