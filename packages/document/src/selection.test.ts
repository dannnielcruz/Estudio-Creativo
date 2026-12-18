import { describe, expect, it } from "vitest";
import { combineMasks, ellipseMask, featherMask, growMask, invertMask, maskAt, maskIsEmpty, polygonMask, rectMask, wandMask } from "./index";

const count = (m: { data: Uint8ClampedArray }) => m.data.reduce((s, v) => s + (v ? 1 : 0), 0);

describe("selecciones por máscara", () => {
  it("rectángulo y elipse", () => {
    const r = rectMask({ x: 10, y: 10, width: 20, height: 10 }, 100, 100);
    expect(count(r)).toBe(200);
    const e = ellipseMask({ x: 0, y: 0, width: 20, height: 20 }, 100, 100);
    expect(maskAt(e, 10, 10)).toBe(255);
    expect(maskAt(e, 0, 0)).toBe(0); // esquina fuera del círculo
    expect(count(e)).toBeGreaterThan(280); expect(count(e)).toBeLessThan(330); // ≈ π·10² = 314
  });
  it("se acota al documento", () => {
    const r = rectMask({ x: -5, y: -5, width: 20, height: 20 }, 10, 10);
    expect([r.x, r.y, r.width, r.height]).toEqual([0, 0, 10, 10]);
    expect(maskIsEmpty(rectMask({ x: 200, y: 0, width: 5, height: 5 }, 10, 10))).toBe(true);
  });
  it("lazo: relleno de un triángulo", () => {
    const t = polygonMask([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 0, y: 20 }], 50, 50);
    expect(maskAt(t, 2, 2)).toBe(255);
    expect(maskAt(t, 18, 18)).toBe(0);
    expect(count(t)).toBeGreaterThan(180); expect(count(t)).toBeLessThan(220); // ≈ 200
  });
  it("varita: región contigua y tolerancia", () => {
    const W = 8, H = 4; const px = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px.set(x < 4 ? [200, 0, 0, 255] : [0, 0, 200, 255], (y * W + x) * 4);
    const m = wandMask(px, W, H, 1, 1, 10);
    expect([m.x, m.width, m.height]).toEqual([0, 4, 4]);
    expect(maskAt(m, 5, 1)).toBe(0);
  });
  it("sumar, restar e intersecar", () => {
    const a = rectMask({ x: 0, y: 0, width: 10, height: 10 }, 100, 100), b = rectMask({ x: 5, y: 5, width: 10, height: 10 }, 100, 100);
    expect(count(combineMasks(a, b, "add"))).toBe(175);
    expect(count(combineMasks(a, b, "subtract"))).toBe(75);
    expect(count(combineMasks(a, b, "intersect"))).toBe(25);
    expect(combineMasks(a, b, "replace")).toBe(b);
  });
  it("invertir", () => {
    const a = rectMask({ x: 0, y: 0, width: 10, height: 10 }, 20, 20);
    const i = invertMask(a, 20, 20);
    expect(maskAt(i, 5, 5)).toBe(0); expect(maskAt(i, 15, 15)).toBe(255);
    expect(count(i)).toBe(300);
    expect(maskIsEmpty(invertMask(rectMask({ x: 0, y: 0, width: 20, height: 20 }, 20, 20), 20, 20))).toBe(true);
  });
  it("ampliar y contraer", () => {
    const a = rectMask({ x: 10, y: 10, width: 10, height: 10 }, 100, 100);
    const g = growMask(a, 3, 100, 100);
    expect([g.x, g.y, g.width, g.height]).toEqual([7, 7, 16, 16]);
    const s = growMask(a, -2, 100, 100);
    expect([s.x, s.y, s.width, s.height]).toEqual([12, 12, 6, 6]);
    expect(maskIsEmpty(growMask(a, -6, 100, 100))).toBe(true);
  });
  it("pluma suaviza el borde sin cambiar el centro", () => {
    const a = rectMask({ x: 20, y: 20, width: 40, height: 40 }, 100, 100);
    const f = featherMask(a, 4, 100, 100);
    expect(maskAt(f, 40, 40)).toBe(255);
    const edge = maskAt(f, 20, 40);
    expect(edge).toBeGreaterThan(40); expect(edge).toBeLessThan(215);
    expect(maskAt(f, 18, 40)).toBeGreaterThan(0);
  });
});
