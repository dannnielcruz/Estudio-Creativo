import { describe, expect, it } from "vitest";
import { encodePdfCmyk, pdfText } from "./pdfx";

const pipe = async (d: Uint8Array, s: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([d as BlobPart]).stream().pipeThrough(s)).arrayBuffer());
const deflate = (d: Uint8Array) => pipe(d, new CompressionStream("deflate"));
const inflate = (d: Uint8Array) => pipe(d, new DecompressionStream("deflate"));
const text = (b: Uint8Array) => new TextDecoder("latin1").decode(b);
const cmyk = new Uint8Array([0, 255, 255, 0, 0, 0, 0, 255, 255, 255, 255, 255, 10, 20, 30, 40]);
const base = { cmyk, width: 2, height: 2, title: "Cartel", deflate, now: new Date("2026-12-18T12:00:00Z") };

describe("PDF CMYK / PDF/X-4", () => {
  it("con perfil: PDF/X-4 con intención de salida, XMP, TrimBox y xref correcto", async () => {
    const icc = new Uint8Array(200).map((_, i) => i);
    const pdf = await encodePdfCmyk({ ...base, icc, profileName: "FOGRA39" });
    const s = text(pdf);
    expect(s.startsWith("%PDF-1.6")).toBe(true);
    expect(s).toContain("/OutputIntents [6 0 R]");
    expect(s).toContain("/S /GTS_PDFX");
    expect(s).toContain("/DestOutputProfile 7 0 R");
    expect(s).toContain("<pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion>");
    expect(s).toContain("/TrimBox [0 0 0.48 0.48]"); // 2 px a 300 ppp
    expect(s).toContain("/ColorSpace [/ICCBased 7 0 R]");
    expect(s).toContain("/Trapped /False");
    // la tabla xref apunta a cada objeto
    const x = Number(/startxref\n(\d+)\n/.exec(s)![1]);
    expect(s.slice(x, x + 4)).toBe("xref");
    const rows = s.slice(x).split("\n").filter((l) => /^\d{10} 00000 n/.test(l));
    expect(rows).toHaveLength(9);
    rows.forEach((r, i) => expect(s.slice(Number(r.slice(0, 10))).startsWith(`${i + 1} 0 obj`)).toBe(true));
    // el perfil y los píxeles se recuperan tal cual
    const grab = (n: number) => {
      const at = s.indexOf(`${n} 0 obj`); const len = Number(/\/Length (\d+)/.exec(s.slice(at, at + 400))![1]);
      const st = s.indexOf("stream\n", at) + 7; return pdf.subarray(st, st + len);
    };
    expect(Array.from(await inflate(grab(7)))).toEqual(Array.from(icc));
    expect(Array.from(await inflate(grab(4)))).toEqual(Array.from(cmyk));
  });

  it("sin perfil: PDF CMYK normal que NO declara PDF/X", async () => {
    const s = text(await encodePdfCmyk(base));
    expect(s).toContain("/ColorSpace /DeviceCMYK");
    expect(s).not.toContain("OutputIntent");
    expect(s).not.toContain("PDF/X");
    expect(s).not.toContain("GTS_PDFX");
  });

  it("escapa y codifica los títulos", () => {
    expect(pdfText("a(b)\\c")).toBe("(a\\(b\\)\\\\c)");
    expect(pdfText("é").startsWith("<FEFF")).toBe(true);
  });
});

describe("sangrado y marcas de corte", () => {
  it("extiende el borde hacia fuera", async () => {
    const { extendBleed } = await import("./pdfx");
    const px = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]); // 2×1: rojo, verde
    const r = extendBleed(px, 2, 1, 2);
    expect([r.width, r.height]).toEqual([6, 5]);
    const at = (x: number, y: number) => Array.from(r.data.slice((y * 6 + x) * 4, (y * 6 + x) * 4 + 3));
    expect(at(0, 0)).toEqual([255, 0, 0]);
    expect(at(1, 4)).toEqual([255, 0, 0]);
    expect(at(5, 2)).toEqual([0, 255, 0]);
    expect(extendBleed(px, 2, 1, 0).data).toBe(px);
  });
  it("el sangrado agranda la página y el TrimBox conserva el tamaño final", async () => {
    // 4×4 px a 72 ppp con 1 px de sangrado: imagen 6×6 pt, final 4×4 pt; sin marcas S = 1.
    const pdf = text(await encodePdfCmyk({ ...base, cmyk: new Uint8Array(6 * 6 * 4), width: 6, height: 6, dpi: 72, bleedPx: 1 }));
    expect(pdf).toContain("/MediaBox [0 0 6 6]");
    expect(pdf).toContain("/TrimBox [1 1 5 5]");
    expect(pdf).toContain("/BleedBox [0 0 6 6]");
    expect(pdf).toContain("6 0 0 6 0 0 cm /Im0 Do");
    expect(pdf).not.toContain(" K 0.25 w");
  });
  it("las marcas de corte van fuera del sangrado y la página crece", async () => {
    const pdf = text(await encodePdfCmyk({ ...base, cmyk: new Uint8Array(6 * 6 * 4), width: 6, height: 6, dpi: 72, bleedPx: 1, marks: true }));
    // S = 1 + 3 + 14 + 2 = 20
    expect(pdf).toContain("/MediaBox [0 0 44 44]");
    expect(pdf).toContain("/TrimBox [20 20 24 24]");
    expect(pdf).toContain("/BleedBox [19 19 25 25]");
    expect(pdf).toContain("q 1 1 1 1 K 0.25 w");
    expect((pdf.match(/ l S/g) ?? []).length).toBe(8);
    const x = Number(/startxref\n(\d+)\n/.exec(pdf)![1]);
    expect(pdf.slice(x, x + 4)).toBe("xref");
  });
});
