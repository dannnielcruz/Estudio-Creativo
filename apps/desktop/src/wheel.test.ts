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
