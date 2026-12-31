import { describe, expect, it } from "vitest";
import { screenError, support } from "./system";

describe("qué permite cada sistema", () => {
  it("la app en Mac usa su grabador, con sonido del equipo", () => {
    const s = support("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", true, false);
    expect([s.system, s.screen, s.own, s.computerSound]).toEqual(["mac", true, true, true]);
  });
  it("Windows graba pantalla y sonido del equipo", () => {
    const s = support("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/140", true, true);
    expect([s.system, s.screen, s.computerSound]).toEqual(["windows", true, true]);
  });
  it("la tablet usa la captura de Android aunque su vista web no tenga getDisplayMedia", () => {
    const s = support("Mozilla/5.0 (Linux; Android 14; SM-X910)", true, false);
    expect([s.system, s.screen, s.computerSound, s.maxSeconds]).toEqual(["android", true, true, 900]);
  });
  it("sin captura disponible lo dice", () => {
    expect(support("Mozilla/5.0 (X11; Linux x86_64)", false, false).screen).toBe(false);
    expect(screenError({ name: "NotAllowedError" }, "windows")).toContain("No se eligió nada");
  });
});
