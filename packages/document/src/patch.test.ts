import { describe, expect, it } from "vitest";
import { patchHeal } from "./patch";

/** Fondo en rampa de gris con un punto negro en el centro. */
function scene() {
  const d = new Uint8ClampedArray(40 * 20 * 4);
  for (let y = 0; y < 20; y++) for (let x = 0; x < 40; x++) {
    const v = x >= 8 && x < 12 && y >= 8 && y < 12 ? 0 : 60 + x * 4;
    d.set([v, v, v, 255], (y * 40 + x) * 4);
  }
  return d;
}

describe("parche", () => {
  it("quita la mancha y casa con la luz de alrededor aunque copie de una zona más clara", () => {
    const d = scene();
    const box = { x: 6, y: 6, width: 8, height: 8 };
    patchHeal(d, 40, 20, box, (x, y) => (x >= 6 && x < 14 && y >= 6 && y < 14 ? 1 : 0), 20, 0);
    const at = (x: number, y: number) => d[(y * 40 + x) * 4];
    expect(Math.abs(at(10, 10) - 100)).toBeLessThan(3);
    expect(Math.abs(at(7, 7) - 88)).toBeLessThan(3);
    expect(at(30, 10)).toBe(180);
  });
});
