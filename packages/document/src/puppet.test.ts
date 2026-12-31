import { describe, expect, it } from "vitest";
import { pinsMoved, puppetFunction } from "./puppet";

const pin = (x: number, y: number, tx = x, ty = y) => ({ x, y, tx, ty });

describe("marioneta", () => {
  it("sin chinchetas movidas todo queda igual", () => {
    const f = puppetFunction([pin(10, 10), pin(90, 10), pin(50, 80)]);
    const [x, y] = f(33, 47);
    expect(x).toBeCloseTo(33);
    expect(y).toBeCloseTo(47);
    expect(pinsMoved([pin(1, 1)])).toBe(false);
  });
  it("una sola chincheta mueve la imagen entera", () => {
    expect(puppetFunction([pin(0, 0, 5, -3)])(40, 20)).toEqual([45, 17]);
  });
  it("cada chincheta llega a su destino y lo lejano apenas se mueve", () => {
    const f = puppetFunction([pin(0, 0), pin(100, 0), pin(100, 100, 130, 100), pin(0, 100)]);
    expect(f(100, 100)).toEqual([130, 100]);
    expect(Math.hypot(f(1, 1)[0] - 1, f(1, 1)[1] - 1)).toBeLessThan(0.5);
    expect(f(90, 90)[0]).toBeGreaterThan(100);
  });
  it("dos chinchetas giran sin estirar", () => {
    const f = puppetFunction([pin(0, 0), pin(10, 0, 0, 10)]);
    const a = f(5, 5), b = f(5, 6);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeCloseTo(1, 1);
  });
});
