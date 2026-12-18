import { describe, expect, it } from "vitest";
import { booleanRegions, ellipsePath, flattenSubpath, fitRing, rectPath, regionArea, regionToSubpaths, transformSubpaths } from "./index";

const area = (sp: Parameters<typeof flattenSubpath>[0]) => {
  const p = flattenSubpath(sp, 0.05); let s = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i].x * q.y - q.x * p[i].y; }
  return Math.abs(s / 2);
};
const hasCurves = (nodes: { inX: number; inY: number; outX: number; outY: number }[]) => nodes.some((n) => n.inX || n.inY || n.outX || n.outY);

describe("ajuste de curvas de los booleanos", () => {
  it("un círculo aplanado vuelve a ser unas pocas cúbicas con el mismo área", () => {
    const circle = ellipsePath(200, 200)[0];
    const ring = flattenSubpath(circle, 0.2);
    expect(ring.length).toBeGreaterThan(60);
    const fit = fitRing(ring);
    expect(fit.nodes.length).toBeLessThanOrEqual(12);
    expect(hasCurves(fit.nodes)).toBe(true);
    expect(area(fit) / (Math.PI * 100 * 100)).toBeGreaterThan(0.995);
    expect(area(fit) / (Math.PI * 100 * 100)).toBeLessThan(1.005);
  });
  it("un rectángulo sigue siendo 4 nodos rectos", () => {
    const fit = fitRing(flattenSubpath(rectPath(100, 50)[0], 0.2));
    expect(fit.nodes).toHaveLength(4);
    expect(hasCurves(fit.nodes)).toBe(false);
  });
  it("unión de dos elipses: curvas reales, pocos nodos y área conservada", () => {
    const a = ellipsePath(160, 120), b = transformSubpaths(ellipsePath(160, 120), [1, 0, 0, 1, 90, 40]);
    const region = booleanRegions("union", [{ subpaths: a, x: 0, y: 0 }, { subpaths: b, x: 0, y: 0 }]);
    const sps = regionToSubpaths(region);
    expect(sps).toHaveLength(1);
    expect(sps[0].nodes.length).toBeLessThanOrEqual(16);
    expect(hasCurves(sps[0].nodes)).toBe(true);
    const fitted = area(sps[0]);
    expect(Math.abs(fitted - regionArea(region)) / regionArea(region)).toBeLessThan(0.01);
    // Sin ajuste (polilíneas) hay muchos más nodos.
    expect(regionToSubpaths(region, false)[0].nodes.length).toBeGreaterThan(sps[0].nodes.length * 2);
  });
  it("rectángulo con esquina redondeada y círculo restado: mezcla de rectas y curvas", () => {
    const rr = rectPath(200, 120, 30);
    const hole = transformSubpaths(ellipsePath(60, 60), [1, 0, 0, 1, 70, 30]);
    const region = booleanRegions("subtract", [{ subpaths: rr, x: 0, y: 0 }, { subpaths: hole, x: 0, y: 0 }]);
    const sps = regionToSubpaths(region);
    expect(sps).toHaveLength(2);
    const fitted = sps.map(area);
    expect(Math.abs(Math.max(...fitted) - Math.min(...fitted) - regionArea(region)) / regionArea(region)).toBeLessThan(0.01);
    expect(sps.reduce((n, s) => n + s.nodes.length, 0)).toBeLessThanOrEqual(30);
  });
});

describe("fitOpen (lápiz libre)", () => {
  it("una línea con ruido se reduce a pocos nodos y sigue la curva", async () => {
    const { fitOpen } = await import("./curvefit");
    const pts = Array.from({ length: 80 }, (_, i) => { const t = (i / 79) * Math.PI; return { x: 100 * Math.cos(t) + Math.sin(i * 7) * 0.3, y: 100 * Math.sin(t) + Math.cos(i * 5) * 0.3 }; });
    const sp = fitOpen(pts, 1.5);
    expect(sp.closed).toBe(false);
    expect(sp.nodes.length).toBeGreaterThanOrEqual(2); expect(sp.nodes.length).toBeLessThan(10);
    expect(Math.hypot(sp.nodes[0].x - pts[0].x, sp.nodes[0].y - pts[0].y)).toBeLessThan(1e-6);
    const last = sp.nodes[sp.nodes.length - 1]; expect(Math.hypot(last.x - pts[79].x, last.y - pts[79].y)).toBeLessThan(1e-6);
  });
  it("con menos de 3 puntos no inventa curvas", async () => {
    const { fitOpen } = await import("./curvefit");
    expect(fitOpen([{ x: 0, y: 0 }, { x: 5, y: 5 }]).nodes).toHaveLength(2);
    expect(fitOpen([{ x: 0, y: 0 }]).nodes).toHaveLength(1);
  });
});
