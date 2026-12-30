import { describe, expect, it } from "vitest";
import { toggleList } from "./textlist";
import type { StyledText } from "./textruns";

const t = (text: string, runs?: StyledText["runs"]): StyledText => ({ text, runs, color: "#000000", bold: false, italic: false, fontFamily: "Inter", fontSize: 20 });

describe("listas en el texto", () => {
  it("pone viñetas saltando las líneas vacías y las quita al repetir", () => {
    const on = toggleList(t("uno\n\ndos"), "bullet");
    expect(on.text).toBe("• uno\n\n• dos");
    expect(toggleList(t(on.text), "bullet").text).toBe("uno\n\ndos");
  });
  it("numera y cambia de viñetas a números", () => {
    expect(toggleList(t("• a\n• b\nc"), "number").text).toBe("1. a\n2. b\n3. c");
  });
  it("solo toca las líneas seleccionadas", () => {
    expect(toggleList(t("a\nb\nc"), "bullet", 2, 2).text).toBe("a\n• b\nc");
  });
  it("el estilo sigue a sus letras", () => {
    const r = toggleList(t("a\nbc", [{ start: 3, end: 4, bold: true }]), "bullet");
    expect(r.text).toBe("• a\n• bc");
    expect(r.text.slice(r.runs![0].start, r.runs![0].end)).toBe("c");
  });
});
