import { describe, expect, it } from "vitest";
import { applyWheels, buildChannelLuts, cleanWheels, defaultAdjustments, developPixel, isNeutral, normalizeAdjustments, prepareDevelop, setWheel, wheelTint } from "./develop";
import { mergeGroups } from "./catalog";

const grey = (adj = defaultAdjustments(), v = 0.5) => developPixel([v, v, v], prepareDevelop(adj));

describe("ruedas de color", () => {
  it("en el centro no cambian nada y no se guardan", () => {
    const a = setWheel(defaultAdjustments(), "lift", { x: 0, y: 0, l: 0 });
    expect(a.wheels).toBeUndefined();
    expect(isNeutral(a)).toBe(true);
    for (const c of [0, 1, 2] as const) expect(applyWheels(0.3, c, {})).toBeCloseTo(0.3);
  });

  it("limita el punto al círculo y la luz a ±100, y descarta basura", () => {
    expect(cleanWheels({ gain: { x: 3, y: 4, l: 900 } })).toEqual({ gain: { x: 0.6, y: 0.8, l: 100 } });
    expect(cleanWheels({ gain: { x: NaN, y: 0, l: 0 } })).toBeUndefined();
    expect(normalizeAdjustments({ wheels: "x" as never }).wheels).toBeUndefined();
  });

  it("el color de la rueda no cambia la suma de los canales", () => {
    const t = wheelTint({ x: -0.4, y: 0.7, l: 0 });
    expect(t[0] + t[1] + t[2]).toBeCloseTo(0);
  });

  it("cada rueda actúa en su zona: rojo en sombras, medios, luces y todo", () => {
    const red = (id: "lift" | "gamma" | "gain" | "offset", v: number) => {
      const [r, g] = grey(setWheel(defaultAdjustments(), id, { x: 0.6, y: 0, l: 0 }), v);
      return r - g;
    };
    expect(red("lift", 0.1)).toBeGreaterThan(red("lift", 0.9));
    expect(red("gain", 0.7)).toBeGreaterThan(red("gain", 0.1));
    expect(red("gamma", 0.5)).toBeGreaterThan(red("gamma", 0.98));
    expect(red("offset", 0.5)).toBeGreaterThan(0.1);
  });

  it("la luminosidad aclara u oscurece sin teñir", () => {
    const up = grey(setWheel(defaultAdjustments(), "gamma", { x: 0, y: 0, l: 60 }));
    expect(up[0]).toBeGreaterThan(0.6);
    expect(up[0]).toBeCloseTo(up[2]);
  });

  it("las tablas sin ruedas son las de siempre y la sincronización las copia con la graduación", () => {
    const a = defaultAdjustments();
    expect(buildChannelLuts(a.curves, 16, undefined, {})).toEqual(buildChannelLuts(a.curves, 16));
    const from = setWheel(a, "offset", { x: 0, y: 0, l: 20 });
    expect(mergeGroups(a, from, ["grade"]).wheels).toEqual(from.wheels);
    expect(mergeGroups(from, a, ["grade"]).wheels).toBeUndefined();
  });
});
