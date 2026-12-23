import { describe, expect, it } from "vitest";
import { makeAdjustments, makeUserPreset, presetsFromJson, presetsToJson } from "./develop";

describe("preajustes como archivo", () => {
  it("ida y vuelta conservan nombre y ajustes", () => {
    const [p] = presetsFromJson(presetsToJson([makeUserPreset("Cálido", makeAdjustments({ temperature: 20 }))]));
    expect(p.name).toBe("Cálido");
    expect(p.adjustments.temperature).toBe(20);
  });
  it("limita valores y rechaza otros archivos", () => {
    const [p] = presetsFromJson('{"type":"estudio-presets","presets":[{"name":"x","adjustments":{"contrast":900}},{"nope":1}]}');
    expect(p.adjustments.contrast).toBe(100);
    expect(() => presetsFromJson('{"presets":[]}')).toThrow();
  });
});
