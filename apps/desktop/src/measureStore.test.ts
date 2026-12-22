import { describe, expect, it } from "vitest";
import { measure, measureText } from "./measureStore";

describe("regla", () => {
  it("distancia y ángulo", () => {
    const m = measure({ x: 0, y: 0 }, { x: 3, y: 4 });
    expect(m.len).toBeCloseTo(5);
    expect(m.ang).toBeCloseTo(-53.13, 1);
    expect(measure({ x: 0, y: 0 }, { x: 10, y: 0 }).ang).toBe(0);
    expect(measure({ x: 0, y: 0 }, { x: 0, y: -10 }).ang).toBeCloseTo(90);
    expect(measure({ x: 5, y: 5 }, { x: 5, y: 15 }).ang).toBeCloseTo(-90);
  });
  it("texto en español con coma decimal", () => {
    expect(measureText({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe("D: 5 px · Á: -53,1° · ΔX: 3 · ΔY: 4");
  });
});
