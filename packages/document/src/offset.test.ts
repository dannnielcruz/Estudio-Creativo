import { describe, expect, it } from "vitest";
import { offsetSubpaths } from "./pathops";

const square = (w: number) => ({ closed: true, nodes: [[0, 0], [w, 0], [w, w], [0, w]].map(([x, y]) => ({ x: x!, y: y!, inX: 0, inY: 0, outX: 0, outY: 0 })) });

describe("desplazar trazado", () => {
  it("funciona con las distancias que dejaban vértices casi iguales (8, 16, 40, -8)", () => {
    for (const d of [1, 8, 16, 40, -8, -20]) for (const w of [50, 100, 640]) expect(offsetSubpaths([square(w)], d), `${d} px sobre ${w}`).toHaveLength(1);
  });
});
