import { describe, expect, it } from "vitest";
import { denoise } from "./denoise";

const RATE = 16000;
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rms = (x: Float32Array, a: number, b: number) => Math.sqrt(x.subarray(a, b).reduce((s, v) => s + v * v, 0) / (b - a));

describe("reducción de ruido", () => {
  // 1 s de siseo solo y 1 s de tono con el mismo siseo
  const tone = Float32Array.from({ length: RATE * 2 }, (_, i) => (i >= RATE ? 0.3 * Math.sin((2 * Math.PI * 440 * i) / RATE) : 0));
  const noisy = tone.map((v) => v + (rnd() - 0.5) * 0.06);
  it("baja el ruido de fondo y conserva la señal", () => {
    const out = denoise(noisy, 0.8);
    expect(out).toHaveLength(noisy.length);
    expect(rms(out, 2000, RATE - 2000)).toBeLessThan(rms(noisy, 2000, RATE - 2000) / 4);
    const err = out.map((v, i) => v - tone[i]);
    expect(rms(err, RATE + 2000, RATE * 2 - 2000)).toBeLessThan(rms(noisy.map((v, i) => v - tone[i]), RATE + 2000, RATE * 2 - 2000));
    expect(rms(out, RATE + 2000, RATE * 2 - 2000)).toBeGreaterThan(0.18);
  });
  it("con cantidad 0 no toca nada", () => {
    expect(denoise(noisy, 0)).toEqual(noisy);
  });
});
