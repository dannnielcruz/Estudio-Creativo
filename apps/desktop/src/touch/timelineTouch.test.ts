import { describe, expect, it } from "vitest";
import { pinchStep } from "./timelineTouch";

describe("pinchStep", () => {
  it("razón = separación nueva / anterior; ancla = punto medio", () => {
    const s = pinchStep([100, 0, 200, 0], [50, 0, 250, 0]);
    expect(s.ratio).toBe(2); expect(s.anchorX).toBe(150);
  });
  it("sin separación no cambia", () => {
    expect(pinchStep([5, 5, 5, 5], [0, 0, 10, 0]).ratio).toBe(1);
  });
});
