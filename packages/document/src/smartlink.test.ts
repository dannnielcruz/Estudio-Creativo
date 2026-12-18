import { describe, expect, it } from "vitest";
import { FILE_VERSION, addAsset, addLayer, createDocument, newAsset, newRasterLayer, validateDocument } from "./index";

const withLayer = (extra: Record<string, unknown>, smart = true) => {
  let d = createDocument({ width: 100, height: 100 });
  const a = newAsset("data:image/png;base64,AAAA", 10, 10, "image/png");
  d = addAsset(d, a);
  const l = { ...newRasterLayer(d, "x", a.id, { width: 10, height: 10 }), ...(smart ? { smart: true } : {}), ...extra };
  d = addLayer(d, l as never, null);
  return JSON.parse(JSON.stringify(d));
};

describe("objeto inteligente vinculado", () => {
  it("se conserva al validar", () => {
    const raw = withLayer({ link: { path: "/fotos/logo.png", mtime: 5, size: 9 } });
    const l = validateDocument(raw, FILE_VERSION).layers[0] as any;
    expect(l.link).toEqual({ path: "/fotos/logo.png", mtime: 5, size: 9 });
  });
  it("se descarta si la capa no es inteligente o el vínculo es inválido", () => {
    expect((validateDocument(withLayer({ link: { path: "/a.png", mtime: 1, size: 1 } }, false), FILE_VERSION).layers[0] as any).link).toBeUndefined();
    expect((validateDocument(withLayer({ link: { path: "", mtime: 1, size: 1 } }), FILE_VERSION).layers[0] as any).link).toBeUndefined();
    expect((validateDocument(withLayer({ link: "x" }), FILE_VERSION).layers[0] as any).link).toBeUndefined();
  });
});
