import { describe, expect, it } from "vitest";
import { builderRegions, regionAtPoint, applyShapeBuilder } from "./shapebuilder";
import { createDocument, addLayer } from "./document";
import { newPathLayer } from "./vector";
import { rectPath } from "./path";

const box = (id: string, x: number, y: number, w: number, h: number) => ({ id, x, y, subpaths: rectPath(w, h) });

describe("constructor de formas", () => {
  it("dos rectángulos que se cruzan dan 3 regiones", () => {
    const rs = builderRegions([box("a", 0, 0, 100, 100), box("b", 50, 50, 100, 100)]);
    expect(rs).toHaveLength(3);
    const both = regionAtPoint(rs, { x: 75, y: 75 })!;
    expect(both.members).toEqual(["a", "b"]);
    expect(regionAtPoint(rs, { x: 10, y: 10 })!.members).toEqual(["a"]);
    expect(regionAtPoint(rs, { x: 140, y: 140 })!.members).toEqual(["b"]);
    expect(regionAtPoint(rs, { x: 300, y: 300 })).toBeNull();
  });
  it("tres formas: región central común", () => {
    const rs = builderRegions([box("a", 0, 0, 100, 100), box("b", 50, 0, 100, 100), box("c", 25, 50, 100, 100)]);
    const c = regionAtPoint(rs, { x: 75, y: 75 })!;
    expect(c.members).toHaveLength(3);
  });
  it("unir y borrar regiones", () => {
    let doc = createDocument({ name: "t", width: 400, height: 400 });
    const mk = (x: number, y: number) => newPathLayer({ subpaths: rectPath(100, 100), x, y });
    const a = mk(0, 0), b = mk(50, 50);
    doc = addLayer(addLayer(doc, a), b);
    const rs = builderRegions([box(a.id, 0, 0, 100, 100), box(b.id, 50, 50, 100, 100)]);
    const only = rs.find((r) => r.members.length === 1 && r.members[0] === a.id)!;
    const mid = rs.find((r) => r.members.length === 2)!;
    const merged = applyShapeBuilder(doc, [a.id, b.id], [[only.id, mid.id]], []);
    expect(merged.doc.layers.filter((l) => l.kind === "path")).toHaveLength(2); // unión + pieza de b
    const erased = applyShapeBuilder(doc, [a.id, b.id], [], [mid.id]);
    expect(erased.doc.layers.filter((l) => l.kind === "path")).toHaveLength(2); // a sin centro + b sin centro
  });
});
