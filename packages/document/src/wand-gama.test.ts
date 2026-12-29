import { describe, expect, it } from "vitest";
import { wandMask } from "./selection";

describe("varita sin contigüidad (gama de colores)", () => {
  // rojo, azul, rojo en una fila
  const row = new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255, 255, 0, 0, 255]);
  it("contigua: solo la zona del clic", () => {
    expect(wandMask(row, 3, 1, 0, 0, 10).width).toBe(1);
  });
  it("gama: todo lo del mismo color, saltando lo distinto", () => {
    const m = wandMask(row, 3, 1, 0, 0, 10, false);
    expect(m.width).toBe(3);
    expect([...m.data]).toEqual([255, 0, 255]);
  });
});
