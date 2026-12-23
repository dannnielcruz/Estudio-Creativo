import { describe, expect, it } from "vitest";
import { loudness, normalizeLoudness, TARGET_LUFS } from "./loudness";

const rate = 48000;
const sine = (amp: number, secs = 3) => Float32Array.from({ length: rate * secs }, (_, i) => amp * Math.sin((2 * Math.PI * 997 * i) / rate));

describe("volumen", () => {
  it("un seno de 997 Hz a fondo en un canal mide -3 LUFS", () => expect(loudness([sine(1)], rate)!).toBeCloseTo(-3.01, 1));
  it("las pausas no bajan la medida", () => {
    const x = new Float32Array(rate * 9); x.set(sine(0.1));
    expect(loudness([x], rate)!).toBeCloseTo(loudness([sine(0.1)], rate)!, 0);
  });
  it("sube una voz baja al nivel de las redes", () => {
    const x = sine(0.02);
    normalizeLoudness([x], rate);
    expect(loudness([x], rate)!).toBeCloseTo(TARGET_LUFS, 1);
  });
  it("un pico suelto no pasa de -1 dBFS ni impide subir el resto", () => {
    const x = sine(0.05); x[rate] = 0.9;
    normalizeLoudness([x], rate);
    expect(x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThanOrEqual(10 ** (-1 / 20) + 1e-6);
    expect(loudness([x], rate)!).toBeGreaterThan(TARGET_LUFS - 0.5);
  });
  it("el silencio se queda igual", () => {
    const x = new Float32Array(rate);
    normalizeLoudness([x], rate);
    expect(x.every((v) => v === 0)).toBe(true);
  });
});
