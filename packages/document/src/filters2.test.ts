import { describe, expect, it } from "vitest";
import { FILTERS, applyFilter } from "./index";
import { edges, emboss, median, minMax, radialBlur, swirl, vignetteFilter, wave } from "./filters2";

const img = (w: number, h: number, f: (x: number, y: number) => number[]) => {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a.set(f(x, y), (y * w + x) * 4);
  return a;
};
const px = (a: Uint8ClampedArray, w: number, x: number, y: number) => Array.from(a.slice((y * w + x) * 4, (y * w + x) * 4 + 4));
const half = (w: number, h: number) => img(w, h, (x) => (x < w / 2 ? [0, 0, 0, 255] : [255, 255, 255, 255]));

describe("filtros adicionales", () => {
  it("están registrados y aplican con valores por defecto sin lanzar", () => {
    for (const id of ["emboss", "edges", "swirl", "wave", "vignette", "radialBlur", "median", "minmax"] as const) {
      expect(FILTERS.some((f) => f.id === id)).toBe(true);
      const d = half(16, 16);
      expect(applyFilter(id, d, 16, 16).length).toBe(16 * 16 * 4);
    }
  });
  it("bordes: plano da negro y el borde da claro (o al revés invertido)", () => {
    const d = half(20, 20); edges(d, 20, 20, 100, false);
    expect(px(d, 20, 3, 10)[0]).toBe(0);
    expect(px(d, 20, 10, 10)[0]).toBeGreaterThan(200);
    const e = half(20, 20); edges(e, 20, 20, 100, true);
    expect(px(e, 20, 3, 10)[0]).toBe(255);
  });
  it("relieve deja gris medio en zonas planas", () => {
    const d = half(20, 20); emboss(d, 20, 20, 135, 2);
    expect(px(d, 20, 3, 10)[0]).toBe(128);
    expect(px(d, 20, 10, 10)[0]).not.toBe(128);
  });
  it("mediana quita un punto aislado", () => {
    const d = img(9, 9, () => [50, 50, 50, 255]); d.set([255, 255, 255, 255], (4 * 9 + 4) * 4);
    median(d, 9, 9, 1);
    expect(px(d, 9, 4, 4)).toEqual([50, 50, 50, 255]);
  });
  it("viñeta oscurece esquinas y no toca el centro; negativa aclara", () => {
    const d = img(40, 40, () => [200, 200, 200, 255]); vignetteFilter(d, 40, 40, 100, 20);
    expect(px(d, 40, 20, 20)[0]).toBe(200);
    expect(px(d, 40, 0, 0)[0]).toBeLessThan(40);
    const e = img(40, 40, () => [100, 100, 100, 255]); vignetteFilter(e, 40, 40, -100, 20);
    expect(px(e, 40, 0, 0)[0]).toBeGreaterThan(200);
  });
  it("remolino y ondulación mueven píxeles pero conservan el centro plano y el alfa", () => {
    const d = half(40, 40); swirl(d, 40, 40, 360, 100);
    expect(px(d, 40, 5, 20)[3]).toBe(255);
    const before = half(40, 40); const w = half(40, 40); wave(w, 40, 40, 5, 20, false);
    expect(Array.from(w)).not.toEqual(Array.from(before));
    const flat = img(30, 30, () => [10, 20, 30, 255]); radialBlur(flat, 30, 30, 80, false);
    expect(px(flat, 30, 10, 10)).toEqual([10, 20, 30, 255]);
  });
});

describe("mínimo / máximo", () => {
  it("máximo ensancha lo claro y mínimo lo estrecha", () => {
    const wide = (id: boolean) => { const d = half(20, 20); minMax(d, 20, 20, 2, id); return d; };
    expect(px(wide(true), 20, 9, 10)[0]).toBe(255); // antes: oscuro junto al borde
    expect(px(wide(false), 20, 11, 10)[0]).toBe(0); // antes: claro junto al borde
    expect(px(wide(true), 20, 3, 10)[0]).toBe(0); // lejos del borde no cambia
    expect(px(wide(true), 20, 9, 10)[3]).toBe(255); // alfa intacto
  });
});
