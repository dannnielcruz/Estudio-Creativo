import { describe, expect, it } from "vitest";
import { addLayer, blendLayers, createDocument, distributeLayers, boxOfLayer, blendColor, newShapeFromDrag } from "./index";

const two = () => {
  const a = newShapeFromDrag("rect", 0, 0, 100, 100, { fill: "#000000" });
  const b = newShapeFromDrag("ellipse", 400, 0, 500, 100, { fill: "#ffffff" });
  let d = createDocument({ name: "x", width: 800, height: 600 });
  d = addLayer(addLayer(d, a, null), b, a.id);
  return { d, a, b };
};

describe("mezcla de formas", () => {
  it("crea los pasos repartidos en posición y color, agrupados con los extremos", () => {
    const { d, a, b } = two();
    const r = blendLayers(d, a.id, b.id, 3);
    expect(r.ids).toHaveLength(3);
    const made = r.ids.map((id) => r.doc.layers.find((l) => l.id === id)!) as any[];
    expect(made.map((l) => Math.round(boxOfLayer(l).x))).toEqual([100, 200, 300]);
    expect(made[1].fill).toBe("#808080");
    const ids = r.doc.layers.map((l) => l.id);
    expect(ids.slice(ids.indexOf(a.id))).toEqual([a.id, ...r.ids, b.id]);
    expect(new Set(r.doc.layers.filter((l) => ids.slice(ids.indexOf(a.id)).includes(l.id)).map((l) => l.groupId)).size).toBe(1);
  });
  it("iguala el número de nodos sin retorcer la figura", () => {
    const { d, a, b } = two();
    const mid = blendLayers(d, a.id, b.id, 1);
    const box = boxOfLayer(mid.doc.layers.find((l) => l.id === mid.ids[0])!);
    expect(box.width).toBeGreaterThan(90);
    expect(box.height).toBeGreaterThan(90);
  });
  it("sin dos formas no hace nada", () => {
    const { d, a } = two();
    expect(blendLayers(d, a.id, a.id, 3).ids).toEqual([]);
  });
  it("mezcla colores y, si no son hex, toma el más cercano", () => {
    expect(blendColor("#ff0000", "#0000ff", 0.5)).toBe("#800080");
    expect(blendColor(null, "#0000ff", 0.8)).toBe("#0000ff");
  });
});

describe("repartir con espacio exacto", () => {
  it("deja el hueco pedido y no mueve el objeto clave", () => {
    const { d, a, b } = two();
    const out = distributeLayers(d, [a.id, b.id], "horizontal", { gap: 20, anchor: b.id });
    const at = (id: string) => boxOfLayer(out.layers.find((l) => l.id === id)!).x;
    expect(at(b.id)).toBe(400);
    expect(at(a.id)).toBe(280);
  });
});
