import { describe, expect, it } from "vitest";
import { parseEps } from "./eps";
import { encodeEps } from "./epsexport";
import { createDocument, addLayer, newTextLayer } from "./document";
import { newPathLayer, defaultGradient } from "./vector";
import { boundsOf, ellipsePath, rectPath } from "./path";
import type { PathLayer, TextLayer } from "./types";

const head = "%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 75 75\n%%EndComments\n";

describe("EPS: abrir", () => {
  it("entiende alias del prólogo, color y relleno + borde como un solo objeto", () => {
    const r = parseEps(`${head}/bd {bind def} bind def /m {moveto} bd /l {lineto} bd /x { 4 2 roll m } bd
1 0 0 setrgbcolor 0 0 m 30 0 l 30 30 l closepath gsave fill grestore 0 setgray 2 setlinewidth stroke showpage`);
    expect(r.layers).toHaveLength(1);
    const l = r.layers[0] as PathLayer;
    expect(l.fill).toBe("#ff0000");
    expect(l.stroke).toBe("#000000");
    expect(l.strokeWidth).toBeCloseTo(2 * (4 / 3));
    // el origen de PostScript está abajo
    expect([l.x, l.y]).toEqual([0, 60]);
  });
  it("bucles, matrices, arcos y tintas CMYK", () => {
    const r = parseEps(`${head}0 0 0 1 setcmykcolor 0 1 2 { gsave 20 mul 10 translate 0 0 10 10 rectfill grestore } for
newpath 40 40 10 0 360 arc fill`);
    expect(r.layers).toHaveLength(4);
    expect((r.layers[2] as PathLayer).x).toBeCloseTo(40 * (4 / 3));
    const c = r.layers[3] as PathLayer;
    expect(boundsOf(c.subpaths).width).toBeCloseTo(20 * (4 / 3), 1);
    expect(c.fill).toBe("#000000");
  });
  it("salta imágenes incrustadas y sigue", () => {
    const r = parseEps(`${head}/picstr 2 string def 2 2 8 [2 0 0 2 0 0] { currentfile picstr readhexstring pop } image
00ff00ff
0 0 5 5 rectfill`);
    expect(r.layers).toHaveLength(1);
    expect(r.skipped.join()).toContain("imágenes");
  });
  it("rechaza lo que no es PostScript", () => {
    expect(() => parseEps("hola")).toThrow(/EPS/);
  });
});

describe("EPS: ida y vuelta", () => {
  it("conserva formas, colores, degradado y texto", () => {
    let doc = createDocument({ name: "x", width: 200, height: 200, background: null });
    doc = addLayer(doc, newPathLayer({ subpaths: rectPath(50, 40), x: 10, y: 20, fill: "#00ff00", stroke: "#0000ff", strokeWidth: 4 }));
    doc = addLayer(doc, newPathLayer({ subpaths: ellipsePath(60, 60), x: 100, y: 100, fill: { ...defaultGradient("#ff0000"), angle: 0 } }));
    doc = addLayer(doc, newTextLayer({ x: 20, y: 150, text: "Año (1)", fontSize: 24, color: "#112233" }));
    const out = encodeEps(doc);
    const back = parseEps(out.text);
    const [a, b, t] = back.layers as [PathLayer, PathLayer, TextLayer];
    expect(a).toMatchObject({ fill: "#00ff00", stroke: "#0000ff", strokeWidth: 4 });
    expect(a.x).toBeCloseTo(10, 1);
    expect(a.y).toBeCloseTo(20, 1);
    expect(b.fill).toMatchObject({ type: "linear", stops: [{ color: "#ff0000" }, { color: "#ff6bb5" }] });
    expect(b.x).toBeCloseTo(100, 1);
    expect(t.text).toBe("Año (1)");
    expect(t.x).toBeCloseTo(20, 1);
    expect(t.y).toBeCloseTo(150, 1);
  });
});
