import { describe, expect, it } from "vitest";
import { applyReplaceColor, applySelective, cleanReplace, cleanSelective } from "./colorops";
import { isNeutral, makeAdjustments } from "./develop";

const px = (r: number, g: number, b: number) => new Uint8ClampedArray([r, g, b, 255]);

describe("color selectivo", () => {
  it("añadir cian a los rojos solo cambia los rojos", () => {
    const sel = cleanSelective({ ranges: { reds: [100, 0, 0, 0] } })!;
    const red = px(220, 40, 40), blue = px(40, 40, 220);
    applySelective(red, sel); applySelective(blue, sel);
    expect(red[0]).toBeLessThan(200);
    expect([...blue]).toEqual([40, 40, 220, 255]);
  });
  it("negro en neutros oscurece el gris y deja el blanco", () => {
    const sel = cleanSelective({ absolute: true, ranges: { neutrals: [0, 0, 0, 50] } })!;
    const gray = px(128, 128, 128), white = px(255, 255, 255);
    applySelective(gray, sel); applySelective(white, sel);
    expect(gray[0]).toBeLessThan(80);
    expect(white[0]).toBe(255);
  });
  it("sin valores no se guarda", () => {
    expect(cleanSelective({ ranges: { reds: [0, 0, 0, 0] } })).toBeUndefined();
  });
});

describe("reemplazar color", () => {
  it("gira el tono de lo parecido y respeta el resto", () => {
    const rep = cleanReplace({ from: "#dc2828", fuzziness: 60, h: 120, s: 0, l: 0 })!;
    const red = px(220, 40, 40), blue = px(40, 40, 220);
    applyReplaceColor(red, rep); applyReplaceColor(blue, rep);
    expect(red[1]).toBeGreaterThan(200);
    expect(red[0]).toBeLessThan(60);
    expect([...blue]).toEqual([40, 40, 220, 255]);
  });
  it("se conserva activado aunque los controles sigan en cero", () => {
    expect(isNeutral(makeAdjustments({ replaceColor: { from: "#ff0000", fuzziness: 40, h: 0, s: 0, l: 0 } }))).toBe(false);
    expect(isNeutral(makeAdjustments({ replaceColor: { from: "#ff0000", fuzziness: 40, h: 30, s: 0, l: 0 } }))).toBe(false);
  });
});
