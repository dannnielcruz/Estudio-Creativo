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
