import { describe, expect, it } from "vitest";
import { livewire } from "./livewire";

/** Imagen blanca con un cuadrado negro de (20,20) a (80,80). */
const square = () => {
  const d = new Uint8ClampedArray(100 * 100 * 4).fill(255);
  for (let y = 20; y < 80; y++) for (let x = 20; x < 80; x++) d.set([0, 0, 0, 255], (y * 100 + x) * 4);
  return d;
};

describe("lazo magnético", () => {
  it("sigue el borde del cuadrado aunque se marque a unos píxeles", () => {
    const path = livewire(square(), 100, 100, { x: 20, y: 22 }, { x: 20, y: 75 });
    expect(path.length).toBeGreaterThan(40);
    expect(path.every((p) => Math.abs(p.x - 20) <= 1.5)).toBe(true);
  });
  it("dobla la esquina en vez de cortar en diagonal", () => {
    const path = livewire(square(), 100, 100, { x: 20, y: 60 }, { x: 60, y: 20 });
    expect(path.some((p) => p.x < 24 && p.y < 24)).toBe(true);
  });
  it("en una zona lisa va casi recto y termina en el destino", () => {
    const path = livewire(new Uint8ClampedArray(100 * 100 * 4).fill(255), 100, 100, { x: 10, y: 10 }, { x: 50, y: 10 });
    expect(path.at(-1)).toEqual({ x: 50.5, y: 10.5 });
    expect(path.every((p) => Math.abs(p.y - 10.5) < 1)).toBe(true);
  });
});
