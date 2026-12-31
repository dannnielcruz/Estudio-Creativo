import { describe, expect, it } from "vitest";
import { snapStop, stopHeight } from "./sheet";

describe("hoja inferior", () => {
  it("colapsada ~9 %, media 45 % y completa 85 %", () => {
    expect([stopHeight("low", 1452), stopHeight("mid", 1452), stopHeight("high", 1452)]).toEqual([138, 653, 1234]);
  });
  it("al soltar va al punto más cercano, y un empujón la lleva al siguiente", () => {
    expect(snapStop(250, 0, 1452)).toBe("low");
    expect(snapStop(500, 0, 1452)).toBe("mid");
    expect(snapStop(250, 1.2, 1452)).toBe("mid");
    expect(snapStop(900, -2, 1452)).toBe("mid");
  });
});
