import { describe, expect, it } from "vitest";
import { anchor, boundsOf, cutAtNodes, ellipsePath, flattenSubpath, linePath, offsetSubpaths, outlineStroke, rectPath, regionArea, regionOf, simplifySubpath, strokeRegion } from "./index";

const line = (pts: [number, number][]) => ({ closed: false, nodes: pts.map(([x, y]) => anchor(x, y)) });

describe("operaciones de trazado", () => {
  it("contorno de trazo de una recta tiene el área largo × grosor", () => {
    const r = strokeRegion([line([[0, 0], [100, 0]])], { width: 10, cap: "butt" });
    expect(regionArea(r)).toBeCloseTo(1000, 0);
    const sq = strokeRegion([line([[0, 0], [100, 0]])], { width: 10, cap: "square" });
    expect(regionArea(sq)).toBeCloseTo(1100, 0);
    const rd = strokeRegion([line([[0, 0], [100, 0]])], { width: 10, cap: "round" });
    expect(regionArea(rd)).toBeGreaterThan(1050);
  });
  it("outlineStroke devuelve trazados cerrados y su caja crece medio grosor", () => {
    const out = outlineStroke({ subpaths: linePath(100, 0), strokeWidth: 20, join: "miter", cap: "butt", miterLimit: 4 });
    expect(out.length).toBeGreaterThan(0);
    expect(out.every((s) => s.closed)).toBe(true);
    const b = boundsOf(out);
    expect(b.height).toBeGreaterThan(19); expect(b.height).toBeLessThan(21);
  });
  it("unión en ángulo: la esquina con unión miter ocupa más que con bisel", () => {
    const L = line([[0, 0], [100, 0], [100, 100]]);
    const miter = regionArea(strokeRegion([L], { width: 20, join: "miter", miterLimit: 10 }));
    const bevel = regionArea(strokeRegion([L], { width: 20, join: "bevel" }));
    expect(miter).toBeGreaterThan(bevel + 30);
  });
  it("desplazar hacia afuera agranda y hacia adentro encoge un rectángulo", () => {
    const rect = rectPath(100, 60);
    const out = offsetSubpaths(rect, 10), inn = offsetSubpaths(rect, -10);
    const bo = boundsOf(out), bi = boundsOf(inn);
    expect(bo.width).toBeGreaterThan(119); expect(bo.width).toBeLessThan(121);
    expect(bi.width).toBeGreaterThan(79); expect(bi.width).toBeLessThan(81);
    expect(regionArea(regionOf(inn))).toBeLessThan(regionArea(regionOf(rect)));
    expect(offsetSubpaths([line([[0, 0], [10, 10]])], 5)).toEqual([]);
  });
  it("simplificar reduce los nodos de una polilínea densa y conserva la forma", () => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 100; i++) pts.push([i, Math.sin(i / 100 * Math.PI) * 20]);
    const sp = line(pts), simp = simplifySubpath(sp, 1);
    expect(simp.nodes.length).toBeLessThan(25);
    const b = boundsOf([simp]); expect(b.width).toBeGreaterThan(95);
    const el = ellipsePath(100, 100)[0];
    expect(flattenSubpath(simplifySubpath(el, 1)).length).toBeGreaterThan(8);
  });
  it("tijeras: un cerrado cortado en un nodo se abre; en dos nodos da dos tramos; un abierto se parte", () => {
    const sq = rectPath(10, 10)[0];
    const one = cutAtNodes(sq, [0]);
    expect(one).toHaveLength(1);
    expect(one[0].closed).toBe(false);
    expect(one[0].nodes).toHaveLength(sq.nodes.length + 1);
    expect(cutAtNodes(sq, [0, 2])).toHaveLength(2);
    const open = line([[0, 0], [5, 0], [10, 0], [15, 0]]);
    const parts = cutAtNodes(open, [1]);
    expect(parts.map((p) => p.nodes.length)).toEqual([2, 3]);
  });
});

describe("recortar trazo", () => {
  it("recorta un tramo por fracciones de longitud", async () => {
    const { trimSubpaths } = await import("./index");
    const l = line([[0, 0], [100, 0]]);
    expect(trimSubpaths([l], 0, 1)).toEqual([l]);
    expect(trimSubpaths([l], 0.5, 0.5)).toEqual([]);
    const t = trimSubpaths([l], 0.25, 0.75)[0];
    expect(t.nodes[0].x).toBeCloseTo(25);
    expect(t.nodes.at(-1)!.x).toBeCloseTo(75);
    const L = line([[0, 0], [100, 0], [100, 100]]);
    const m = trimSubpaths([L], 0, 0.75)[0];
    expect(m.nodes.at(-1)!.x).toBeCloseTo(100);
    expect(m.nodes.at(-1)!.y).toBeCloseTo(50);
    expect(m.nodes.length).toBe(3);
  });
});
