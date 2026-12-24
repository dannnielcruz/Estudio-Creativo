import { describe, expect, it } from "vitest";
import { numberWords, spokenText } from "./spoken";

describe("lo que se le manda a la voz", () => {
  it("escribe cifras con letras", () => {
    expect([0, 21, 35, 100, 101, 2026, 21000, 1500000].map(numberWords)).toEqual(["cero", "veintiuno", "treinta y cinco", "cien", "ciento uno",
      "dos mil veintiséis", "veintiún mil", "un millón quinientos mil"]);
  });
  it("lee precios en pesos, horas, ofertas y porcentajes", () => {
    expect(spokenText("Cuesta $68 y abre de 7:30 a 21:00.")).toBe("Cuesta sesenta y ocho pesos y abre de siete y media de la mañana a nueve de la noche.");
    expect(spokenText("Hay 2x1 y 15% de descuento antes de las 10.")).toBe("Hay dos por uno y quince por ciento de descuento antes de las diez.");
    expect(spokenText("$1 o $1,250.50")).toBe("un peso o mil doscientos cincuenta pesos con cincuenta centavos");
    expect(spokenText("La CDMX, versión 3.5")).toBe("La Ciudad de México, versión tres punto cinco");
  });
  it("no toca letras pegadas a cifras ni el texto sin cifras", () => {
    expect(spokenText("El MP3 en 4K. ¿Ya lo probaste?")).toBe("El MP3 en 4K. ¿Ya lo probaste?");
  });
});
