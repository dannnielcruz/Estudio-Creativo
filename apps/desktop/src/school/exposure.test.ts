import { describe, expect, it } from "vitest";
import { shot } from "./exposure";

describe("simulador de exposición", () => {
  it("la base queda bien expuesta", () => {
    expect(shot(5.6, 1 / 125, 400).ev).toBe(0);
  });
  it("cada paso compensado mantiene la exposición", () => {
    expect(Math.abs(shot(4, 1 / 250, 400).ev)).toBeLessThan(0.15);
    expect(Math.abs(shot(5.6, 1 / 250, 800).ev)).toBeLessThan(0.15);
  });
  it("abrir desenfoca el fondo, exponer lento deja estela y subir ISO añade ruido", () => {
    expect(shot(1.8, 1 / 125, 400).bgBlur).toBeGreaterThan(shot(11, 1 / 125, 400).bgBlur);
    expect(shot(5.6, 1 / 15, 400).trail).toBeGreaterThan(shot(5.6, 1 / 1000, 400).trail);
    expect(shot(5.6, 1 / 125, 6400).noise).toBeGreaterThan(shot(5.6, 1 / 125, 100).noise);
  });
});
