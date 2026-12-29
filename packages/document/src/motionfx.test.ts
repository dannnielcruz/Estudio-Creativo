import { describe, expect, it } from "vitest";
import { applyMotionFx } from "./motionfx";
import type { MotionFx } from "./motion";

const base: MotionFx = { grad: 0, gradHue: 0, gradHue2: 0, gradAngle: 0, glow: 0, tint: 0, tintHue: 0, noise: 0, waveAmp: 0, waveLength: 8, wavePhase: 0, seed: 1 };
const red = () => new Uint8ClampedArray([200, 40, 40, 255]);

describe("efectos de Motion", () => {
  it("el tinte cambia el color y respeta lo transparente", () => {
    const d = red();
    applyMotionFx(d, 1, 1, { ...base, tint: 1, tintHue: 240 });
    expect(d[2]).toBeGreaterThan(d[0]);
    const clear = new Uint8ClampedArray([9, 9, 9, 0]);
    applyMotionFx(clear, 1, 1, { ...base, tint: 1, noise: 1 });
    expect([...clear]).toEqual([9, 9, 9, 0]);
  });
  it("el ruido es estable en un fotograma y cambia en el siguiente", () => {
    const run = (seed: number) => { const d = new Uint8ClampedArray(64).fill(128); applyMotionFx(d, 4, 4, { ...base, noise: 1, seed }); return [...d]; };
    expect(run(1)).toEqual(run(1));
    expect(run(1)).not.toEqual(run(2));
  });
  it("el degradado va de un tono al otro", () => {
    const d = new Uint8ClampedArray([9, 9, 9, 255, 9, 9, 9, 255]);
    applyMotionFx(d, 2, 1, { ...base, grad: 1, gradHue: 0, gradHue2: 240 });
    expect([d[0], d[2], d[4], d[6]]).toEqual([255, 0, 0, 255]);
  });
  it("las ondas desplazan filas", () => {
    const d = new Uint8ClampedArray(4 * 8 * 4);
    for (let y = 0; y < 8; y++) d.set([255, 0, 0, 255], (y * 4 + 1) * 4);
    applyMotionFx(d, 4, 8, { ...base, waveAmp: 1 });
    expect(d[(2 * 4 + 2) * 4 + 3]).toBe(255);
    expect(d[(2 * 4 + 1) * 4 + 3]).toBe(0);
  });
});
