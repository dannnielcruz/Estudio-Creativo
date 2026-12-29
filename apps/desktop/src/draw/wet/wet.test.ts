import { beforeEach, describe, expect, it } from "vitest";
import { OilStroke } from "./oil";
import { WaterStroke } from "./watercolor";
import { forgetWet } from "./wetMemory";
import type { ReadPixels, WetStroke } from "./surface";

const W = 160, H = 120;
/** Capa de prueba: `color(x, y)` da [r, g, b, a] de cada píxel. */
const layer = (color: (x: number, y: number) => number[]): ReadPixels => (x, y, w, h) => {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out.set(color(x + i, y + j), (j * w + i) * 4);
  return out;
};
const empty = layer(() => [0, 0, 0, 0]);
const read = (s: WetStroke) => {
  const out = new Uint8ClampedArray(W * H * 4);
  s.read(0, 0, W, H, out);
  return (x: number, y: number) => [...out.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)];
};
const drag = (s: WetStroke, x0: number, x1: number, y: number, size: number) => {
  for (let x = x0; x < x1; x += 4) s.segment(0, { x, y }, { x: Math.min(x1, x + 4), y }, size, 0.8);
};

describe("óleo", () => {
  const oil = (source: ReadPixels, color: [number, number, number]) => new OilStroke(W, H, source, { color, opacity: 1, mix: 0.45 });

  it("arrastra el color que pisa y lo va soltando", () => {
    // Franja roja a la izquierda; el resto, transparente. Se pinta en azul de izquierda a derecha.
    const s = oil(layer((x) => (x < 60 ? [220, 0, 0, 255] : [0, 0, 0, 0])), [0, 0, 220]);
    drag(s, 10, 150, 60, 30);
    const at = read(s);
    const near = at(68, 60), far = at(140, 60);
    expect(near[3]).toBeGreaterThan(100);
    expect(near[0]).toBeGreaterThan(70); // rojo arrastrado fuera de la franja
    expect(far[0]).toBeLessThan(near[0]); // cada vez queda menos
  });

  it("un toque sin arrastre deja una pincelada", () => {
    const s = oil(empty, [0, 0, 0]);
    expect(s.segment(0, { x: 80, y: 60 }, { x: 80, y: 60 }, 30, 0.8)).toBeNull();
    expect(s.finish()).toHaveLength(1);
    expect(read(s)(80, 60)[3]).toBeGreaterThan(100);
  });

  it("al reiniciar vuelve a la capa original", () => {
    const s = oil(empty, [0, 0, 0]);
    drag(s, 20, 100, 60, 20);
    s.reset();
    expect(read(s)(60, 60)[3]).toBe(0);
  });
});

describe("acuarela", () => {
  beforeEach(() => forgetWet());
  const water = (source: ReadPixels, color: [number, number, number], name = "a", now = () => 1000) =>
    new WaterStroke(W, H, source, { color, opacity: 0.9, mix: 0.6, layer: name, now });

  it("se extiende más allá de la huella del pincel", () => {
    const s = water(empty, [0, 0, 200]);
    drag(s, 40, 120, 60, 24);
    s.finish();
    const at = read(s);
    let reach = 0;
    for (let y = 73; y < 100; y++) for (let x = 50; x < 110; x++) if (at(x, y)[3] > 8) reach = Math.max(reach, y - 72);
    expect(reach).toBeGreaterThan(1);
    expect(at(80, 110)[3]).toBe(0);
  });

  it("acumula pigmento en el borde", () => {
    const s = water(empty, [0, 0, 200]);
    drag(s, 40, 120, 60, 40);
    s.finish();
    const at = read(s);
    const mean = (from: number, to: number) => {
      let sum = 0, n = 0;
      for (let x = 60; x < 100; x++) for (let y = from; y < to; y++) { sum += at(x, y)[3]; n++; }
      return sum / n;
    };
    expect(mean(41, 45)).toBeGreaterThan(mean(57, 63));
  });

  it("levanta y mezcla la pintura solo mientras sigue húmeda", () => {
    const yellow = layer((x, y) => (Math.abs(y - 60) < 14 && x > 20 && x < 140 ? [240, 200, 0, 255] : [0, 0, 0, 0]));
    const first = water(empty, [240, 200, 0], "b", () => 1000);
    drag(first, 20, 140, 60, 28);
    first.finish();
    const cross = (now: number) => {
      const s = water(yellow, [0, 0, 200], "b", () => now);
      drag(s, 60, 100, 60, 28);
      s.finish();
      return read(s)(80, 60);
    };
    const wet = cross(2000), dry = cross(10_000_000);
    expect(wet).not.toEqual(dry);
    // En húmedo se funden: el amarillo levantado aclara el azul con verde.
    expect(wet[1]).toBeGreaterThan(dry[1]);
  });
});
