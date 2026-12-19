import { describe, expect, it } from "vitest";
import { gapBetween, guidesFor, snapBoxEdges, snapBoxMove } from "./snap";

const A = { x: 100, y: 100, w: 100, h: 100 };

describe("guías inteligentes de UI", () => {
  it("al mover, el borde izquierdo se pega al borde de otro objeto dentro del umbral", () => {
    const r = snapBoxMove({ x: 104, y: 300, w: 50, h: 50 }, [A], 6);
    expect(r.dx).toBe(-4);
    expect(r.dy).toBe(0);
    expect(r.guides.some((g) => g.axis === "x" && g.pos === 100)).toBe(true);
  });
  it("se pega al centro y fuera del umbral no hace nada", () => {
    const c = snapBoxMove({ x: 151, y: 400, w: 20, h: 20 }, [A], 6); // centro x = 161 vs 150: lejos; borde der 171 vs 200: lejos; borde izq 151 vs 150
    expect(c.dx).toBe(-1);
    const none = snapBoxMove({ x: 500, y: 500, w: 20, h: 20 }, [A], 6);
    expect(none).toEqual({ dx: 0, dy: 0, guides: [] });
  });
  it("elige la coincidencia más cercana entre varias", () => {
    const r = snapBoxMove({ x: 98, y: 0, w: 10, h: 10 }, [A, { x: 95, y: 500, w: 10, h: 10 }], 6);
    expect(r.dx).toBe(2); // 100 está a 2 y 95 a 3: gana la de 2
  });
  it("al cambiar de tamaño solo mueve el borde arrastrado", () => {
    const s = snapBoxEdges({ x: 300, y: 300, w: 97, h: 50 }, { r: true }, [A], 6);
    expect(s.r).toBe(0); // 397 no está cerca de nada
    const t = snapBoxEdges({ x: 20, y: 300, w: 78, h: 50 }, { r: true }, [A], 6); // borde derecho = 98 → 100
    expect(t.r).toBe(2);
    expect(t.l).toBe(0);
  });
  it("guidesFor une los tramos de varias coincidencias en una sola línea", () => {
    const g = guidesFor({ x: 100, y: 300, w: 10, h: 10 }, [A, { x: 100, y: 500, w: 10, h: 10 }]).filter((x) => x.axis === "x" && x.pos === 100);
    expect(g).toHaveLength(1);
    expect(g[0].a).toBe(100);
    expect(g[0].b).toBe(510);
  });
  it("gapBetween mide la separación entre cajas", () => {
    expect(gapBetween(A, { x: 230, y: 120, w: 10, h: 10 })).toEqual({ x: 30, y: 0 });
    expect(gapBetween(A, { x: 120, y: 120, w: 10, h: 10 })).toEqual({ x: 0, y: 0 });
  });
});

import { measureLines } from "./snap";
describe("medidas con Alt", () => {
  const A = { x: 100, y: 100, w: 100, h: 50 };
  it("cajas separadas en horizontal: una línea entre los bordes cercanos", () => {
    const l = measureLines(A, { x: 250, y: 110, w: 40, h: 20 });
    expect(l.find((q) => q.axis === "x")).toMatchObject({ x1: 200, x2: 250, value: 50 });
    // en vertical se solapan: miden bordes superior e inferior
    expect(l.filter((q) => q.axis === "y").map((q) => q.value).sort()).toEqual([10, 20]);
  });
  it("caja dentro de otra: distancias a los cuatro bordes", () => {
    const l = measureLines({ x: 0, y: 0, w: 200, h: 100 }, { x: 20, y: 10, w: 100, h: 50 });
    expect(l.map((q) => q.value).sort((a, b) => a - b)).toEqual([10, 40, 80, 20].sort((a, b) => a - b));
  });
  it("cajas separadas en ambos ejes: dos líneas", () => {
    const l = measureLines(A, { x: 300, y: 300, w: 10, h: 10 });
    expect(l).toHaveLength(2);
    expect(l.map((q) => q.value).sort((a, b) => a - b)).toEqual([100, 150].sort((a, b) => a - b));
  });
});
