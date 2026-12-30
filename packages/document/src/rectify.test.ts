import { describe, expect, it } from "vitest";
import { rectifyImage, rectifySize, type Quad } from "./warp";

describe("recortar en perspectiva", () => {
  it("mide el resultado con el mayor de los lados opuestos", () => {
    expect(rectifySize([[0, 0], [10, 0], [12, 20], [0, 18]])).toEqual({ width: 12, height: 20 });
  });
  it("lo que hay dentro del cuadrilátero llena el rectángulo", () => {
    // 4×4: la mitad derecha es roja
    const src = new Uint8ClampedArray(64);
    for (let i = 0; i < 16; i++) src.set(i % 4 >= 2 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4);
    const q: Quad = [[2, 0], [4, 0], [4, 4], [2, 4]];
    const r = rectifyImage(src, 4, 4, q, 2, 4)!;
    expect([r.width, r.height]).toEqual([2, 4]);
    expect(Array.from(r.data.slice(4, 8))).toEqual([255, 0, 0, 255]);
  });
});
