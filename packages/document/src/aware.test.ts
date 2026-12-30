import { describe, expect, it } from "vitest";
import { contentFill, contentMove, findFillSource } from "./aware";

const W = 80, H = 60;
/** Fondo con franjas horizontales y un cuadrado rojo encima. */
function scene() {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d.set(y % 10 < 5 ? [40, 120, 200, 255] : [200, 220, 240, 255], (y * W + x) * 4);
  for (let y = 22; y < 34; y++) for (let x = 20; x < 32; x++) d.set([220, 0, 0, 255], (y * W + x) * 4);
  return d;
}
const box = { x: 19, y: 21, width: 14, height: 14 };
const cover = (x: number, y: number) => (x >= 19 && x < 33 && y >= 21 && y < 35 ? 1 : 0);
const at = (d: Uint8ClampedArray, x: number, y: number) => Array.from(d.slice((y * W + x) * 4, (y * W + x) * 4 + 3));
const isRed = (d: Uint8ClampedArray, x: number, y: number) => at(d, x, y)[0] > 180 && at(d, x, y)[1] < 80;

describe("rellenar y mover según el entorno", () => {
  it("elige una zona alineada con las franjas y tapa el objeto sin rastro", () => {
    const d = scene();
    const src = findFillSource(d, W, H, box, cover)!;
    expect(Math.abs(src.dy % 10)).toBe(0);
    expect(contentFill(d, W, H, box, cover)).toBe(true);
    for (const [x, y] of [[25, 27], [21, 23], [31, 33]]) {
      const want = y % 10 < 5 ? [40, 120, 200] : [200, 220, 240];
      at(d, x, y).forEach((v, i) => expect(Math.abs(v - want[i])).toBeLessThan(8));
    }
  });

  it("mueve el objeto y rellena el hueco", () => {
    const d = scene();
    expect(contentMove(d, W, H, box, cover, 30, 10)).toBe(true);
    expect(isRed(d, 55, 37)).toBe(true);
    expect(isRed(d, 25, 27)).toBe(false);
  });

  it("si la zona ocupa casi toda la imagen, no hace nada", () => {
    const d = scene(), before = d.slice();
    expect(contentFill(d, W, H, { x: 2, y: 2, width: 76, height: 56 }, (x, y) => (x >= 2 && x < 78 && y >= 2 && y < 58 ? 1 : 0))).toBe(false);
    expect(d).toEqual(before);
  });
});
