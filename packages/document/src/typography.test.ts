import { describe, expect, it } from "vitest";
import { hyphenPoints } from "./hyphenate";
import { coversText, layoutText, paragraphStyle, runsAfterPatch, shiftRuns, styleParagraphs, styleRange, type StyledText } from "./textruns";
import { cleanTypography, featureSettings, hasTypography, sanitizeTypography, toggleFeature } from "./typography";

// Cada letra mide la mitad del tamaño.
const measure = (t: string, s: { fontSize: number; letterSpacing: number; kern: number }) => [...t].length * (s.fontSize / 2 + s.letterSpacing + s.kern);
const text = (over: Partial<StyledText> = {}): StyledText => ({ text: "hola", color: "#000000", bold: false, italic: false, fontFamily: "Inter", fontSize: 20, ...over });
const shown = (l: StyledText) => layoutText(l, measure).rows.map((r) => r.segments.map((s) => s.text).join(""));

describe("ajustes de carácter", () => {
  it("mayúsculas y versalitas cambian lo que se pinta, no el texto", () => {
    expect(shown(text({ caps: "upper" }))).toEqual(["HOLA"]);
    const small = layoutText(text({ text: "Ab", caps: "small" }), measure).rows[0].segments;
    expect(small.map((s) => [s.text, s.size])).toEqual([["A", 20], ["B", 14]]);
  });
  it("escala, línea base y superíndice", () => {
    const [seg] = layoutText(text({ scaleX: 200, baseline: 5 }), measure).rows[0].segments;
    expect([seg.width, seg.shift]).toEqual([80, -5]);
    const [sup] = layoutText(text({ script: "super" }), measure).rows[0].segments;
    expect(sup.size).toBeCloseTo(11.66);
    expect(sup.shift).toBeLessThan(0);
  });
  it("se aplican solo a la selección", () => {
    const l = text();
    const runs = styleRange(l, 0, 2, { strike: true, weight: 300 });
    expect(runs).toEqual([{ start: 0, end: 2, strike: true, weight: 300 }]);
    expect(styleRange({ ...l, runs }, 0, 2, { bold: true })).toEqual([{ start: 0, end: 2, strike: true, bold: true }]);
    expect(runsAfterPatch({ ...l, runs }, { bold: true })).toEqual([{ start: 0, end: 2, strike: true }]);
  });
  it("funciones OpenType: solo se guarda lo que cambia", () => {
    expect(toggleFeature("", "liga", true)).toBe("");
    expect(toggleFeature(toggleFeature("", "liga", false), "frac", true)).toBe("-liga frac");
    expect(featureSettings("-liga frac")).toBe('"liga" 0, "frac" 1');
  });
});

describe("ajustes de párrafo", () => {
  const boxed = text({ text: "uno dos tres cuatro", boxWidth: 100 });
  it("sangrías y espacio entre párrafos", () => {
    const l = text({ text: "a\nb", indentLeft: 10, indentFirst: 5, spaceBefore: 8, spaceAfter: 4, lineHeight: 1 });
    const { rows, height, width } = layoutText(l, measure);
    expect(rows.map((r) => [r.x, r.top])).toEqual([[15, 8], [15, 40]]);
    expect([width, height]).toEqual([25, 64]);
  });
  it("justifica todas las líneas menos la última", () => {
    const { rows } = layoutText({ ...boxed, justify: "lines" }, measure);
    expect(rows[0].width).toBe(100);
    expect(rows[rows.length - 1].width).toBeLessThan(100);
    expect(layoutText({ ...boxed, justify: "all", text: "aa bb cc dd ee" }, measure).rows.every((r) => r.width === 100)).toBe(true);
  });
  it("separa con guiones cuando se pide", () => {
    expect(hyphenPoints("desarrollador", "es").length).toBeGreaterThan(2);
    const l = text({ text: "el desarrollador", boxWidth: 100 });
    expect(shown(l).some((t) => t.endsWith("-"))).toBe(false);
    expect(shown({ ...l, hyphenate: true })[0]).toMatch(/^el de.*-$/);
  });
});

describe("lectura de archivos", () => {
  it("descarta valores que no se entienden", () => {
    expect(sanitizeTypography({ caps: "raro", scaleX: 5000, features: "frac <x> -liga", justify: "all" })).toEqual({ scaleX: 1000, features: "frac -liga", justify: "all" });
    expect(cleanTypography({ a: 1, strike: "sí" })).toEqual({ a: 1 });
    expect(hasTypography({ scaleX: 100, caps: "none" })).toBe(false);
  });
});

describe("formato por párrafo", () => {
  const l = text({ text: "uno\ndos\ntres", lineHeight: 1 });
  const rows = (over: Partial<StyledText>) => layoutText({ ...l, ...over }, measure).rows;
  it("se aplica solo a los párrafos tocados", () => {
    const runs = styleParagraphs(l, 5, 5, { align: "right", spaceBefore: 10, indentLeft: 4 });
    expect(runs).toEqual([{ start: 4, end: 8, align: "right", spaceBefore: 10, indentLeft: 4 }]);
    expect(rows({ runs }).map((r) => [r.x, r.top])).toEqual([[0, 0], [10, 30], [0, 50]]);
    expect(paragraphStyle({ ...l, runs }, 5, 5).align).toBe("right");
    expect(paragraphStyle({ ...l, runs }, 0, 6).align).toBeUndefined();
    expect([coversText(l, 0, 0), coversText(l, 0, 12), coversText(text(), 1, 1)]).toEqual([false, true, true]);
  });
  it("escribir al principio de un párrafo conserva su formato", () => {
    const runs = styleParagraphs(l, 0, 0, { align: "center" });
    const typed = shiftRuns({ ...l, runs }, "uno\nXdos\ntres");
    expect(paragraphStyle({ ...l, text: "uno\nXdos\ntres", runs: typed }, 4, 4).align).toBe("left");
  });
  it("un cambio a todo el texto manda sobre los párrafos", () => {
    const runs = styleParagraphs(l, 0, 0, { align: "right" });
    expect(runsAfterPatch({ ...l, align: "left", runs }, { align: "left" })).toBeUndefined();
  });
});
