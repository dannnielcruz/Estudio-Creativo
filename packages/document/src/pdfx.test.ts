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
