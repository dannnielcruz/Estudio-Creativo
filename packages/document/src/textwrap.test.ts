import { describe, expect, it } from "vitest";
import { wrapTextLines } from "./textwrap";

const m = (s: string) => s.length * 10;
describe("wrapTextLines", () => {
  it("no parte lo que cabe", () => expect(wrapTextLines("hola mundo", m, 200)).toEqual(["hola mundo"]));
  it("parte por palabras", () => expect(wrapTextLines("uno dos tres cuatro", m, 90)).toEqual(["uno dos", "tres", "cuatro"]));
  it("respeta saltos de línea", () => expect(wrapTextLines("a\n\nb", m, 90)).toEqual(["a", "", "b"]));
  it("parte una palabra larga por letras", () => expect(wrapTextLines("abcdefghij", m, 40)).toEqual(["abcd", "efgh", "ij"]));
});
