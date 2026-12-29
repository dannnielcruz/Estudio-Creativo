import { describe, expect, it } from "vitest";
import { rotatedRect, smartSnap, snapTolerance, type SnapRect } from "./snap";

const r = (x: number, y: number, width = 100, height = 100): SnapRect => ({ x, y, width, height });
const canvas = [r(0, 0, 1000, 800)];

describe("guías automáticas", () => {
  it("pega al borde y al centro del lienzo y dibuja la línea", () => {
    const s = smartSnap(r(4, 347), { canvas }, { tolerance: 6 });
    expect([s.dx, s.dy]).toEqual([-4, 3]);
    expect(s.lines.map((l) => [l.axis, l.pos])).toEqual([["x", 0], ["y", 400]]);
  });

  it("alinea con los bordes y centros de otros objetos", () => {
    const s = smartSnap(r(203, 500), { objects: [r(200, 100)] }, { tolerance: 6 });
    expect(s.dx).toBe(-3);
    expect(s.lines[0]).toMatchObject({ axis: "x", pos: 200, a: 100, b: 600 });
  });

  it("alinea viñetas pequeñas por el centro", () => {
    const s = smartSnap(r(103, 300, 20, 20), { objects: [r(100, 100, 20, 20), r(100, 200, 20, 20)] }, { tolerance: 6 });
    expect(s.dx).toBe(-3);
    // Misma separación vertical que las otras dos (80 px).
    expect(s.dy).toBe(0);
    expect(s.gaps.filter((g) => g.axis === "y").map((g) => g.to - g.from)).toEqual([80, 80]);
  });

  it("repite la separación entre dos vecinos", () => {
    const s = smartSnap(r(403, 10, 100, 100), { objects: [r(0, 0), r(200, 0)] }, { tolerance: 6 });
    expect(403 + s.dx).toBe(400);
    expect(s.gaps.filter((g) => g.axis === "x")).toHaveLength(2);
  });

  it("centra entre dos objetos", () => {
    const s = smartSnap(r(198, 0), { objects: [r(0, 0), r(400, 0)] }, { tolerance: 6 });
    expect(198 + s.dx).toBe(200);
    expect(s.gaps.filter((g) => g.axis === "x").map((g) => g.to - g.from)).toEqual([100, 100]);
  });

  it("el imán aguanta más allá de la distancia de atrape y luego suelta", () => {
    const first = smartSnap(r(5, 100), { canvas }, { tolerance: 6 });
    expect(first.lock.x).toBe(0);
    const held = smartSnap(r(9, 100), { canvas }, { tolerance: 6, lock: first.lock });
    expect(9 + held.dx).toBe(0);
    const free = smartSnap(r(11, 100), { canvas }, { tolerance: 6, lock: held.lock });
    expect(free.dx).toBe(0);
    expect(free.lock.x).toBeUndefined();
  });

  it("no toca el eje desactivado", () => {
    const s = smartSnap(r(4, 4), { canvas }, { tolerance: 6, axes: { y: false } });
    expect([s.dx, s.dy]).toEqual([-4, 0]);
  });

  it("respeta guías y cuadrícula sin lienzo", () => {
    expect(smartSnap(r(148, 0), { guidesX: [150] }, { tolerance: 6 }).dx).toBe(2);
    expect(smartSnap(r(52, 0), { grid: 50 }, { tolerance: 6 }).dx).toBe(-2);
  });

  it("el dedo y el lápiz tienen más alcance que el ratón", () => {
    expect(snapTolerance("touch", 1)).toBeGreaterThan(snapTolerance("pen", 1));
    expect(snapTolerance("pen", 1)).toBeGreaterThan(snapTolerance("mouse", 1));
    expect(snapTolerance("mouse", 0.5)).toBe(16);
  });

  it("caja de un objeto girado", () => {
    const b = rotatedRect(r(0, 0, 100, 50), 90);
    expect([Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]).toEqual([25, -25, 50, 100]);
  });
});
