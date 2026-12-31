import { describe, expect, it } from "vitest";
import { localMask, newLocal, sanitizeLocals } from "./localadj";
import { maskCoverage, packMask, snapMaskToEdges, unpackMask } from "./segmask";

describe("máscaras automáticas", () => {
  const data = Uint8ClampedArray.from({ length: 40 * 30 }, (_, i) => (Math.floor(i / 40) < 15 ? 255 : 0));
  it("se guardan compactas y vuelven iguales", () => {
    const p = packMask(data, 40, 30);
    expect(p.rle.length).toBeLessThan(40);
    expect(unpackMask(p)).toEqual(data);
    expect(unpackMask({ ...p, w: 41 })).toBeNull();
    expect(unpackMask({ w: 2, h: 2, rle: "@@" })).toBeNull();
  });
  it("sobreviven a la validación del archivo y se escalan", () => {
    const l = { ...newLocal("mask"), subject: "sky" as const, mask: packMask(data, 40, 30) };
    const [back] = sanitizeLocals([l])!;
    expect(back).toMatchObject({ kind: "mask", subject: "sky" });
    const m = localMask(back, 80, 60);
    expect([m[0], m[m.length - 1]]).toEqual([255, 0]);
    expect(maskCoverage(m)).toBeCloseTo(0.5, 1);
    expect(sanitizeLocals([{ ...l, mask: { w: 2, h: 2, rle: "AA==" } }])).toBeUndefined();
  });
  it("pega el borde de la máscara al borde de la foto", () => {
    const w = 60, h = 40, rgba = new Uint8ClampedArray(w * h * 4), rough = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { rgba.fill(y < 20 ? 230 : 30, (y * w + x) * 4, (y * w + x) * 4 + 4); rough[y * w + x] = y < 23 ? 255 : 0; }
    const out = snapMaskToEdges(rough, rgba, w, h, 6);
    expect(out[10 * w + 30]).toBeGreaterThan(240);
    expect(out[21 * w + 30]).toBeLessThan(128);
  });
});
