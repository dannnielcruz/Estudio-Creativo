import { describe, expect, it } from "vitest";
import { BRUSH_PRESETS, pressureSize, smoothStep } from "./brushPresets";

describe("pinceles", () => {
  it("la presión reduce el tamaño solo si está activa", () => {
    expect(pressureSize(40, 1, true)).toBe(40);
    expect(pressureSize(40, 0, true)).toBe(10);
    expect(pressureSize(40, 0.1, false)).toBe(40);
  });
  it("el estabilizador retrasa el punto y sin él lo sigue exacto", () => {
    expect(smoothStep({ x: 0, y: 0 }, { x: 10, y: 0 }, 0)).toEqual({ x: 10, y: 0 });
    const s = smoothStep({ x: 0, y: 0 }, { x: 10, y: 0 }, 80);
    expect(s.x).toBeGreaterThan(0); expect(s.x).toBeLessThan(5);
  });
  it("los preajustes tienen ids únicos y valores válidos", () => {
    expect(new Set(BRUSH_PRESETS.map((p) => p.id)).size).toBe(BRUSH_PRESETS.length);
    for (const p of BRUSH_PRESETS) { expect(p.opts.brushSize).toBeGreaterThan(0); expect(p.opts.brushOpacity).toBeLessThanOrEqual(100); expect(p.opts.brushSpacing).toBeGreaterThanOrEqual(1); }
  });
});
