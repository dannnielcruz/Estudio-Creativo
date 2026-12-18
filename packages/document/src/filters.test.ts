import { describe, expect, it } from "vitest";
import { FILTERS, addNoise, applyFilter, defaultParams, gaussianBlur, grayscale, invert, motionBlur, pixelate, posterize, sharpen, threshold } from "./index";

const img = (w: number, h: number, f: (x: number, y: number) => number[]) => {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a.set(f(x, y), (y * w + x) * 4);
  return a;
};
const px = (a: Uint8ClampedArray, w: number, x: number, y: number) => Array.from(a.slice((y * w + x) * 4, (y * w + x) * 4 + 4));
const checker = (w: number, h: number) => img(w, h, (x, y) => ((x + y) % 2 ? [255, 255, 255, 255] : [0, 0, 0, 255]));

describe("filtros", () => {
  it("el desenfoque no cambia una imagen plana y suaviza un patrón", () => {
    const flat = img(20, 20, () => [120, 60, 30, 255]);
    gaussianBlur(flat, 20, 20, 6);
    expect(px(flat, 20, 10, 10)).toEqual([120, 60, 30, 255]);
    const c = checker(20, 20); gaussianBlur(c, 20, 20, 3);
    const v = px(c, 20, 10, 10)[0];
    expect(v).toBeGreaterThan(90); expect(v).toBeLessThan(165);
  });
  it("el desenfoque respeta la transparencia (no mancha el color de los bordes)", () => {
    const a = img(20, 1, (x) => (x < 10 ? [255, 0, 0, 255] : [0, 0, 0, 0]));
    gaussianBlur(a, 20, 1, 4);
    const edge = px(a, 20, 10, 0);
    expect(edge[3]).toBeGreaterThan(0); expect(edge[3]).toBeLessThan(255);
    expect(edge[0]).toBeGreaterThan(240); // sigue siendo rojo, no se oscurece hacia el negro transparente
  });
  it("movimiento horizontal mezcla en x y no en y", () => {
    const a = img(21, 3, (x) => (x === 10 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
    motionBlur(a, 21, 3, 0, 5);
    expect(px(a, 21, 8, 1)[0]).toBeGreaterThan(30);
    expect(px(a, 21, 0, 1)[0]).toBe(0);
    const v = img(3, 21, (_x, y) => (y === 10 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
    motionBlur(v, 3, 21, 0, 5);
    expect(px(v, 3, 1, 8)[0]).toBe(0);
  });
  it("enfocar aumenta el contraste del borde y no toca el alfa", () => {
    const a = img(20, 1, (x) => (x < 10 ? [100, 100, 100, 255] : [160, 160, 160, 200]));
    sharpen(a, 20, 1, 200, 2);
    expect(px(a, 20, 9, 0)[0]).toBeLessThan(100);
    expect(px(a, 20, 10, 0)[0]).toBeGreaterThan(160);
    expect(px(a, 20, 10, 0)[3]).toBe(200);
  });
  it("ruido determinista", () => {
    const a = img(8, 8, () => [128, 128, 128, 255]), b = img(8, 8, () => [128, 128, 128, 255]);
    addNoise(a, 30, false, 7); addNoise(b, 30, false, 7);
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(img(8, 8, () => [128, 128, 128, 255])));
    const m = img(4, 4, () => [100, 100, 100, 255]); addNoise(m, 50, true, 3);
    expect(px(m, 4, 1, 1)[0]).toBe(px(m, 4, 1, 1)[1]);
  });
  it("pixelar deja celdas de un solo color", () => {
    const a = img(8, 8, (x) => [x * 30, 0, 0, 255]);
    pixelate(a, 8, 8, 4);
    expect(px(a, 8, 0, 0)).toEqual(px(a, 8, 3, 3));
    expect(px(a, 8, 0, 0)).not.toEqual(px(a, 8, 4, 0));
  });
  it("invertir dos veces es la identidad; B/N, posterizar y umbral", () => {
    const a = img(4, 4, (x, y) => [x * 40, y * 40, 7, 255]); const o = Array.from(a);
    invert(a); expect(Array.from(a)).not.toEqual(o); invert(a); expect(Array.from(a)).toEqual(o);
    const g = img(2, 1, () => [200, 100, 50, 255]); grayscale(g);
    expect(px(g, 2, 0, 0)[0]).toBe(px(g, 2, 0, 0)[2]);
    const p = img(2, 1, (x) => [x ? 200 : 20, 0, 0, 255]); posterize(p, 2);
    expect([px(p, 2, 0, 0)[0], px(p, 2, 1, 0)[0]]).toEqual([0, 255]);
    const t = img(2, 1, (x) => [x ? 200 : 20, x ? 200 : 20, x ? 200 : 20, 255]); threshold(t, 128);
    expect([px(t, 2, 0, 0)[0], px(t, 2, 1, 0)[0]]).toEqual([0, 255]);
  });
  it("cada filtro del catálogo se aplica con sus valores por defecto sin romper el tamaño", () => {
    for (const f of FILTERS) {
      const a = checker(12, 9);
      expect(applyFilter(f.id, a, 12, 9, defaultParams(f.id)).length).toBe(12 * 9 * 4);
    }
  });
});
