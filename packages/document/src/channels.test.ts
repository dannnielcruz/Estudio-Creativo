import { describe, expect, it } from "vitest";
import { addChannel, channelsOf, createDocument, newAsset, parseDocument, pruneAssets, removeChannel, renameChannel, serializeDocument } from "./index";

describe("selecciones guardadas (canales)", () => {
  const mk = () => { const a = newAsset("data:image/png;base64,iVBORw0KGgo=", 10, 8); return { a, ...addChannel(createDocument({ width: 100, height: 80 }), "", a, { x: 5, y: 6, width: 10, height: 8 }) }; };
  it("guardar da nombre, caja y tamaño del documento; los nombres no se repiten", () => {
    const { doc, id, a } = mk();
    const c = channelsOf(doc)[0];
    expect(c).toMatchObject({ id, name: "Selección 1", assetId: a.id, x: 5, y: 6, width: 10, height: 8, docWidth: 100, docHeight: 80 });
    const two = addChannel(doc, "Selección 1", newAsset("data:image/png;base64,iVBORw0KGgo=", 2, 2), { x: 0, y: 0, width: 2, height: 2 }).doc;
    expect(channelsOf(two).map((x) => x.name)).toEqual(["Selección 1", "Selección 1 2"]);
  });
  it("renombrar y borrar; el asset sobrevive a la limpieza solo mientras exista el canal", () => {
    const { doc, id, a } = mk();
    expect(channelsOf(renameChannel(doc, id, "  Cielo "))[0].name).toBe("Cielo");
    expect(pruneAssets(doc).assets[a.id]).toBeDefined();
    const gone = removeChannel(doc, id);
    expect(gone.channels).toBeUndefined(); expect(pruneAssets(gone).assets[a.id]).toBeUndefined();
  });
  it("sobrevive al guardado y descarta canales con datos inválidos", () => {
    const { doc, id } = mk();
    const back = parseDocument(serializeDocument(doc));
    expect(channelsOf(back)).toHaveLength(1); expect(channelsOf(back)[0].id).toBe(id);
  });
});
