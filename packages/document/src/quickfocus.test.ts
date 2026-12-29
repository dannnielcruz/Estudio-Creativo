import { describe, expect, it } from "vitest";
import { maskAt, quickMask, stampFocus, stampSponge, type Region } from "./index";

const region = (w: number, h: number, f: (x: number, y: number) => number[]): Region => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(f(x, y), (y * w + x) * 4);
  return { x: 0, y: 0, width: w, height: h, data };
};
const at = (r: Region, x: number, y: number) => Array.from(r.data.slice((y * r.width + x) * 4, (y * r.width + x) * 4 + 4));
const halves = () => region(40, 20, (x) => (x < 20 ? [255, 0, 0, 255] : [0, 0, 255, 255]));

describe("selección rápida", () => {
  it("se extiende por el color que toca el pincel y se detiene en el borde", () => {
    const m = quickMask(halves().data, 40, 20, 8, 10, 3, 20);
    expect(maskAt(m, 2, 2)).toBe(255);
    expect(maskAt(m, 19, 18)).toBe(255);
    expect(maskAt(m, 22, 10)).toBe(0);
  });
  it("fuera de la imagen no elige nada", () => {
    expect(quickMask(halves().data, 40, 20, 200, 200, 3, 20).width).toBe(0);
  });
});

describe("desenfocar, enfocar y esponja", () => {
  const copy = (r: Region): Region => ({ ...r, data: new Uint8ClampedArray(r.data) });
  it("desenfocar mezcla el borde", () => {
    const r = halves();
    stampFocus(r, copy(r), 20, 10, 6, 100, 1, "blur");
    expect(at(r, 19, 10)[2]).toBeGreaterThan(50);
    expect(at(r, 19, 10)[0]).toBeLessThan(230);
    expect(at(r, 2, 10)).toEqual([255, 0, 0, 255]);
  });
  it("desenfocar junto a lo transparente no oscurece el color", () => {
    const r = region(20, 10, (x) => (x < 10 ? [200, 100, 50, 255] : [0, 0, 0, 0]));
    stampFocus(r, copy(r), 10, 5, 5, 100, 1, "blur");
    expect(at(r, 9, 5).slice(0, 3)).toEqual([200, 100, 50]);
    expect(at(r, 9, 5)[3]).toBeLessThan(255);
    expect(at(r, 10, 5).slice(0, 3)).toEqual([200, 100, 50]);
  });
  it("enfocar aumenta el contraste en el borde", () => {
    const r = region(40, 20, (x) => (x < 20 ? [100, 100, 100, 255] : [150, 150, 150, 255]));
    stampFocus(r, copy(r), 20, 10, 6, 100, 1, "sharpen");
    expect(at(r, 19, 10)[0]).toBeLessThan(100);
    expect(at(r, 20, 10)[0]).toBeGreaterThan(150);
  });
  it("la esponja quita y sube saturación", () => {
    const less = region(10, 10, () => [200, 50, 50, 255]);
    stampSponge(less, 5, 5, 4, 100, 1, "desaturate");
    expect(at(less, 5, 5)[0] - at(less, 5, 5)[1]).toBeLessThan(150);
    const more = region(10, 10, () => [200, 50, 50, 255]);
    stampSponge(more, 5, 5, 4, 100, 1, "saturate");
    expect(at(more, 5, 5)[0] - at(more, 5, 5)[1]).toBeGreaterThan(150);
  });
});
