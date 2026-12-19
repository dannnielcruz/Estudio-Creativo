import { describe, expect, it } from "vitest";
import { PalmGuard, isPalmContact, isPenBarrel, isPenEraser, penPressure, tiltAmount, tiltSize } from "./penInput";

const pen = (o = {}) => ({ pointerType: "pen", button: 0, buttons: 1, pressure: 0.5, ...o });
const touch = (o = {}) => ({ pointerType: "touch", button: 0, buttons: 1, pressure: 0.5, width: 20, height: 20, ...o });

describe("lápiz", () => {
  it("botón lateral y borrador", () => {
    expect(isPenBarrel(pen({ buttons: 3 }))).toBe(true);
    expect(isPenBarrel(pen())).toBe(false);
    expect(isPenEraser(pen({ buttons: 32 }))).toBe(true);
    expect(isPenBarrel(pen({ buttons: 32 }))).toBe(false);
    expect(isPenBarrel({ pointerType: "mouse", button: 2, buttons: 2, pressure: 0.5 })).toBe(false);
  });
  it("presión solo del lápiz", () => {
    expect(penPressure(pen({ pressure: 0.3 }))).toBe(0.3);
    expect(penPressure(touch())).toBe(1);
    expect(penPressure(pen({ pressure: 4 }))).toBe(1);
  });
  it("inclinación y sombreado", () => {
    expect(tiltAmount({})).toBe(0);
    expect(tiltAmount({ tiltX: 90, tiltY: 0 })).toBe(1);
    expect(tiltAmount({ tiltX: 90, tiltY: 90 })).toBe(1);
    expect(tiltSize(10, 0)).toBe(10);
    expect(tiltSize(10, 1)).toBe(25);
  });
});

describe("rechazo de palma", () => {
  it("ignora toques mientras el lápiz está cerca y poco después", () => {
    const g = new PalmGuard(700);
    expect(g.blocks(touch(), 0)).toBe(false);
    g.note(pen({ buttons: 0 }), 1000);
    expect(g.blocks(touch(), 1300)).toBe(true);
    expect(g.blocks(touch(), 1800)).toBe(false);
    expect(g.blocks(pen(), 1100)).toBe(false);
  });
  it("ignora contactos anchos (palma)", () => {
    expect(isPalmContact(touch({ width: 90, height: 60 }))).toBe(true);
    expect(isPalmContact(touch())).toBe(false);
    expect(new PalmGuard().blocks(touch({ width: 120 }), 0)).toBe(true);
  });
});
