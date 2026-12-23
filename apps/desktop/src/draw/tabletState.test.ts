import { afterEach, describe, expect, it } from "vitest";
import { isPenEraser, penPressure, tiltAmount } from "../touch/penInput";
import { tablet } from "./tabletState";

const mouse = { pointerType: "mouse", pressure: 0.5, buttons: 1, button: 0, tiltX: 0, tiltY: 0 } as PointerEvent;

describe("tableta gráfica en Mac", () => {
  afterEach(() => Object.assign(tablet, { active: false, p: 0, tx: 0, ty: 0, eraser: false }));
  it("un ratón normal pinta con presión completa", () => expect(penPressure(mouse)).toBe(1));
  it("usa la presión, la inclinación y la goma que llegan de la parte nativa", () => {
    Object.assign(tablet, { active: true, p: 0.25, tx: 45, ty: 0, eraser: true });
    expect(penPressure(mouse)).toBe(0.25);
    expect(tiltAmount(mouse)).toBe(0.5);
    expect(isPenEraser(mouse)).toBe(true);
  });
});
