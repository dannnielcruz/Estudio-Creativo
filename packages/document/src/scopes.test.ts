import { describe, expect, it } from "vitest";
import { computeScopes } from "./scopes";

const solid = (w: number, h: number, r: number, g: number, b: number) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = 255; }
  return d;
};

describe("scopes de video", () => {
  it("un gris liso da un solo nivel y vectorscopio en el centro", () => {
    const s = computeScopes(solid(32, 18, 128, 128, 128), 32, 18, 16, 64);
    expect(s.stats).toMatchObject({ min: 128, max: 128 });
    expect(s.hist.y[128]).toBe(1);
    expect(s.waveform[0 * 256 + 128]).toBe(1);
    expect(s.vector[32 * 64 + 32]).toBe(1);
  });
  it("un rojo puro se aleja del centro hacia Cr y marca el histograma R", () => {
    const s = computeScopes(solid(8, 8, 255, 0, 0), 8, 8, 8, 64);
    expect(s.hist.r[255]).toBe(1); expect(s.hist.g[0]).toBe(1);
    expect(s.vector[32 * 64 + 32]).toBe(0);
    expect(s.vector.indexOf(1)).toBeLessThan(32 * 64); // arriba del centro (Cr alto)
  });
  it("la parada separa los canales", () => {
    const s = computeScopes(solid(8, 8, 200, 100, 0), 8, 8, 4, 64);
    expect([s.parade.r[200], s.parade.g[100], s.parade.b[0]]).toEqual([1, 1, 1]);
  });
  it("cuenta los píxeles fuera de rango", () => {
    const s = computeScopes(solid(4, 4, 255, 255, 255), 4, 4);
    expect(s.stats.clipped).toBe(100);
  });
});
