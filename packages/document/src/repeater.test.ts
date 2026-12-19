import { describe, expect, it } from "vitest";
import { createDocument, addLayer, newPathLayer, anchor, exportSvg, repeatCopy, repeatCount, defaultRepeater } from "./index";

const sq = () => newPathLayer({ subpaths: [{ closed: true, nodes: [anchor(0, 0), anchor(10, 0), anchor(10, 10), anchor(0, 10)] }], fill: "#f00", x: 50, y: 50 });

describe("repetidor", () => {
  it("la copia 0 es la original y las demás acumulan desplazamiento y opacidad", () => {
    const l = { ...sq(), repeater: { ...defaultRepeater(), copies: 4, dx: 20, dy: 5, opacity: 0.5 } };
    expect(repeatCopy(l, 0)).toEqual({ matrix: [1, 0, 0, 1, 0, 0], opacity: 1 });
    const c = repeatCopy(l, 3);
    expect(c.matrix[4]).toBeCloseTo(60); expect(c.matrix[5]).toBeCloseTo(15);
    expect(c.opacity).toBeCloseTo(0.125);
  });
  it("el giro y la escala se hacen sobre el centro de la capa", () => {
    const l = { ...sq(), repeater: { ...defaultRepeater(), dx: 0, rotate: 180, scale: 2 } };
    const m = repeatCopy(l, 1).matrix;
    // el centro (55,55) no se mueve
    const cx = m[0] * 55 + m[2] * 55 + m[4], cy = m[1] * 55 + m[3] * 55 + m[5];
    expect(cx).toBeCloseTo(55); expect(cy).toBeCloseTo(55);
    expect(Math.abs(m[0])).toBeCloseTo(2);
  });
  it("cuenta copias acotadas y el SVG exporta una por copia", () => {
    expect(repeatCount({})).toBe(1);
    expect(repeatCount({ repeater: { ...defaultRepeater(), copies: 500 } })).toBe(100);
    const doc = addLayer(createDocument({ width: 200, height: 200 }), { ...sq(), repeater: { ...defaultRepeater(), copies: 3 } });
    expect((exportSvg(doc).match(/<path /g) ?? []).length).toBe(3);
  });
});
