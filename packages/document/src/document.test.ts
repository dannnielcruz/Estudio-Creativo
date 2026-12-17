import { describe, expect, it } from "vitest";
import {
  addAsset, addLayer, createDocument, cropDocument, duplicateLayer, History, InvalidFileError,
  moveLayer, newAsset, newRasterLayer, newShapeLayer, newTextLayer, parseDocument,
  pruneAssets, removeLayer, serializeDocument, setBlendMode, updateLayer, PRESET_GROUPS,
} from "./index";

describe("documento", () => {
  it("crea un documento con tamaño acotado y una mesa", () => {
    const d = createDocument({ width: 99999, height: 0 });
    expect(d.width).toBe(16384);
    expect(d.height).toBe(1);
    expect(d.artboards).toHaveLength(1);
  });

  it("añade capas arriba o encima de otra", () => {
    let d = createDocument();
    const a = newRasterLayer(d, "A"); const b = newRasterLayer(d, "B"); const c = newRasterLayer(d, "C");
    d = addLayer(d, a); d = addLayer(d, b); d = addLayer(d, c, a.id);
    expect(d.layers.map((l) => l.name)).toEqual(["A", "C", "B"]);
  });

  it("es inmutable", () => {
    const d = createDocument();
    const l = newRasterLayer(d);
    const d2 = addLayer(d, l);
    expect(d.layers).toHaveLength(0);
    expect(d2).not.toBe(d);
    const d3 = updateLayer(d2, l.id, { opacity: 0.5 });
    expect(d2.layers[0].opacity).toBe(1);
    expect(d3.layers[0].opacity).toBe(0.5);
  });

  it("limita la opacidad a 0..1 y cambia modo de mezcla", () => {
    let d = createDocument(); const l = newRasterLayer(d); d = addLayer(d, l);
    d = updateLayer(d, l.id, { opacity: 5 });
    expect(d.layers[0].opacity).toBe(1);
    d = setBlendMode(d, l.id, "multiply");
    expect(d.layers[0].blendMode).toBe("multiply");
  });

  it("reordena y elimina capas", () => {
    let d = createDocument();
    const [a, b, c] = ["A", "B", "C"].map((n) => newRasterLayer(d, n));
    d = addLayer(addLayer(addLayer(d, a), b), c);
    d = moveLayer(d, a.id, 2);
    expect(d.layers.map((l) => l.name)).toEqual(["B", "C", "A"]);
    d = moveLayer(d, a.id, -10);
    expect(d.layers.map((l) => l.name)).toEqual(["A", "B", "C"]);
    d = removeLayer(d, b.id);
    expect(d.layers.map((l) => l.name)).toEqual(["A", "C"]);
  });

  it("duplica una capa con id nuevo justo encima", () => {
    let d = createDocument(); const t = newTextLayer({ x: 1, y: 2, text: "Hola" });
    d = addLayer(d, t);
    const r = duplicateLayer(d, t.id);
    expect(r.layer!.id).not.toBe(t.id);
    expect(r.doc.layers).toHaveLength(2);
    expect((r.doc.layers[1] as any).text).toBe("Hola");
  });

  it("recorta el lienzo y desplaza las capas", () => {
    let d = createDocument({ width: 1000, height: 1000 });
    const s = newShapeLayer({ x: 300, y: 400 }); d = addLayer(d, s);
    d = cropDocument(d, { x: 100, y: 100, width: 500, height: 400 });
    expect([d.width, d.height]).toEqual([500, 400]);
    expect([d.layers[0].x, d.layers[0].y]).toEqual([200, 300]);
    expect(d.artboards[0].width).toBe(500);
  });

  it("limpia assets sin usar", () => {
    let d = createDocument();
    const a1 = newAsset("data:image/png;base64,AA", 1, 1); const a2 = newAsset("data:image/png;base64,BB", 1, 1);
    d = addAsset(addAsset(d, a1), a2);
    d = addLayer(d, newRasterLayer(d, "R", a1.id));
    d = pruneAssets(d);
    expect(Object.keys(d.assets)).toEqual([a1.id]);
  });
});

describe("historial", () => {
  it("deshace y rehace", () => {
    const h = new History<number>(0);
    h.push(1, "uno"); h.push(2, "dos");
    expect(h.undo()).toBe(1); expect(h.undo()).toBe(0); expect(h.canUndo).toBe(false);
    expect(h.redo()).toBe(1); expect(h.canRedo).toBe(true);
  });
  it("descarta el futuro al hacer una acción nueva", () => {
    const h = new History<number>(0);
    h.push(1, "a"); h.push(2, "b"); h.undo(); h.push(9, "c");
    expect(h.canRedo).toBe(false); expect(h.list.map((e) => e.state)).toEqual([0, 1, 9]);
  });
  it("salta a un paso y respeta el límite", () => {
    const h = new History<number>(0, "i", 3);
    for (let i = 1; i <= 5; i++) h.push(i, String(i));
    expect(h.list).toHaveLength(3);
    expect(h.jump(0)).toBe(3);
    expect(h.jump(99)).toBe(5);
  });
  it("ignora estados idénticos", () => {
    const h = new History<object>({}); const s = h.current; h.push(s, "x");
    expect(h.list).toHaveLength(1);
  });
});

describe("archivo .estudio", () => {
  it("ida y vuelta conserva capas y assets", () => {
    let d = createDocument({ name: "Prueba", width: 800, height: 600 });
    const a = newAsset("data:image/png;base64,iVBOR", 10, 10);
    d = addAsset(d, a);
    d = addLayer(d, newRasterLayer(d, "Pintura", a.id));
    d = addLayer(d, newTextLayer({ x: 5, y: 6, text: "Ñandú" }));
    d = addLayer(d, newShapeLayer({ x: 1, y: 1, shape: "ellipse" }));
    d = setBlendMode(d, d.layers[0].id, "screen");
    const back = parseDocument(serializeDocument(d));
    expect(back.name).toBe("Prueba");
    expect(back.layers).toEqual(d.layers);
    expect(back.assets[a.id].src).toBe(a.src);
  });
  it("rechaza archivos inválidos", () => {
    expect(() => parseDocument("no json")).toThrow(InvalidFileError);
    expect(() => parseDocument('{"format":"otro"}')).toThrow(InvalidFileError);
    expect(() => parseDocument('{"format":"estudio","version":99,"document":{}}')).toThrow(/más nueva/);
    expect(() => parseDocument('{"format":"estudio","version":1,"document":{}}')).toThrow(InvalidFileError);
  });
  it("normaliza modos de mezcla desconocidos", () => {
    const d = createDocument(); const l = { ...newRasterLayer(d), blendMode: "raro" };
    const text = JSON.stringify({ format: "estudio", version: 1, document: { ...d, layers: [l] } });
    expect(parseDocument(text).layers[0].blendMode).toBe("normal");
  });
});

describe("presets", () => {
  it("todos tienen tamaños válidos", () => {
    for (const g of PRESET_GROUPS) for (const p of g.presets) {
      expect(p.width).toBeGreaterThan(0); expect(p.height).toBeGreaterThan(0);
    }
  });
});
