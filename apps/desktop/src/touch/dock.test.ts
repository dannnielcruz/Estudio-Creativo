import { describe, expect, it } from "vitest";
import { clampDock, DOCK_MIN } from "./dock";

describe("alto de los paneles de abajo", () => {
  it("se pliega si queda demasiado bajo y no se come más de la mitad de la pantalla", () => {
    expect(clampDock(90, 1452)).toBe(DOCK_MIN);
    expect(clampDock(400, 1452)).toBe(400);
    expect(clampDock(1200, 1452)).toBe(Math.round(1452 * 0.55));
  });
});
