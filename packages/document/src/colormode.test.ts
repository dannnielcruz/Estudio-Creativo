import { describe, expect, it } from "vitest";
import { createDocument, setColorMode, validateDocument, FILE_VERSION } from "./index";

describe("modo de color del documento", () => {
  it("setColorMode activa y quita colorMode sin tocar lo demás", () => {
    const d = createDocument({ width: 100, height: 100 });
    expect(d.colorMode).toBeUndefined();
    const c = setColorMode(d, "cmyk");
    expect(c.colorMode).toBe("cmyk");
    expect(setColorMode(c, "cmyk")).toBe(c);
    const back = setColorMode(c, "rgb");
    expect("colorMode" in back).toBe(false);
    expect(setColorMode(d, "rgb")).toBe(d);
  });
  it("se conserva al validar y se ignora si el valor es desconocido", () => {
    const d = setColorMode(createDocument({ width: 100, height: 100 }), "cmyk");
    const ok = validateDocument(JSON.parse(JSON.stringify(d)), FILE_VERSION);
    expect(ok.colorMode).toBe("cmyk");
    const raw = JSON.parse(JSON.stringify(d)); raw.colorMode = "lab";
    expect(validateDocument(raw, FILE_VERSION).colorMode).toBeUndefined();
  });
});
