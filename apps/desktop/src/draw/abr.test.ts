import { describe, expect, it } from "vitest";
import { AbrError, parseAbr } from "./abr";
import { abrV2, abrV6 } from "./abrFixture";

const bar = (x: number, y: number) => (y >= 4 && y < 8 && x >= 2 ? 255 : 0);

describe("parseAbr", () => {
  it("lee una punta de la versión 2 con su nombre y espaciado", () => {
    const { brushes, skipped } = parseAbr(abrV2("Rayita", 20, 12, bar));
    expect(skipped).toBe(0);
    expect(brushes).toHaveLength(1);
    expect(brushes[0]).toMatchObject({ name: "Rayita", spacing: 40, lost: [] });
    const image = brushes[0].image!;
    expect([image.width, image.height]).toEqual([20, 12]);
    expect(image.alpha[5 * 20 + 10]).toBe(255);
    expect(image.alpha[10 * 20 + 10]).toBe(0);
  });

  it("une cada ajuste de la versión 6 con su punta, comprimida o no, y anota lo que se pierde", () => {
    const file = abrV6(
      [{ key: "$aaaaaaaa-1111", w: 200, h: 12, at: bar, rle: true }, { key: "$bbbbbbbb-2222", w: 9, h: 9, at: () => 128 }],
      [
        { name: "Gris", key: "$bbbbbbbb-2222", diameter: 90, spacing: 30, angle: 45, roundness: 50 },
        { name: "Barra", key: "$aaaaaaaa-1111", diameter: 200, spacing: 15, extra: { useTexture: true, dualBrush: { useDualBrush: true }, Wtdg: true, useTipDynamics: true, szVr: { bVTy: 2, jitter: { unit: 0 } } } },
        { name: "Redondo", diameter: 30, spacing: 25, hardness: 40 },
      ],
    );
    const { brushes } = parseAbr(file);
    expect(brushes.map((b) => b.name)).toEqual(["Gris", "Barra", "Redondo"]);
    expect(brushes[0]).toMatchObject({ diameter: 90, spacing: 30, angle: 45, roundness: 50, lost: [] });
    expect(brushes[0].image!.alpha[0]).toBe(128);
    expect(brushes[1].image!.width).toBe(200);
    expect(brushes[1].image!.alpha[5 * 200 + 150]).toBe(255);
    expect(brushes[1].pressureSize).toBe(true);
    expect(brushes[1].lost).toEqual(["textura del pincel", "pincel doble", "bordes húmedos"]);
    expect(brushes[2].image).toBeUndefined();
    expect(brushes[2].hardness).toBe(40);
  });

  it("rechaza con un mensaje claro lo que no es un .abr o viene cortado", () => {
    expect(() => parseAbr(new TextEncoder().encode("hola, no soy un pincel"))).toThrow(AbrError);
    expect(() => parseAbr(new Uint8Array(0))).toThrow("vacío");
    expect(() => parseAbr(abrV2("x", 20, 12, bar).slice(0, 30))).toThrow(AbrError);
  });
});
