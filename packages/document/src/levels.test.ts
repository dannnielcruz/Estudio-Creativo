import { describe, expect, it } from "vitest";
import { applyGradientMap, applyLevels, autoLevels, cleanLevels, computeHistogram, defaultAdjustments, developImageData, identityLevels, isNeutral, normalizeAdjustments } from "./index";

describe("niveles y mapa de degradado", () => {
  it("unos niveles sin cambio no se guardan", () => {
    expect(cleanLevels(identityLevels())).toBeUndefined();
    expect(isNeutral(normalizeAdjustments({ ...defaultAdjustments(), levels: identityLevels() }))).toBe(true);
    expect(cleanLevels({ black: 300, white: 0 })).toMatchObject({ black: 253, white: 255 });
  });
  it("negro, blanco y gamma estiran la entrada", () => {
    const l = { ...identityLevels(), black: 51, white: 204 };
    expect(applyLevels(0.1, l)).toBe(0);
    expect(applyLevels(0.9, l)).toBe(1);
    expect(applyLevels(0.5, l)).toBeCloseTo(0.5, 2);
    expect(applyLevels(0.5, { ...identityLevels(), gamma: 2 })).toBeGreaterThan(0.7);
  });
  it("se aplican al revelar", () => {
    const px = new Uint8ClampedArray([51, 128, 204, 255]);
    developImageData(px, 1, 1, { ...defaultAdjustments(), levels: { ...identityLevels(), black: 51, white: 204 } });
    expect([px[0], px[2]]).toEqual([0, 255]);
  });
  it("automático toma los extremos reales del histograma", () => {
    const data = new Uint8ClampedArray(400);
    for (let i = 0; i < 100; i++) data.set(i < 50 ? [60, 60, 60, 255] : [190, 190, 190, 255], i * 4);
    expect(autoLevels(computeHistogram(data))).toMatchObject({ black: 60, white: 190 });
  });
  it("el mapa de degradado colorea según la luz y respeta lo transparente", () => {
    const px = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255, 9, 9, 9, 0]);
    applyGradientMap(px, { from: "#ff0000", to: "#0000ff" });
    expect(Array.from(px)).toEqual([255, 0, 0, 255, 0, 0, 255, 255, 9, 9, 9, 0]);
  });
});
