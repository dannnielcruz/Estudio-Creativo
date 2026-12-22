import { describe, expect, it } from "vitest";
import { hslToRgb, hsvToHex, parseHex, rgbToHex, rgbToHsl, rgbToHsv, withAlpha, type Rgb } from "./math";

describe("color", () => {
  it("lee hex corto, largo y con transparencia", () => {
    expect(parseHex("#f00")?.rgb).toEqual([255, 0, 0]);
    expect(parseHex("12ab34")?.rgb).toEqual([18, 171, 52]);
    expect(parseHex("#00000080")?.a).toBeCloseTo(0.5, 1);
    expect(parseHex("rojo")).toBeNull();
  });
  it("ida y vuelta por HSV y HSL", () => {
    const samples: Rgb[] = [[0, 0, 0], [255, 255, 255], [109, 94, 252], [18, 171, 52], [200, 100, 50]];
    for (const c of samples) {
      expect(hsvToHex(rgbToHsv(c))).toBe(rgbToHex(c));
      expect(hslToRgb(...rgbToHsl(c))).toEqual(c);
    }
  });
  it("solo añade el alfa si hay transparencia", () => {
    expect(withAlpha("#112233ff", 1)).toBe("#112233");
    expect(withAlpha("#112233", 0.5)).toBe("#11223380");
  });
});
