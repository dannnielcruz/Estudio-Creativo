import { describe, expect, it } from "vitest";
import { createMeter } from "./glassMeter";

const run = (ms: number, n: number, idle = 1000 / 60) => {
  const m = createMeter();
  for (let i = 0; i < n; i++) m.frame(ms);
  return m.slow(idle);
};

describe("medidor de fluidez del cristal", () => {
  it("no decide con poco movimiento", () => expect(run(40, 10)).toBeNull());
  it("a 60 cuadros por segundo es fluido", () => expect(run(16.7, 150)).toBe(false));
  it("a 30 cuadros en una pantalla de 60 Hz es lento", () => expect(run(33, 70)).toBe(true));
  it("a 30 cuadros en una pantalla limitada a 30 Hz no cuenta como lento", () => expect(run(33.4, 70, 33.3)).toBe(false));
  it("ignora pausas y un tirón suelto", () => {
    const m = createMeter();
    for (let i = 0; i < 150; i++) m.frame(16.7);
    m.frame(3000); m.frame(200);
    expect(m.slow(16.7)).toBe(false);
  });
});
