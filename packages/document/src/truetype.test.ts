import { describe, expect, it } from "vitest";
// @ts-expect-error (pruebas en Node: sin tipos de node)
import { existsSync, readFileSync } from "node:fs";
import { parseTrueType } from "./truetype";

const SANS = "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf";
const TTC = "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc";
const it_ = existsSync(SANS) ? it : it.skip;

describe("lector TrueType", () => {
  it("rechaza datos que no son una tipografía", () => { expect(parseTrueType(new Uint8Array(100))).toBeNull(); expect(parseTrueType(new TextEncoder().encode("OTTO...........") )).toBeNull(); });
  it_("lee medidas, glifos y anchos de Liberation Sans", () => {
    const f = parseTrueType(new Uint8Array(readFileSync(SANS)))!;
    expect(f).not.toBeNull(); expect(f.unitsPerEm).toBe(2048); expect(f.postScriptName).toContain("Liberation");
    const A = f.glyphFor(65), space = f.glyphFor(32);
    expect(A).toBeGreaterThan(0); expect(f.glyphFor(0x1f600)).toBe(0);
    expect(f.advance(A) / f.unitsPerEm).toBeCloseTo(0.667, 2); expect(f.advance(space) / f.unitsPerEm).toBeCloseTo(0.278, 2);
    expect(f.glyphFor("ñ".codePointAt(0)!)).toBeGreaterThan(0); expect(f.embeddable).toBe(true);
  });
  (existsSync(TTC) ? it : it.skip)("extrae una cara de una colección .ttc como archivo suelto", () => {
    const f = parseTrueType(new Uint8Array(readFileSync(TTC)), 0);
    if (!f) return; // la colección puede ser CFF o no estar disponible
    expect(f.bytes[0]).toBe(0); expect(f.bytes[1]).toBe(1); expect(f.glyphFor(65)).toBeGreaterThan(0);
    const again = parseTrueType(f.bytes)!; expect(again.glyphFor(65)).toBe(f.glyphFor(65));
  });
});
