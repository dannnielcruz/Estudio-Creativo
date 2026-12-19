import { describe, expect, it } from "vitest";
import { anchor, boundsOf, defaultBrush, brushStamps, brushSubpaths, type Subpath } from "./index";

const line: Subpath[] = [{ closed: false, nodes: [anchor(0, 0), anchor(100, 0)] }];

describe("pincel de arte", () => {
  it("coloca copias a lo largo del trazado según la separación", () => {
    const st = brushStamps(line, { ...defaultBrush(), size: 10, spacing: 100 });
    expect(st.length).toBe(11);
    expect(st[1].x).toBeCloseTo(10);
  });
  it("es determinista por semilla y cambia con otra", () => {
    const b = { ...defaultBrush(), scatter: 10, sizeJitter: 50 };
    expect(brushStamps(line, b)).toEqual(brushStamps(line, b));
    expect(brushStamps(line, { ...b, seed: 99 })).not.toEqual(brushStamps(line, b));
  });
  it("la dispersión desplaza fuera del eje y el afinado reduce el final", () => {
    const st = brushStamps(line, { ...defaultBrush(), scatter: 20, taper: "end" });
    expect(st.some((s) => Math.abs(s.y) > 1)).toBe(true);
    expect(st.at(-1)!.size).toBeLessThan(st[0].size);
  });
  it("genera subtrazados cerrados para cada forma", () => {
    for (const shape of ["circle", "square", "diamond", "star", "leaf", "arrow"] as const) {
      const subs = brushSubpaths({ subpaths: line, brush: { ...defaultBrush(), shape } });
      expect(subs.length).toBeGreaterThan(5);
      expect(subs.every((s) => s.closed)).toBe(true);
      expect(boundsOf(subs).width).toBeGreaterThan(85);
    }
  });
  it("respeta el límite de copias", () => {
    const long: Subpath[] = [{ closed: false, nodes: [anchor(0, 0), anchor(1e6, 0)] }];
    expect(brushStamps(long, { ...defaultBrush(), size: 1, spacing: 10 }, 500).length).toBe(500);
  });
});

describe("pincel de arte en SVG", () => {
  it("exporta las copias como relleno y no deja trazo", async () => {
    const { exportSvg, newPathLayer, addLayer, createDocument } = await import("./index");
    const l = { ...newPathLayer({ subpaths: line, fill: null, stroke: "#f00", strokeWidth: 4 }), brush: defaultBrush() };
    const svg = exportSvg(addLayer(createDocument({ width: 400, height: 300 } as never), l));
    expect(svg).toContain('fill="#f00"');
    expect(svg).not.toContain("stroke-width");
  });
});
