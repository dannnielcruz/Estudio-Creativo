import { describe, expect, it } from "vitest";
import { mirrors, perspectiveDirs, pickDir, project, recognizeShape, resample, type Pt } from "./assist";

const wobble = (p: Pt, i: number) => ({ x: p.x + Math.sin(i * 1.7) * 2, y: p.y + Math.cos(i * 2.3) * 2 });
const path = (...v: [number, number][]) => resample(v.map(([x, y]) => ({ x, y })), 8).map(wobble);

describe("simetría", () => {
  it("refleja y reparte alrededor del centro", () => {
    const c = { x: 100, y: 100 }, p = { x: 120, y: 90 };
    expect(mirrors("off", c)).toHaveLength(1);
    expect(mirrors("vertical", c)[1](p)).toEqual({ x: 80, y: 90 });
    expect(mirrors("horizontal", c)[1](p)).toEqual({ x: 120, y: 110 });
    expect(mirrors("both", c)[3](p)).toEqual({ x: 80, y: 110 });
    const q = mirrors("radial", c, 4)[1](p);
    expect(q.x).toBeCloseTo(110); expect(q.y).toBeCloseTo(120);
  });
});

describe("corrección de formas", () => {
  it("endereza una línea y la ajusta a la horizontal si casi lo es", () => {
    const s = recognizeShape(path([10, 100], [150, 103], [300, 106]))!;
    expect(s.kind).toBe("line");
    expect(Math.abs(s.points[1].y - s.points[0].y)).toBeLessThan(1);
  });
  it("reconoce círculo, rectángulo y triángulo", () => {
    const circle = Array.from({ length: 60 }, (_, i) => wobble({ x: 200 + 80 * Math.cos((i / 60) * 6.2), y: 200 + 80 * Math.sin((i / 60) * 6.2) }, i));
    expect(recognizeShape(circle)!.kind).toBe("ellipse");
    expect(recognizeShape(path([100, 100], [300, 100], [300, 220], [100, 220], [100, 104]))!.kind).toBe("rectangle");
    expect(recognizeShape(path([200, 60], [320, 260], [80, 260], [198, 64]))!.kind).toBe("triangle");
  });
  it("no toca un garabato ni un punto", () => {
    expect(recognizeShape(path([10, 10], [200, 180], [20, 190], [220, 20], [120, 300]))).toBeNull();
    expect(recognizeShape(path([10, 10], [14, 12]))).toBeNull();
  });
});

describe("perspectiva", () => {
  it("elige la dirección del arranque y proyecta sobre ella", () => {
    const start = { x: 0, y: 0 }, dirs = perspectiveDirs("one", [{ x: 100, y: 100 }], start);
    const d = pickDir(dirs, start, { x: 9, y: 11 });
    const q = project(start, d, { x: 50, y: 40 });
    expect(q.x).toBeCloseTo(45); expect(q.y).toBeCloseTo(45);
    expect(perspectiveDirs("two", [{ x: -10, y: 0 }, { x: 10, y: 0 }], start)).toHaveLength(3);
    expect(perspectiveDirs("off", [], start)).toEqual([]);
  });
});
