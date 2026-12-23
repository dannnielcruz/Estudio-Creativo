import { describe, expect, it } from "vitest";
import { isSilent, quietCut, RATE } from "./audio";

describe("tramos de audio", () => {
  it("corta en la pausa y detecta silencio", () => {
    const a = new Float32Array(RATE * 20).map((_, i) => (i > RATE * 15 && i < RATE * 16 ? 0 : Math.sin(i / 3) * 0.3));
    const cut = quietCut(a) / RATE;
    expect(cut).toBeGreaterThan(15);
    expect(cut).toBeLessThan(16);
    expect(isSilent(new Float32Array(RATE))).toBe(true);
    expect(isSilent(a)).toBe(false);
  });
});
