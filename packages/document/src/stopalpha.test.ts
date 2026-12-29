import { describe, expect, it } from "vitest";
import { addComposition, addLayer, createDocument, encodePdfVector, exportLottie, exportSvg, gradientColorAt, hasStopAlpha, newPathLayer, parseSvg, readProjectPackage, writeProjectPackage, type Gradient, type StudioDocument } from "./index";
import { paintDef } from "./paintsvg";

const half: Gradient = { type: "linear", angle: 0, stops: [{ offset: 0, color: "#ff0000" }, { offset: 1, color: "#0000ff00" }] };
const square = (fill: Gradient, extra: Record<string, unknown> = {}): StudioDocument => {
  const layer = newPathLayer({ x: 10, y: 10, fill, stroke: null, strokeWidth: 0, subpaths: [{ closed: true, nodes: [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 })) }], ...extra });
  return addLayer(createDocument({ name: "d", width: 200, height: 200 }), layer, null);
};
const pdf = async (g: Gradient, extra = {}) => new TextDecoder("latin1").decode((await encodePdfVector(square(g, extra), { deflate: async (b) => b, rasterize: async () => null })).bytes);

describe("opacidad por parada del degradado", () => {
  it("interpola el alfa entre paradas", () => {
    expect(gradientColorAt(half, 0)).toBe("#ff0000");
    expect(gradientColorAt(half, 0.5)).toBe("#80008080");
    expect(hasStopAlpha(half)).toBe(true);
    expect(hasStopAlpha({ ...half, stops: [half.stops[0], half.stops[0]] })).toBe(false);
  });

  it("se conserva al guardar y reabrir", async () => {
    const { bytes } = await writeProjectPackage(square(half));
    const { doc } = await readProjectPackage(bytes);
    expect((doc.layers.at(-1) as { fill: Gradient }).fill.stops).toEqual(half.stops);
  });

  it("SVG: sale como stop-opacity y vuelve al importar", () => {
    const svg = exportSvg(square(half));
    expect(svg).toContain('stop-color="#0000ff" stop-opacity="0"');
    expect(svg).not.toContain("#0000ff00");
    const back = parseSvg(svg).layers.map((l) => (l as { fill?: Gradient }).fill).find((f) => typeof f === "object" && f);
    expect(back?.stops.map((s) => s.color)).toEqual(["#ff0000", "#0000ff00"]);
  });

  it("SVG cónico: cuñas con fill-opacity", () => {
    expect(paintDef({ ...half, type: "conic" }, { x: 0, y: 0, width: 10, height: 10 }, "g")).toContain("fill-opacity=");
  });

  it("Lottie: color correcto y paradas de opacidad al final", () => {
    const d = addComposition(square(half));
    const json = JSON.stringify(exportLottie(d.doc, d.comp).json);
    expect(json).toContain("[0,1,0,0,1,0,0,1,0,1,1,0]");
  });

  it("PDF: máscara suave en grises solo si hay transparencia", async () => {
    const t = await pdf(half);
    expect(t).toContain("/SMask << /Type /Mask /S /Luminosity");
    expect(t).toContain("/ColorSpace /DeviceGray");
    expect(t).toContain("/C0 [1] /C1 [0]");
    expect(await pdf({ ...half, stops: [half.stops[0], { offset: 1, color: "#0000ff" }] })).not.toContain("SMask");
  });
});
