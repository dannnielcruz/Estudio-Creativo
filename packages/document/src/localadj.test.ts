import { describe, expect, it } from "vitest";
import { addBrushStroke, addLocal, createDocument, hasLocalEffect, localMask, newLocal, newRasterLayer, addLayer, removeLocal, sanitizeLocals, updateLocal, defaultAdjustments, setAdjustment, type RasterLayer } from "./index";

const at = (m: Uint8ClampedArray, w: number, x: number, y: number) => m[y * w + x];

describe("ajustes locales de Revelado", () => {
  it("el degradado lineal es total en el inicio, nulo al final y se puede invertir", () => {
    const l = newLocal("linear", { x0: 0.5, y0: 0, x1: 0.5, y1: 1 });
    const m = localMask(l, 10, 100);
    expect(at(m, 10, 5, 0)).toBeGreaterThan(250); expect(at(m, 10, 5, 99)).toBeLessThan(5); expect(at(m, 10, 5, 50)).toBeGreaterThan(100); expect(at(m, 10, 5, 50)).toBeLessThan(155);
    const inv = localMask({ ...l, invert: true }, 10, 100);
    expect(at(inv, 10, 5, 0)).toBeLessThan(5); expect(at(inv, 10, 5, 99)).toBeGreaterThan(250);
  });
  it("la elipse es opaca en el centro, suave en el borde y nula fuera", () => {
    const l = newLocal("radial", { x0: 0.5, y0: 0.5, x1: 0.3, y1: 0.3 });
    const m = localMask(l, 100, 100);
    expect(at(m, 100, 50, 50)).toBe(255); expect(at(m, 100, 5, 5)).toBe(0);
    const edge = at(m, 100, 50 + 24, 50); expect(edge).toBeGreaterThan(0); expect(edge).toBeLessThan(255);
  });
  it("el pincel pinta donde pasa y deja el resto en cero", () => {
    let doc = createDocument({ name: "t", width: 100, height: 100, background: "#fff" } as any);
    const layer = { ...newRasterLayer(doc, "foto", "a1", 100, 100) } as RasterLayer; doc = addLayer(doc, layer, null);
    const l = newLocal("brush"); doc = addLocal(doc, layer.id, l);
    doc = addBrushStroke(doc, layer.id, l.id, { size: 0.2, pts: [[0.2, 0.5], [0.8, 0.5]] });
    const lo = (doc.layers.find((x) => x.id === layer.id) as RasterLayer).local![0];
    const m = localMask(lo, 100, 100);
    expect(at(m, 100, 50, 50)).toBe(255); expect(at(m, 100, 50, 5)).toBe(0); expect(at(m, 100, 5, 50)).toBe(0);
  });
  it("hasLocalEffect exige ajuste no neutro y, en pincel, trazos", () => {
    const a = newLocal("linear"); expect(hasLocalEffect([a])).toBe(false);
    const b = { ...a, adj: setAdjustment(defaultAdjustments(), "exposure", 1) }; expect(hasLocalEffect([b])).toBe(true);
    expect(hasLocalEffect([{ ...b, kind: "brush" as const }])).toBe(false);
    expect(hasLocalEffect([{ ...b, enabled: false }])).toBe(false);
  });
  it("edita y quita; sanitizeLocals descarta basura y limita valores", () => {
    let doc = createDocument({ name: "t", width: 10, height: 10, background: "#fff" } as any);
    const layer = newRasterLayer(doc, "foto", "a1", 10, 10); doc = addLayer(doc, layer, null);
    const l = newLocal("radial"); doc = addLocal(doc, layer.id, l); doc = updateLocal(doc, layer.id, l.id, { invert: true });
    expect((doc.layers[doc.layers.length - 1] as RasterLayer).local![0].invert).toBe(true);
    doc = removeLocal(doc, layer.id, l.id); expect((doc.layers[doc.layers.length - 1] as RasterLayer).local).toBeUndefined();
    const s = sanitizeLocals([{ kind: "nope" }, null, { kind: "brush", feather: 900, x0: NaN, strokes: [{ size: 5, pts: [[0, 0], ["x", 1]] }] }])!;
    expect(s).toHaveLength(1); expect(s[0].feather).toBe(100); expect(s[0].x0).toBe(0.5); expect(s[0].strokes[0].size).toBe(1); expect(s[0].strokes[0].pts).toHaveLength(1);
    expect(sanitizeLocals("x")).toBeUndefined();
  });
});
