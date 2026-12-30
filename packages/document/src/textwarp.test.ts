import { describe, expect, it } from "vitest";
import { activeWarp, sanitizeTextWarp, warpedBox } from "./textwarp";

describe("texto deformado", () => {
  const box = { x: 10, y: 20, width: 200, height: 40 };
  it("sin curvatura o sobre un trazado no deforma", () => {
    expect(activeWarp({ warp: { preset: "arc", bend: 0, vertical: false } })).toBeNull();
    expect(activeWarp({ warp: { preset: "arc", bend: 0.5, vertical: false }, pathId: "p" })).toBeNull();
  });
  it("el arco hace la caja más alta", () => {
    const r = warpedBox({ preset: "arc", bend: 0.5, vertical: false }, box);
    expect(r.height).toBeGreaterThan(box.height * 1.5);
  });
  it("descarta formas desconocidas y limita la curvatura", () => {
    expect(sanitizeTextWarp({ preset: "nube", bend: 1 })).toBeUndefined();
    expect(sanitizeTextWarp({ preset: "flag", bend: 7 })).toEqual({ preset: "flag", bend: 1, vertical: false });
  });
});
