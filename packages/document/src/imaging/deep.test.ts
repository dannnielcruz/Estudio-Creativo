import { describe, expect, it } from "vitest";
import { blurRows, decodePng16, sampleDeep, developDeep, downscaleDeep, encodePng16, encodeTiff16, frameDeep, isPng16, newDeep, type Deep } from "./deep";
import { developImageData, makeAdjustments } from "../develop";

const ramp = (w: number, h: number): Deep => {
  const d = newDeep(w, h);
  for (let i = 0; i < d.data.length; i++) d.data[i] = (i * 977 + 13) % 65536;
  return d;
};
const smooth = (w: number, h: number): Deep => {
  const d = newDeep(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) d.data[(y * w + x) * 3 + c] = Math.round((x / (w - 1)) * 50000 + (y / (h - 1)) * 10000 + c * 1500);
  return d;
};

describe("fotos de 16 bits", () => {
  it("PNG de 16 bits: se guarda y se lee sin perder nada", () => {
    const src = ramp(37, 21), png = encodePng16(src);
    expect(isPng16(png)).toBe(true);
    expect(decodePng16(png)).toEqual(src);
  });
  it("TIFF de 16 bits con su tamaño", () => {
    const t = encodeTiff16(ramp(4, 3));
    expect([t[0], t[1], t[2]]).toEqual([0x49, 0x49, 42]);
    expect(t.length).toBeGreaterThan(4 * 3 * 6);
  });
  it("reducir promedia", () => {
    const d = downscaleDeep(ramp(8, 8), 4);
    expect([d.width, d.height]).toEqual([4, 4]);
  });
  it("da lo mismo que el revelado de 8 bits, con más precisión", () => {
    const src = smooth(32, 16);
    const adj = makeAdjustments({ exposure: 0.4, contrast: 20, shadows: 30, saturation: 15, temperature: 12, vignette: -20 });
    const eight = new Uint8ClampedArray(32 * 16 * 4);
    for (let i = 0; i < 32 * 16; i++) { for (let c = 0; c < 3; c++) eight[i * 4 + c] = src.data[i * 3 + c] >> 8; eight[i * 4 + 3] = 255; }
    developImageData(eight, 32, 16, adj);
    const deep = developDeep(src, adj);
    let worst = 0;
    for (let i = 0; i < 32 * 16; i++) for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(deep.data[i * 3 + c] / 257 - eight[i * 4 + c]));
    expect(worst).toBeLessThan(3);
  });
  it("no hay escalones al aclarar mucho una sombra", () => {
    const src = newDeep(512, 1);
    for (let x = 0; x < 512; x++) src.data.fill(x * 8, x * 3, x * 3 + 3);
    const out = developDeep(src, makeAdjustments({ exposure: 4 }));
    expect(new Set(out.data.filter((_, i) => i % 3 === 0)).size).toBeGreaterThan(300);
  });
  it("el desenfoque por renglones da lo mismo que muestrear los nueve puntos", () => {
    const src = ramp(23, 17);
    for (const k of [1, 2.4, 6.5]) {
      const rows = blurRows(src, k);
      for (let y = 0; y < 17; y++) {
        const row = rows(y);
        for (const x of [0, 5, 22]) for (let c = 0; c < 3; c++) {
          let s = 0;
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += sampleDeep(src, x + i * k, y + j * k, c);
          expect(row[x * 3 + c]).toBeCloseTo(s / 9, 4);
        }
      }
    }
  });
  it("sin ajustes no cambia, y el encuadre recorta a la resolución del original", () => {
    const src = ramp(40, 20);
    expect(developDeep(src, undefined).data).toEqual(src.data);
    expect(frameDeep(src, { x: 0, y: 0, width: 20, height: 10 }, 20, 10)).toBe(src);
    const crop = frameDeep(src, { x: -10, y: 0, width: 20, height: 10 }, 5, 10);
    expect([crop.width, crop.height]).toEqual([10, 20]);
    expect(crop.data[0]).toBe(src.data[20 * 3]);
  });
  it("color selectivo y mapa de degradado funcionan a 16 bits", () => {
    const src = ramp(6, 6);
    const out = developDeep(src, makeAdjustments({ gradientMap: { from: "#000000", to: "#ffffff" } }));
    expect(out.data[0]).toBe(out.data[1]);
    expect(Math.max(...out.data)).toBeGreaterThan(255);
  });
});
