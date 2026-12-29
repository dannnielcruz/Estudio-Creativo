import { describe, expect, it } from "vitest";
import { cornerRadii, roundRectD, shapePoints } from "./shape";

describe("formas de UI", () => {
  it("el polígono y la estrella llenan su caja", () => {
    for (const s of [{ kind: "polygon" as const, sides: 3 }, { kind: "star" as const, sides: 5, ratio: 0.45 }]) {
      const pts = shapePoints(s, 100, 80);
      expect(pts).toHaveLength(s.kind === "star" ? 10 : 3);
      expect(Math.min(...pts.map((p) => p[0]))).toBeCloseTo(0);
      expect(Math.max(...pts.map((p) => p[0]))).toBeCloseTo(100);
      expect(Math.max(...pts.map((p) => p[1]))).toBeCloseTo(80);
    }
  });
  it("la línea va por el lado largo y la flecha apunta donde toca", () => {
    const line = shapePoints({ kind: "line", ratio: 6 }, 200, 40);
    expect(line.map((p) => p[1]).sort((a, b) => a - b)).toEqual([17, 17, 23, 23]);
    const tip = (s: Parameters<typeof shapePoints>[0], w: number, h: number) => shapePoints(s, w, h)[3];
    expect(tip({ kind: "arrow", ratio: 4 }, 200, 40)).toEqual([200, 20]);
    expect(tip({ kind: "arrow", ratio: 4, reverse: true }, 200, 40)).toEqual([0, 20]);
    expect(tip({ kind: "arrow", ratio: 4 }, 40, 200)).toEqual([20, 200]);
  });
  it("radios por esquina, limitados a media caja", () => {
    expect(cornerRadii({ radius: 8 }, 100, 40)).toEqual([8, 8, 8, 8]);
    expect(cornerRadii({ radius: 0, corners: [50, 0, 4, 0] }, 100, 40)).toEqual([20, 0, 4, 0]);
    expect(roundRectD(100, 40, [10, 0, 0, 0])).toContain("A10 10");
  });
});
