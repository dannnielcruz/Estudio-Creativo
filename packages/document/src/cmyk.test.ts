import { describe, expect, it } from "vitest";
import { cmykLabel, proofImageData, proofRgb, rgbToCmyk, TOTAL_INK } from "./cmyk";

describe("CMYK de prueba", () => {
  it("blanco sin tinta, negro solo K, rojo sin cian", () => {
    expect(rgbToCmyk(255, 255, 255)).toEqual({ c: 0, m: 0, y: 0, k: 0 });
    expect(rgbToCmyk(0, 0, 0)).toEqual({ c: 0, m: 0, y: 0, k: 1 });
    const r = rgbToCmyk(255, 0, 0);
    expect(r.c).toBe(0); expect(r.m).toBe(1); expect(r.y).toBe(1);
  });
  it("respeta el límite de tinta total", () => {
    for (const [r, g, b] of [[10, 10, 10], [0, 30, 60], [200, 20, 90], [255, 0, 255], [5, 5, 200]]) {
      const c = rgbToCmyk(r, g, b);
      expect(c.c + c.m + c.y + c.k).toBeLessThanOrEqual(TOTAL_INK + 1e-9);
    }
  });
  it("la prueba apaga los colores saturados y deja el blanco", () => {
    expect(proofRgb(255, 255, 255)).toEqual([255, 255, 255]);
    const [r, g, b] = proofRgb(0, 255, 0);
    expect(g).toBe(255); expect(r).toBeGreaterThan(0); expect(b).toBeGreaterThan(0);
  });
  it("cuenta los píxeles que cambian mucho y salta los transparentes", () => {
    const d = new Uint8ClampedArray([0, 255, 0, 255, 255, 255, 255, 255, 0, 255, 0, 0]);
    expect(proofImageData(d)).toBe(1);
    expect(Array.from(d.slice(8))).toEqual([0, 255, 0, 0]);
  });
  it("etiqueta en porcentajes", () => {
    expect(cmykLabel({ c: 0.123, m: 0.8, y: 0, k: 0.03 })).toBe("C 12 M 80 Y 0 K 3");
  });
});

import { encodeTiffCmyk } from "./cmyk";
describe("TIFF CMYK", () => {
  it("escribe un TIFF baseline CMYK con los datos esperados", () => {
    const t = encodeTiffCmyk(new Uint8ClampedArray([255, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 0]), 3, 1);
    const v = new DataView(t.buffer);
    expect(String.fromCharCode(t[0], t[1])).toBe("II");
    expect(v.getUint16(2, true)).toBe(42);
    const ifd = v.getUint32(4, true), n = v.getUint16(ifd, true);
    const tags = new Map<number, number>();
    for (let i = 0; i < n; i++) { const o = ifd + 2 + i * 12; tags.set(v.getUint16(o, true), v.getUint16(o + 2, true) === 3 && v.getUint32(o + 4, true) === 1 ? v.getUint16(o + 8, true) : v.getUint32(o + 8, true)); }
    expect(tags.get(256)).toBe(3); expect(tags.get(257)).toBe(1); expect(tags.get(262)).toBe(5); expect(tags.get(277)).toBe(4); expect(tags.get(332)).toBe(1);
    const off = tags.get(273)!;
    expect(tags.get(279)).toBe(12);
    // rojo = M100 Y100; blanco = sin tinta; transparente se aplana a blanco
    expect(Array.from(t.slice(off, off + 12))).toEqual([0, 255, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });
});
