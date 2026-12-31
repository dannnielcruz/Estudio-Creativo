import { describe, expect, it } from "vitest";
import { activeWarp, sanitizeTextWarp, warpedBox } from "./textwarp";

describe("texto deformado", () => {
  const box = { x: 10, y: 20, width: 200, height: 40 };
  it("sin curvatura o sobre un trazado no deforma", () => {
    expect(activeWarp({ warp: { preset: "arc", bend: 0, vertical: false } })).toBeNull();
    expect(activeWarp({ warp: { preset: "arc", bend: 0.5, vertical: false }, pathId: "p" })).toBeNull();
  });
  it("el arco hace la caja más alta", () => {
    const r = warpedBox({ preset: "arc", bend: 0.5, vertical: false }, box);
    expect(r.height).toBeGreaterThan(box.height * 1.5);
  });
  it("descarta formas desconocidas y limita la curvatura", () => {
    expect(sanitizeTextWarp({ preset: "nube", bend: 1 })).toBeUndefined();
    expect(sanitizeTextWarp({ preset: "flag", bend: 7 })).toEqual({ preset: "flag", bend: 1, vertical: false });
  });
});

describe("malla libre del texto", () => {
  const mesh = (dy: number) => ({ preset: "arc" as const, bend: 0, vertical: false, mesh: { cols: 1, rows: 1, points: [{ x: 0, y: 0 }, { x: 1, y: dy }, { x: 0, y: 1 }, { x: 1, y: 1 + dy }] } });
  it("una rejilla regular no deforma y una movida sí", () => {
    expect(activeWarp({ warp: mesh(0) })).toBeNull();
    expect(activeWarp({ warp: mesh(1) })).not.toBeNull();
    expect(warpedBox(mesh(1), { x: 0, y: 0, width: 100, height: 20 }).height).toBeGreaterThan(35);
  });
  it("conserva la malla válida y descarta la incompleta", () => {
    expect(sanitizeTextWarp(mesh(0.5))?.mesh?.points).toHaveLength(4);
    expect(sanitizeTextWarp({ preset: "arc", bend: 0, mesh: { cols: 2, rows: 2, points: [] } })?.mesh).toBeUndefined();
  });
});

describe("prolongación de la rejilla fuera de la caja", () => {
  it("en las esquinas de una rejilla regular sigue siendo la identidad", async () => {
    const { gridPoint, regularGrid } = await import("./meshgrid");
    const p = gridPoint(regularGrid(3, 3), 3, 3, -0.1, 1.1);
    expect(p.x).toBeCloseTo(-0.1);
    expect(p.y).toBeCloseTo(1.1);
  });
});
