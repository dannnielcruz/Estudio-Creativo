import { describe, expect, it } from "vitest";
import { createDocument, addLayer, newPathLayer, rectPath, ellipsePath, linePath, variableOutline, outlineStroke, regionOf, booleanRegions, regionArea, boundsOf, exportSvg, writeProjectPackage, openProject, presetWidths, widthsFromPressure, vectorItem, widthFunction, locateOnPath, FILE_VERSION } from "./index";

const stroke = { width: 20, cap: "butt" as const, join: "miter" as const, miterLimit: 4 };
const area = (subs: any[]) => regionArea(booleanRegions("union", subs.map((p) => ({ subpaths: [p], x: 0, y: 0 }))));
const winding = (subs: any[], x: number, y: number) => subs.reduce((w: number, sp: any) => w + sp.nodes.reduce((n: number, a: any, i: number) => {
  const b = sp.nodes[(i + 1) % sp.nodes.length], side = (b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y);
  return n + (a.y <= y && b.y > y && side > 0 ? 1 : a.y > y && b.y <= y && side < 0 ? -1 : 0);
}, 0), 0);
const uniform = [{ t: 0, l: 1, r: 1 }];

describe("trazo de ancho variable", () => {
  it("un ancho constante ocupa lo mismo que el trazo normal", () => {
    expect(area(variableOutline(linePath(100, 0), { ...stroke, widths: uniform, pieces: true }))).toBeCloseTo(2000, 0);
    const sq = area(variableOutline(rectPath(100, 100), { ...stroke, widths: uniform, pieces: true }));
    expect(sq).toBeCloseTo(120 * 120 - 80 * 80, -1);
  });
  it("afinar al final deja un triángulo y respeta los lados", () => {
    const out = variableOutline(linePath(100, 0), { ...stroke, widths: presetWidths("end")! });
    expect(area(out)).toBeCloseTo(1000, 0);
    const b = boundsOf(variableOutline(linePath(100, 0), { ...stroke, widths: [{ t: 0, l: 2, r: 0 }] }));
    expect(b.height).toBeCloseTo(20, 1);
    expect(b.y).toBeCloseTo(0, 1);
  });
  it("sin huecos en curvas cerradas ni cuando el ancho supera el radio", () => {
    const ring = outlineStroke({ subpaths: ellipsePath(200, 200), strokeWidth: 20, widths: uniform, ...{ cap: "butt", join: "miter", miterLimit: 4 } });
    expect(regionArea(regionOf(ring))).toBeCloseTo(Math.PI * (110 ** 2 - 90 ** 2), -3);
    // ancho mayor que el radio: todo el disco queda cubierto (regla «nonzero»)
    const tight = variableOutline(ellipsePath(20, 20), { ...stroke, width: 60, widths: uniform });
    for (let x = -28; x <= 48; x += 4) for (let y = -28; y <= 48; y += 4)
      if (Math.hypot(x - 10, y - 10) < 38) expect(winding(tight, x + 0.013, y + 0.017), `${x},${y}`).not.toBe(0);
  });
  it("guiones y puntas redondas", () => {
    expect(area(variableOutline(linePath(100, 0), { ...stroke, widths: uniform, dash: [10, 10], pieces: true }))).toBeCloseTo(1000, -1);
    expect(boundsOf(variableOutline(linePath(100, 0), { ...stroke, cap: "round", widths: uniform })).width).toBeCloseTo(120, 0);
  });
  it("presión, curva y localización", () => {
    const w = widthsFromPressure(Array.from({ length: 50 }, (_, i) => ({ x: i * 4, y: 0, pressure: i < 25 ? 0.2 : 0.8 })))!;
    expect(w[0].l).toBeCloseTo(0.4, 1); expect(w.at(-1)!.l).toBeCloseTo(1.6, 1); expect(w.length).toBeLessThanOrEqual(32);
    expect(widthFunction(presetWidths("both")!)(0.25).l).toBeGreaterThan(0.3);
    const hit = locateOnPath(linePath(100, 0)[0], 25, 8)!;
    expect(hit.t).toBeCloseTo(0.25); expect(hit.offset).toBeCloseTo(8);
  });
  it("se guarda, se abre y sale a SVG y PDF", async () => {
    const l = newPathLayer({ subpaths: linePath(100, 0), x: 10, y: 10, fill: null, stroke: "#ff0000", strokeWidth: 20, widths: presetWidths("both") });
    const doc = addLayer(createDocument({ width: 200, height: 100 }), l);
    const back = await openProject((await writeProjectPackage(doc)).bytes);
    expect((back.doc.layers.find((x) => x.id === l.id) as any).widths).toEqual(l.widths);
    expect(exportSvg(doc)).toContain('fill="#ff0000"');
    expect(vectorItem(l)!.outline!.length).toBeGreaterThan(0);
    expect(FILE_VERSION).toBeGreaterThanOrEqual(62);
  });
});
