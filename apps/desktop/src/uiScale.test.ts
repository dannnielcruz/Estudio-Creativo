import { describe, expect, it } from "vitest";
import { MIN_DESKTOP, MIN_TOUCH, effectiveScale, isUiScale } from "./uiScale";

describe("tamaño de la interfaz", () => {
  it("aplica el elegido cuando cabe", () => {
    expect(effectiveScale(1.3, 1440, 900, MIN_DESKTOP)).toBe(1.3);
    expect(effectiveScale(1.3, 1048, 1678, MIN_TOUCH)).toBe(1.3);
  });
  it("lo recorta en una ventana chica, sin bajar de 100 %", () => {
    expect(effectiveScale(1.3, 1100, 700, MIN_DESKTOP)).toBe(1.1);
    expect(effectiveScale(1.3, 900, 600, MIN_DESKTOP)).toBe(1);
  });
  it("achicar siempre se puede", () => expect(effectiveScale(0.9, 900, 600, MIN_DESKTOP)).toBe(0.9));
  it("solo admite los pasos ofrecidos", () => { expect(isUiScale(1.15)).toBe(true); expect(isUiScale(2)).toBe(false); });
});
