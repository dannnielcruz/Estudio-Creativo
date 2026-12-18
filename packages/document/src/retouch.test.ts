import { describe, expect, it } from "vitest";
import { falloff, stampClone, stampDodgeBurn, stampSmudge, type Region } from "./index";

const region = (w: number, h: number, f: (x: number, y: number) => number[]): Region => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(f(x, y), (y * w + x) * 4);
  return { x: 0, y: 0, width: w, height: h, data };
};
const at = (r: Region, x: number, y: number) => Array.from(r.data.slice((y * r.width + x) * 4, (y * r.width + x) * 4 + 4));

describe("retoque", () => {
  it("el peso cae del núcleo al borde", () => {
    expect(falloff(0, 10, 50)).toBe(1); expect(falloff(5, 10, 50)).toBe(1);
    expect(falloff(7.5, 10, 50)).toBeGreaterThan(0); expect(falloff(7.5, 10, 50)).toBeLessThan(1);
    expect(falloff(10, 10, 50)).toBe(0); expect(falloff(3, 10, 100)).toBe(1);
  });
  it("clonar copia el color del origen desplazado", () => {
    const src = region(20, 10, (x) => (x < 10 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
    const dst = region(20, 10, () => [0, 0, 255, 255]);
    stampClone(dst, src, 15, 5, -10, 0, 3, 100, 1);
    expect(at(dst, 15, 5)).toEqual([255, 0, 0, 255]);
    expect(at(dst, 19, 5)).toEqual([0, 0, 255, 255]); // fuera del sello
  });
  it("clonar respeta la cobertura de la selección", () => {
    const src = region(20, 10, () => [255, 0, 0, 255]); const dst = region(20, 10, () => [0, 0, 255, 255]);
    stampClone(dst, src, 10, 5, 0, 0, 6, 100, 1, (x) => (x < 10 ? 1 : 0));
    expect(at(dst, 8, 5)[0]).toBe(255); expect(at(dst, 12, 5)[0]).toBe(0);
  });
  it("difuminar arrastra el color de la posición anterior", () => {
    const before = region(20, 5, (x) => (x < 10 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
    const dst = region(20, 5, (x) => (x < 10 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
    stampSmudge(dst, before, 12, 2, 8, 2, 3, 100, 1);
    expect(at(dst, 12, 2)[0]).toBeGreaterThan(200); // el rojo llegó a donde era azul
  });
  it("esquivar aclara, quemar oscurece y no tocan lo transparente", () => {
    const a = region(10, 10, () => [100, 100, 100, 255]); const b = region(10, 10, () => [100, 100, 100, 255]);
    stampDodgeBurn(a, 5, 5, 4, 100, 1, "dodge"); stampDodgeBurn(b, 5, 5, 4, 100, 1, "burn");
    expect(at(a, 5, 5)[0]).toBeGreaterThan(100); expect(at(b, 5, 5)[0]).toBeLessThan(100);
    const t = region(10, 10, () => [100, 100, 100, 0]); stampDodgeBurn(t, 5, 5, 4, 100, 1, "dodge");
    expect(at(t, 5, 5)).toEqual([100, 100, 100, 0]);
  });
});
