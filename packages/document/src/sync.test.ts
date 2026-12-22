import { describe, expect, it } from "vitest";
import { addLayer, createDocument, newRasterLayer, updateLayer, renameDocument } from "./document";
import { applyPatch, diffDocs, isEmptyPatch } from "./sync";

const base = () => {
  let d = createDocument({ name: "x", width: 100, height: 100, background: null });
  d = addLayer(d, newRasterLayer(d, "A"), null);
  d = addLayer(d, newRasterLayer(d, "B"), null);
  return d;
};

describe("sync de documento", () => {
  it("sin cambios = parche vacío", () => {
    const d = base();
    expect(isEmptyPatch(diffDocs(d, d))).toBe(true);
  });
  it("solo viaja la capa cambiada y se reproduce idéntico", () => {
    const a = base();
    const b = updateLayer(a, a.layers[0].id, { opacity: 0.5 });
    const p = diffDocs(a, b);
    expect(p.layers!.upsert).toHaveLength(1);
    expect(p.layers!.upsert[0].id).toBe(a.layers[0].id);
    expect(applyPatch(a, p).layers).toEqual(b.layers);
  });
  it("ediciones en capas distintas se fusionan", () => {
    const a = base();
    const fromX = updateLayer(a, a.layers[0].id, { opacity: 0.3 });
    const fromY = updateLayer(a, a.layers[1].id, { opacity: 0.6 });
    const merged = applyPatch(fromX, diffDocs(a, fromY));
    expect(merged.layers[0].opacity).toBe(0.3);
    expect(merged.layers[1].opacity).toBe(0.6);
  });
  it("altas, bajas y orden", () => {
    const a = base();
    const c = addLayer(a, newRasterLayer(a, "C"), null);
    expect(applyPatch(a, diffDocs(a, c)).layers.map((l) => l.id)).toEqual(c.layers.map((l) => l.id));
    const r = { ...a, layers: [a.layers[1], a.layers[0]] };
    expect(applyPatch(a, diffDocs(a, r)).layers.map((l) => l.id)).toEqual(r.layers.map((l) => l.id));
    const gone = { ...a, layers: [a.layers[1]] };
    expect(applyPatch(a, diffDocs(a, gone)).layers).toHaveLength(1);
  });
  it("campos de primer nivel y campos opcionales quitados", () => {
    const a = { ...base(), guides: [{ id: "g", axis: "x", pos: 3 }] } as any;
    const b = renameDocument(a, "otro");
    expect(applyPatch(a, diffDocs(a, b)).name).toBe("otro");
    const { guides, ...rest } = b as any;
    expect("guides" in applyPatch(b, diffDocs(b, rest))).toBe(false);
  });
});
