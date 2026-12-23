import { describe, expect, it } from "vitest";
import { bristles, grainAlpha } from "./brushEngine";

describe("grano y cerdas", () => {
  it("con más presión el grano se llena", () => {
    const heights = Array.from({ length: 101 }, (_, i) => i / 100);
    for (const kind of ["paper", "chalk", "charcoal"] as const) {
      const mean = (s: number) => heights.reduce((t, h) => t + grainAlpha(kind, s, h), 0) / heights.length;
      expect(mean(0.3)).toBeLessThan(mean(0.6));
      expect(mean(0.6)).toBeLessThan(mean(1));
      expect(mean(1)).toBeGreaterThan(kind === "paper" ? 0.65 : 0.75);
      expect(mean(0.3)).toBeLessThan(0.25);
    }
  });
  it("el grafito no llega a negro y la tiza deja ver el papel", () => {
    expect(Math.max(grainAlpha("paper", 1, 1), grainAlpha("paper", 1, 0.5))).toBeLessThan(0.8);
    expect(grainAlpha("chalk", 1, 0.05)).toBe(0);
    expect(grainAlpha("charcoal", 1, 0.9)).toBe(1);
  });
  it("sin textura no cambia nada", () => expect(grainAlpha("none", 0.4, 0.9)).toBe(0.4));
  it("las cerdas cubren todo el ancho", () => {
    const at = bristles().map((b) => b.at);
    expect(Math.min(...at)).toBeLessThan(-0.45);
    expect(Math.max(...at)).toBeGreaterThan(0.45);
  });
});
