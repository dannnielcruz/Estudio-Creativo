import { describe, expect, it } from "vitest";
import { approxCmykBytes } from "./cmyk";
import { addLayer, createDocument, newShapeLayer } from "./document";
import { applyInks, inkFor, normalizePrint, registerInk, PURE_BLACK, type PrintData } from "./inks";
import { encodePdfVector } from "./pdfvector";

const convert = (rgb: Uint8Array) => {
  const rgba = new Uint8Array((rgb.length / 3) * 4).fill(255);
  for (let i = 0; i < rgb.length / 3; i++) rgba.set(rgb.subarray(i * 3, i * 3 + 3), i * 4);
  return approxCmykBytes(rgba);
};
const pipe = async (d: Uint8Array, s: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([d as BlobPart]).stream().pipeThrough(s)).arrayBuffer());
const deflate = (d: Uint8Array) => pipe(d, new CompressionStream("deflate"));
const latin = new TextDecoder("latin1");
/** El PDF con los flujos descomprimidos al final. */
const text = async (b: Uint8Array) => {
  let out = latin.decode(b);
  for (let at = 0; (at = out.indexOf("stream\n", at)) >= 0 && at < b.length; at += 7) {
    const end = out.indexOf("\nendstream", at);
    try { out += latin.decode(await pipe(b.subarray(at + 7, end), new DecompressionStream("deflate"))); } catch { /* sin comprimir */ }
  }
  return out;
};

describe("tintas exactas", () => {
  it("cada mezcla tiene su color de pantalla y se reutiliza", () => {
    const a = registerInk({} as { print?: PrintData }, { c: 100, m: 0, y: 0, k: 0 });
    const b = registerInk(a.doc, { c: 100, m: 0, y: 0, k: 0, spot: "Azul marca" });
    expect(b.hex).not.toBe(a.hex);
    expect(registerInk(b.doc, { c: 100, m: 0, y: 0, k: 0 }).hex).toBe(a.hex);
    expect(normalizePrint(b.doc.print)).toEqual(b.doc.print);
    expect(normalizePrint({ inks: { malo: {} } })).toBeUndefined();
  });
  it("el negro de texto y líneas sale solo en K, salvo que se apague", () => {
    expect(inkFor(undefined, "#0f0f0f")).toEqual(PURE_BLACK);
    expect(inkFor({ inks: {}, pureBlack: false }, "#000000")).toBeUndefined();
    const px = Uint8ClampedArray.from([0, 0, 0, 255]);
    expect([...applyInks(approxCmykBytes(px), px, undefined, { black: true })]).toEqual([0, 0, 0, 255]);
  });
  it("el PDF conserva los valores CMYK, la tinta plana y las cajas de imprenta", async () => {
    const cyan = registerInk(createDocument({ width: 600, height: 400 }), { c: 100, m: 0, y: 0, k: 0 });
    const spot = registerInk(cyan.doc, { c: 0, m: 90, y: 80, k: 0, spot: "Rojo Casa" });
    let doc = { ...spot.doc, colorMode: "cmyk" as const, background: "#ffffff" };
    doc = addLayer(doc, { ...newShapeLayer({ x: 10, y: 10, shape: "rect" }), fill: cyan.hex, stroke: "#000000", strokeWidth: 4 }, null) as typeof doc;
    doc = addLayer(doc, { ...newShapeLayer({ x: 200, y: 10, shape: "rect" }), fill: spot.hex, stroke: null }, null) as typeof doc;
    const r = await encodePdfVector(doc, {
      deflate, rasterize: async () => null,
      cmyk: { convert, icc: new Uint8Array([1, 2, 3]), profileName: "Prueba", print: { bleedPx: 36, marks: true } },
    });
    const t = await text(r.bytes);
    expect(r.rasterLayers).toBe(0);
    expect(t).toContain("1 0 0 0 k");
    expect(t).toContain("0 0 0 1 K");
    expect(t).toContain("/Separation /Rojo#20Casa /DeviceCMYK");
    expect(t).toContain("/CS1 cs 1 scn");
    expect(t).not.toMatch(/ rg\b| RG\b|DeviceRGB/);
    for (const k of ["/TrimBox", "/BleedBox", "/OutputIntents", "PDF/X-4", "/ID ["]) expect(t).toContain(k);
  });
  it("sin salida CMYK el PDF sigue siendo RGB", async () => {
    const doc = addLayer(createDocument({ width: 100, height: 100 }), { ...newShapeLayer({ x: 0, y: 0, shape: "rect" }), fill: "#ff0000" }, null);
    const t = await text((await encodePdfVector(doc, { deflate, rasterize: async () => null })).bytes);
    expect(t).toContain("1 0 0 rg");
    expect(t).not.toMatch(/DeviceCMYK|TrimBox/);
  });
});
