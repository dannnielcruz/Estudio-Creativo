import { describe, expect, it } from "vitest";
import { addGuide, clearGuides, createDocument, moveGuide, removeGuide, snapRect, snapGuidePos, guideTargets, validateDocument, FILE_VERSION } from "./index";

describe("guías", () => {
  const base = createDocument({ width: 1000, height: 800 });
  it("añade, mueve (acotado al lienzo) y quita", () => {
    const a = addGuide(base, "x", 300.4);
    expect(a.doc.guides).toEqual([{ id: a.id, axis: "x", pos: 300 }]);
    expect(moveGuide(a.doc, a.id, 5000).guides![0].pos).toBe(1000);
    const empty = removeGuide(a.doc, a.id);
    expect(empty.guides).toBeUndefined();
    expect(clearGuides(a.doc).guides).toBeUndefined();
  });
  it("el imán ajusta bordes y centro a guías y a los bordes del lienzo", () => {
    const a = addGuide(base, "x", 400).doc;
    const s = snapRect(a, { x: 396, y: 3, width: 100, height: 100 }, 6);
    expect(s).toMatchObject({ dx: 4, dy: -3, x: 400, y: 0 });
    expect(snapRect(a, { x: 200, y: 200, width: 100, height: 100 }, 6)).toMatchObject({ dx: 0, dy: 0, x: null, y: null });
    expect(snapRect(a, { x: 450, y: 350, width: 100, height: 100 }, 6)).toMatchObject({ dx: 0, dy: 0, x: 500, y: 400 });
  });
  it("se valida al abrir: ignora guías inválidas", () => {
    const a = addGuide(base, "y", 100).doc;
    const raw = JSON.parse(JSON.stringify(a));
    raw.guides.push({ id: "x", axis: "z", pos: 3 }, { id: "y", axis: "x", pos: "no" }, { axis: "x", pos: 9 });
    const d = validateDocument(raw, FILE_VERSION);
    expect(d.guides).toHaveLength(1);
    expect(d.guides![0]).toMatchObject({ axis: "y", pos: 100 });
  });
});

import { newAdjustLayer, addLayer } from "./index";
describe("capa de ajuste", () => {
  it("se crea sin imagen, cubre el lienzo y sobrevive a la validación", () => {
    const base = createDocument({ width: 640, height: 480 });
    const l = newAdjustLayer(base);
    expect(l).toMatchObject({ kind: "raster", assetId: null, adjustsBelow: true, width: 640, height: 480 });
    const d = addLayer(base, l, null);
    const back = validateDocument(JSON.parse(JSON.stringify(d)), FILE_VERSION);
    expect((back.layers[0] as any).adjustsBelow).toBe(true);
    expect(FILE_VERSION).toBeGreaterThanOrEqual(36);
  });
});

describe("imán a la cuadrícula", () => {
  it("pega el borde al múltiplo más cercano dentro de la tolerancia", () => {
    const d = createDocument({ width: 1000, height: 800 });
    expect(snapRect(d, { x: 97, y: 203, width: 31, height: 31 }, 6, 50)).toMatchObject({ dx: 3, dy: -3 });
    expect(snapRect(d, { x: 60, y: 60, width: 20, height: 20 }, 6, 50)).toMatchObject({ dx: 0, dy: 0 });
  });
});

describe("giro de capa de pintura", () => {
  it("se conserva al abrir y se descarta si es múltiplo de 360", () => {
    const base = createDocument({ width: 100, height: 100 });
    const asset = { id: "a1", src: "data:image/png;base64,AAAA", width: 1, height: 1, mime: "image/png" } as any;
    const mk = (rotation: number) => {
      const l = { ...newAdjustLayer(base), adjustsBelow: undefined, assetId: "a1", rotation };
      return JSON.parse(JSON.stringify({ ...addLayer({ ...base, assets: { a1: asset } }, l as any, null) }));
    };
    expect((validateDocument(mk(33), FILE_VERSION).layers[0] as any).rotation).toBe(33);
    expect((validateDocument(mk(360), FILE_VERSION).layers[0] as any).rotation).toBeUndefined();
  });
});

describe("imán de guías", () => {
  const t = guideTargets([{ x: 0, y: 0, width: 1000, height: 600 }]);
  it("bordes y centro", () => { expect(t.x).toEqual([0, 500, 1000]); expect(t.y).toEqual([0, 300, 600]); });
  it("se pega cerca y se suelta lejos", () => {
    expect(snapGuidePos(504, t.x, 6)).toBe(500);
    expect(snapGuidePos(520, t.x, 6)).toBe(520);
  });
});
