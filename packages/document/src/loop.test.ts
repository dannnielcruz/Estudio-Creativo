import { describe, expect, it } from "vitest";
import { expandLoops, newLayerAnim, sanitizeMotion, valueAt, type Composition, type LayerAnim } from "./motion";
import { LINEAR, newKeyframe } from "./keyframes";

const anim = (loop?: LayerAnim["loop"]): LayerAnim => ({ ...newLayerAnim(), loop, tracks: { x: [newKeyframe(1, 0, LINEAR), newKeyframe(2, 100, LINEAR)] } });

describe("repetir animación", () => {
  it("sin bucle se queda en el último valor", () => {
    expect(valueAt(anim(), "x", 3.5)).toBe(100);
  });
  it("en bucle vuelve a empezar, y antes del primer fotograma no cambia", () => {
    const a = anim("cycle");
    expect(valueAt(a, "x", 0)).toBe(0);
    expect(valueAt(a, "x", 2.25)).toBeCloseTo(25);
    expect(valueAt(a, "x", 5.5)).toBeCloseTo(50);
  });
  it("ida y vuelta va y viene", () => {
    const a = anim("pingpong");
    expect(valueAt(a, "x", 2.25)).toBeCloseTo(75);
    expect(valueAt(a, "x", 3.25)).toBeCloseTo(25);
  });
  it("expandido a fotogramas da los mismos valores", () => {
    for (const loop of ["cycle", "pingpong"] as const) {
      const comp: Composition = { id: "c", name: "c", fps: 30, duration: 6, anims: { L: anim(loop) } };
      const flat = expandLoops(comp).anims.L;
      expect(flat.loop).toBeUndefined();
      for (const t of [0.5, 1.5, 2.25, 3.75, 4.5, 5.9]) expect(Number(valueAt(flat, "x", t))).toBeCloseTo(Number(valueAt(anim(loop), "x", t)), 0);
    }
  });
  it("se conserva al leer el proyecto y descarta valores raros", () => {
    const read = (loop: unknown) => sanitizeMotion({ activeId: "c", comps: [{ id: "c", anims: { L: { loop } } }] })!.comps[0].anims.L.loop;
    expect(read("pingpong")).toBe("pingpong");
    expect(read("x")).toBeUndefined();
  });
});
