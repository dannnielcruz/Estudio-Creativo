import { describe, expect, it } from "vitest";
import { drawerTarget } from "./drawerDrag";

describe("cajón arrastrado", () => {
  it("decide con el impulso y no solo con la posición", () => {
    expect(drawerTarget(40, 0, 300)).toBe(true);
    expect(drawerTarget(200, 0, 300)).toBe(false);
    expect(drawerTarget(40, 2000, 300)).toBe(false);
    expect(drawerTarget(220, -2000, 300)).toBe(true);
  });
});
