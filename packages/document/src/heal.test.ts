import { describe, expect, it } from "vitest";
import { stampHeal, stampRedEye, stampSpot } from "./index";

const flat = (w: number, h: number, c: number[]) => { const a = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) a.set(c, i * 4); return a; };
const reg = (w: number, h: number, data: Uint8ClampedArray) => ({ x: 0, y: 0, width: w, height: h, data });
const at = (a: Uint8ClampedArray, w: number, x: number, y: number) => Array.from(a.slice((y * w + x) * 4, (y * w + x) * 4 + 4));

describe("curación", () => {
  it("curación puntual cubre una mancha con el color del entorno", () => {
    const d = flat(40, 40, [200, 100, 50, 255]);
    for (let y = 18; y < 22; y++) for (let x = 18; x < 22; x++) d.set([0, 0, 0, 255], (y * 40 + x) * 4);
    stampSpot(reg(40, 40, d), 20, 20, 10, 100, 1);
    const p = at(d, 40, 20, 20);
    expect(Math.abs(p[0] - 200)).toBeLessThan(3);
    expect(at(d, 40, 2, 2)).toEqual([200, 100, 50, 255]); // fuera, intacto
  });
  it("corrector transfiere detalle pero conserva el tono del destino", () => {
    const w = 20, h = 10, src = flat(w, h, [200, 0, 0, 255]);
    const dst = new Uint8ClampedArray(src);
    for (let y = 0; y < h; y++) for (let x = 10; x < w; x++) dst.set([0, 0, 200, 255], (y * w + x) * 4);
    const lp = new Uint8ClampedArray(dst); // paso bajo ≈ el propio plano
    stampHeal(reg(w, h, dst), reg(w, h, new Uint8ClampedArray(src)), lp, 15, 5, -10, 0, 4, 100, 1);
    expect(at(dst, w, 15, 5)).toEqual([0, 0, 200, 255]);
  });
  it("ojos rojos oscurece el rojo puro y no toca el gris", () => {
    const d = flat(10, 10, [255, 20, 20, 255]); d.set([120, 120, 120, 255], 0);
    stampRedEye(reg(10, 10, d), 5, 5, 20, 100, 1);
    expect(at(d, 10, 5, 5)[0]).toBeLessThan(60);
    expect(at(d, 10, 0, 0)).toEqual([120, 120, 120, 255]);
  });
});
