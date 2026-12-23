import { describe, expect, it } from "vitest";
import { decayStep } from "./fling";
import { project } from "./gesture";

describe("inercia", () => {
  it("por pasos recorre lo mismo que la proyección, sin depender de los fps", () => {
    for (const dt of [8, 16, 33]) {
      let v = 1000, d = 0;
      for (let t = 0; t < 6000; t += dt) {
        const s = decayStep(v, dt);
        d += s.distance;
        v = s.velocity;
      }
      expect(d).toBeCloseTo(project(1000), -1);
    }
  });
});
