import { describe, expect, it } from "vitest";
import { wheelDelta } from "./wheel";

const e = (o: Partial<{ altKey: boolean; shiftKey: boolean; deltaX: number; deltaY: number }>) => ({ altKey: false, shiftKey: false, deltaX: 0, deltaY: 0, ...o });
describe("rueda", () => {
  it("sin modificadores respeta los dos ejes", () => expect(wheelDelta(e({ deltaX: 3, deltaY: 40 }))).toEqual([3, 40]));
  it("con Alt el giro vertical pasa a horizontal", () => expect(wheelDelta(e({ altKey: true, deltaY: 40 }))).toEqual([40, 0]));
  it("con Mayús usa el eje mayor (macOS ya los intercambia)", () => {
    expect(wheelDelta(e({ shiftKey: true, deltaY: 40 }))).toEqual([40, 0]);
    expect(wheelDelta(e({ shiftKey: true, deltaX: 40 }))).toEqual([40, 0]);
  });
});

import { zoomFactor } from "./wheel";
describe("zoom con rueda", () => {
  it("una muesca de ratón cambia ~13 % y el trackpad es fino", () => {
    expect(zoomFactor({ deltaY: -100 })).toBeGreaterThan(1.1); expect(zoomFactor({ deltaY: -100 })).toBeLessThan(1.16);
    expect(zoomFactor({ deltaY: -4 })).toBeLessThan(1.05);
  });
  it("está acotado por evento (saltos enormes no disparan el zoom)", () => {
    expect(zoomFactor({ deltaY: -5000 })).toBeLessThan(1.16); expect(zoomFactor({ deltaY: 5000 })).toBeGreaterThan(0.86);
    expect(zoomFactor({ deltaY: -3, deltaMode: 1 })).toBeLessThan(1.35);
  });
  it("es simétrico", () => expect(zoomFactor({ deltaY: -100 }) * zoomFactor({ deltaY: 100 })).toBeCloseTo(1, 6));
});
