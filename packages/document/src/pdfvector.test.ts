import { describe, expect, it } from "vitest";
import { addLayer, createDocument, encodePdfVector, newRasterLayer, newShapeLayer, newTextLayer, vectorItem, type PathLayer } from "./index";
import { createGroup, updateGroup } from "./groups";

const deflate = async (d: Uint8Array) => new Uint8Array(await new Response(new Blob([d as BlobPart]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
const raster = async () => ({ x: 10, y: 20, width: 4, height: 2, pxW: 4, pxH: 2, rgba: new Uint8ClampedArray(4 * 2 * 4).fill(200) });
const path = (over: Partial<PathLayer> = {}): PathLayer => ({
  id: "p" + Math.random(), kind: "path", name: "Trazo", visible: true, locked: false, opacity: 1, blendMode: "normal", x: 5, y: 5,
  subpaths: [{ closed: true, nodes: [{ x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0 }, { x: 40, y: 0, inX: 0, inY: 0, outX: 0, outY: 0 }, { x: 40, y: 40, inX: -10, inY: 0, outX: 0, outY: 0 }] }],
  fill: "#ff0000", stroke: "#0000ff", strokeWidth: 3, dash: [4, 2], cap: "round", join: "bevel", miterLimit: 4, fillRule: "nonzero", ...over,
});
const text = (b: Uint8Array) => new TextDecoder("latin1").decode(b);

describe("PDF vectorial", () => {
  it("escribe curvas reales, gradientes, opacidad y una estructura válida", async () => {
    let doc = createDocument({ width: 200, height: 100, background: "#ffffff" });
    doc = addLayer(doc, path());
    doc = addLayer(doc, path({ fill: { type: "linear", angle: 0, stops: [{ offset: 0, color: "#ff0000" }, { offset: 0.5, color: "#00ff00" }, { offset: 1, color: "#0000ff" }] }, stroke: null, opacity: 0.5, blendMode: "multiply" }));
    doc = addLayer(doc, newShapeLayer({ x: 10, y: 10, shape: "ellipse" }));
    doc = addLayer(doc, newRasterLayer(doc, "Foto", "a"));
    doc = addLayer(doc, newTextLayer({ x: 1, y: 1 }));
    const r = await encodePdfVector(doc, { deflate, rasterize: raster });
    expect(r.vectorLayers).toBe(3);
    expect(r.rasterLayers).toBe(2);
    const s = text(r.bytes);
    expect(s.startsWith("%PDF-1.5")).toBe(true);
    expect(s).toContain("/MediaBox [0 0 150 75]");
    expect(s).toContain("/ShadingType 2");
    expect(s).toContain("/FunctionType 3");
    expect(s).toContain("/BM /Multiply");
    expect(s).toContain("/ca 0.5");
    // xref: cada desplazamiento cae en el comienzo de su objeto
    const xrefAt = +/startxref\n(\d+)/.exec(s)![1];
    const lines = s.slice(xrefAt).split("\n"); const total = +lines[1].split(" ")[1];
    for (let i = 1; i < total; i++) { const off = +lines[2 + i].slice(0, 10); expect(s.slice(off, off + `${i} 0 obj`.length)).toBe(`${i} 0 obj`); }
  });
  it("las capas ocultas y los grupos ocultos no salen; la opacidad del grupo se multiplica", async () => {
    let doc = createDocument({ width: 100, height: 100 });
    const a = path({ id: "a" }), b = path({ id: "b" }), c = path({ id: "c", visible: false });
    doc = addLayer(addLayer(addLayer(doc, a), b), c);
    const g = createGroup(doc, ["a"], "G"); doc = g.doc; doc = updateGroup(doc, g.groupId!, { opacity: 0.4 });
    const g2 = createGroup(doc, ["b"], "H"); doc = g2.doc; doc = updateGroup(doc, g2.groupId!, { visible: false });
    const r = await encodePdfVector(doc, { deflate, rasterize: raster });
    expect(r.vectorLayers).toBe(1);
    expect(text(r.bytes)).toContain("/ca 0.4");
  });
  it("una capa con máscara o estilos no es vectorial pura", () => {
    expect(vectorItem(path())).not.toBeNull();
    expect(vectorItem(path({ fx: { shadow: { enabled: true, color: "#000000", opacity: 0.5, dx: 2, dy: 2, blur: 4 } } }))).toBeNull();
    expect(vectorItem(newTextLayer({ x: 0, y: 0 }))).toBeNull();
  });
});

// @ts-expect-error (pruebas en Node: sin tipos de node)
import { existsSync as exists, readFileSync as readF, writeFileSync as writeF } from "node:fs";
import { parseTrueType } from "./truetype";
const SANS = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf";

describe("PDF vectorial: texto real", () => {
  const run = exists(SANS) ? it : it.skip;
  run("incrusta la tipografía y deja el texto como texto, con respaldo a imagen si falta un glifo", async () => {
    const font = parseTrueType(new Uint8Array(readF(SANS)))!;
    let doc = createDocument({ width: 300, height: 120, background: "#ffffff" });
    doc = addLayer(doc, newTextLayer({ x: 10, y: 10, text: "Hola mundo\nÑandú 2026", fontFamily: "Liberation Sans", fontSize: 24, color: "#cc0000", underline: true }));
    doc = addLayer(doc, newTextLayer({ x: 10, y: 80, text: "😀 sin glifo", fontFamily: "Liberation Sans", fontSize: 18 }));
    const layout = (l: any) => {
      const lines = l.text.split("\n"); const w = (s: string) => [...s].reduce((a: number, ch: string) => a + (font.advance(font.glyphFor(ch.codePointAt(0)!)) / font.unitsPerEm) * l.fontSize, 0);
      return { lines, widths: lines.map(w), lh: l.fontSize * 1.2, sp: 0, width: Math.max(...lines.map(w)), baseline: (font.ascender / font.unitsPerEm) * l.fontSize };
    };
    const r = await encodePdfVector(doc, { deflate, rasterize: raster, fontFor: async () => font, textLayout: layout });
    expect(r.textLayers).toBe(1);
    expect(r.rasterLayers).toBe(1); // el emoji no está en la tipografía
    const s = text(r.bytes);
    expect(s).toContain("/Subtype /Type0"); expect(s).toContain("/CIDFontType2"); expect(s).toContain("/ToUnicode"); expect(s).toContain("/FontFile2");
    if ((globalThis as any).process?.env?.PDF_OUT) writeF((globalThis as any).process.env.PDF_OUT, r.bytes);
    // sin tipografía todo vuelve a rasterizarse
    const plain = await encodePdfVector(doc, { deflate, rasterize: raster });
    expect(plain.textLayers).toBe(0); expect(plain.rasterLayers).toBe(2);
  });
});
