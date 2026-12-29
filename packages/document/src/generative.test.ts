import { describe, expect, it } from "vitest";
import { GENERATOR_KINDS, generatorFrame, generatorPlacement, newGeneratorLayer, sanitizeGenerator, setGenerator, unitShape, GENERATORS } from "./generative";

describe("formas generativas", () => {
  it.each(GENERATOR_KINDS)("%s: números finitos, dentro del cuadro y cambia con la fase", (kind) => {
    const [a, b, c] = GENERATORS[kind].value;
    const g = { kind, a, b, c, speed: 1 };
    const s = unitShape(g);
    const all = s.flatMap((p) => p.nodes);
    expect(all.length).toBeGreaterThan(3);
    expect(all.every((n) => Number.isFinite(n.x) && Number.isFinite(n.outY) && Math.abs(n.x) < 1.4 && Math.abs(n.y) < 1.4)).toBe(true);
    expect(JSON.stringify(unitShape(g, 0.13))).not.toBe(JSON.stringify(s));
  });
  it("aguanta que se mueva y escale, pero no que se editen los nodos", () => {
    const l = newGeneratorLayer("rosa", 500, 400, 200);
    const moved = { ...l, subpaths: l.subpaths.map((s) => ({ ...s, nodes: s.nodes.map((n) => ({ ...n, x: n.x * 2 + 10, y: n.y * 2 - 5, inX: n.inX * 2, inY: n.inY * 2, outX: n.outX * 2, outY: n.outY * 2 })) })) };
    expect(generatorPlacement(moved)![0]).toBeCloseTo(400, 0);
    expect(generatorFrame(moved, 1)).not.toEqual(moved.subpaths);
    expect(generatorFrame(moved, 0)).toBe(moved.subpaths);
    const edited = { ...l, subpaths: [{ ...l.subpaths[0], nodes: l.subpaths[0].nodes.map((n, i) => (i === 3 ? { ...n, x: n.x + 40 } : n)) }] };
    expect(generatorPlacement(edited)).toBeNull();
    expect(generatorFrame(edited, 1)).toBe(edited.subpaths);
  });
  it("cambiar parámetros conserva sitio y tamaño", () => {
    const l = newGeneratorLayer("anillos", 100, 100, 50);
    const n = setGenerator(l, { a: 3 });
    expect(n.subpaths).toHaveLength(3);
    const xs = n.subpaths.flatMap((s) => s.nodes.map((p) => p.x));
    expect(Math.max(...xs)).toBeLessThan(165);
    expect(setGenerator(l, { kind: "girasol" }).generator!.a).toBe(160);
  });
  it("valida lo leído", () => {
    expect(sanitizeGenerator({ kind: "nada" })).toBeUndefined();
    expect(sanitizeGenerator({ kind: "rosa", a: 999, speed: 99 })).toMatchObject({ a: 24, b: 0, speed: 5 });
  });
});
