import { describe, expect, it } from "vitest";
import { hasFx, withOverlays, activeOverlays } from "./layerfx";

const o = (id: string, enabled = true) => ({ id, enabled, opacity: 0.5, paint: "#ff0000" });

describe("superposiciones", () => {
  it("solo cuentan las activas y visibles, en orden de abajo arriba", () => {
    const fx = withOverlays(undefined, [o("a"), o("b", false), { ...o("c"), opacity: 0 }, o("d")]);
    expect(activeOverlays({ fx }).map((x) => x.id)).toEqual(["a", "d"]);
    expect(hasFx({ fx })).toBe(true);
    expect(hasFx({ fx: withOverlays(undefined, [o("a", false)]) })).toBe(false);
  });
  it("vaciar la lista quita los estilos si no queda nada", () => {
    expect(withOverlays(withOverlays(undefined, [o("a")]), [])).toBeUndefined();
  });
});
