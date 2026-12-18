import { describe, expect, it } from "vitest";
import { dragBox, fromCenter, snap45 } from "./dragMods";

describe("modificadores de arrastre", () => {
  it("Mayús al mover lleva al múltiplo de 45° más cercano", () => {
    expect(snap45(100, 10)).toEqual([100.498756, 0]);
    expect(snap45(3, 100)[0]).toBeCloseTo(0, 5);
    const [x, y] = snap45(50, 60); expect(Math.abs(x - y)).toBeLessThan(1e-3);
    expect(snap45(0, 0)).toEqual([0, 0]);
  });
  it("la caja puede ser cuadrada y/o desde el centro", () => {
    expect(dragBox({ x: 10, y: 10 }, { x: 30, y: 20 }, false, false)).toEqual({ x0: 10, y0: 10, x1: 30, y1: 20 });
    expect(dragBox({ x: 10, y: 10 }, { x: 30, y: 20 }, false, true)).toEqual({ x0: -10, y0: 0, x1: 30, y1: 20 });
    expect(dragBox({ x: 10, y: 10 }, { x: 30, y: 20 }, true, false)).toEqual({ x0: 10, y0: 10, x1: 30, y1: 30 });
    expect(dragBox({ x: 10, y: 10 }, { x: 0, y: 5 }, true, true)).toEqual({ x0: 20, y0: 20, x1: 0, y1: 0 });
  });
  it("Alt, Ctrl y ⌘ dibujan desde el centro", () => {
    const m = { shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };
    expect(fromCenter(m)).toBe(false);
    for (const k of ["altKey", "ctrlKey", "metaKey"] as const) expect(fromCenter({ ...m, [k]: true })).toBe(true);
  });
});
