import { describe, expect, it } from "vitest";
import { gradientGeometry } from "./vector";
import { paintDef } from "./paintsvg";
import { paintCss } from "./ui/css";
import type { Gradient } from "./types";

const box = { x: 0, y: 0, width: 200, height: 100 };
const g = (extra: Partial<Gradient> = {}): Gradient => ({ type: "linear", angle: 0, stops: [{ offset: 0, color: "#000000" }, { offset: 1, color: "#ffffff" }], ...extra });

describe("tamaño del degradado", () => {
  it("sin tamaño (proyectos anteriores) la geometría no cambia", () => {
    expect(gradientGeometry(g(), box)).toEqual({ x1: 0, y1: 50, x2: 200, y2: 50 });
    expect(gradientGeometry(g({ scale: 1 }), box)).toEqual(gradientGeometry(g(), box));
  });
  it("escala el largo del lineal desde el centro y el radio del radial", () => {
    expect(gradientGeometry(g({ scale: 0.5 }), box)).toEqual({ x1: 50, y1: 50, x2: 150, y2: 50 });
    const r = gradientGeometry(g({ type: "radial" }), box) as { r: number };
    expect((gradientGeometry(g({ type: "radial", scale: 2 }), box) as { r: number }).r).toBeCloseTo(r.r * 2);
  });
  it("llega al SVG y al CSS", () => {
    expect(paintDef(g({ scale: 0.5 }), box, "a")).toContain('x1="50"');
    expect(paintCss(g({ scale: 0.5 }))).toBe("linear-gradient(90deg, #000000 25%, #ffffff 75%)");
    expect(paintCss(g({ type: "radial", scale: 0.5 }))).toBe("radial-gradient(circle, #000000 0%, #ffffff 50%)");
    expect(paintCss(g())).toBe("linear-gradient(90deg, #000000 0%, #ffffff 100%)");
  });
});
