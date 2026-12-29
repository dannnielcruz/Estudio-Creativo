import { describe, expect, it } from "vitest";
import { addLayer, createDocument, newTextLayer, updateLayer } from "./document";
import { layoutRuns, rangeStyle, styleRange } from "./textruns";
import { exportSvg } from "./svg";
import { writeProjectPackage, readProjectPackage } from "./project/package";
import type { TextLayer } from "./types";

const text = (p: Partial<TextLayer> = {}) => newTextLayer({ x: 0, y: 0, text: "hola mundo", color: "#111111", fontSize: 20, ...p });
const measure = (t: string, s: { fontSize: number }) => t.length * s.fontSize * 0.5;

describe("varios estilos en un texto", () => {
  it("cambia solo la selección y olvida lo que vuelve a ser igual a la base", () => {
    const l = text();
    const runs = styleRange(l, 5, 10, { bold: true, color: "#ff0000" });
    expect(runs).toEqual([{ start: 5, end: 10, bold: true, color: "#ff0000" }]);
    expect(rangeStyle({ ...l, runs }, 0, 10).color).toBeUndefined();
    expect(rangeStyle({ ...l, runs }, 5, 10).bold).toBe(true);
    expect(styleRange({ ...l, runs }, 0, 10, { bold: false, color: "#111111" })).toBeUndefined();
  });
  it("al escribir, los tramos siguen a sus letras", () => {
    const l = text({ runs: [{ start: 5, end: 10, bold: true }] });
    const doc = addLayer(createDocument({ name: "t", width: 200, height: 200 }), l, null);
    const at = (d: typeof doc) => (d.layers.at(-1) as TextLayer).runs;
    expect(at(updateLayer(doc, l.id, { text: "¡hola mundo" } as never))).toEqual([{ start: 6, end: 11, bold: true }]);
    expect(at(updateLayer(doc, l.id, { text: "hola" } as never))).toBeUndefined();
  });
  it("un cambio a toda la capa manda sobre los tramos y escalar conserva la proporción", () => {
    const l = text({ runs: [{ start: 0, end: 4, color: "#ff0000", fontSize: 40 }] });
    const doc = addLayer(createDocument({ name: "t", width: 200, height: 200 }), l, null);
    const out = (patch: object) => (updateLayer(doc, l.id, patch as never).layers.at(-1) as TextLayer).runs;
    expect(out({ color: "#00ff00" })).toEqual([{ start: 0, end: 4, fontSize: 40 }]);
    expect(out({ fontSize: 10 })).toEqual([{ start: 0, end: 4, color: "#ff0000", fontSize: 20 }]);
  });
  it("mide cada tramo con su estilo y ajusta al cuadro", () => {
    const rows = layoutRuns(text({ boxWidth: 60, runs: [{ start: 0, end: 4, fontSize: 30 }] }), measure);
    expect(rows.map((r) => r.segments.map((s) => s.text).join(""))).toEqual(["hola", "mundo"]);
    expect(rows.map((r) => r.size)).toEqual([30, 20]);
    expect(rows[1].top).toBeCloseTo(36);
  });
  it("se guarda, se reabre y sale en el SVG", async () => {
    const l = text({ runs: [{ start: 5, end: 10, italic: true, color: "#ff0000" }] });
    const doc = addLayer(createDocument({ name: "t", width: 200, height: 200 }), l, null);
    const back = (await readProjectPackage((await writeProjectPackage(doc)).bytes)).doc;
    expect((back.layers.at(-1) as TextLayer).runs).toEqual(l.runs);
    expect(exportSvg(back)).toMatch(/<tspan[^>]*font-style="italic"[^>]*fill="#ff0000"[^>]*>mundo<\/tspan>/);
  });
});
