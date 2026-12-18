import { describe, expect, it } from "vitest";
import { addMarker, applyChroma, nextMarker, normalizeTracks, removeMarker, sanitizeBlend, sanitizeChroma, sanitizeCrop, sanitizeMarkers } from "./index";

const px = (r: number, g: number, b: number, a = 255) => new Uint8ClampedArray([r, g, b, a]);

describe("efectos de clip de video", () => {
  it("el croma deja transparente el color clave aunque cambie la luz y conserva el resto", () => {
    const cfg = { color: "#00b140", tolerance: 0.35, softness: 0.15 };
    expect(applyChroma(px(0, 177, 64), cfg)[3]).toBe(0);
    expect(applyChroma(px(0, 110, 40), cfg)[3]).toBe(0); // verde más oscuro
    expect(applyChroma(px(220, 40, 40), cfg)[3]).toBe(255); // rojo intacto
    expect(applyChroma(px(40, 60, 230), cfg)[3]).toBe(255);
    const soft = applyChroma(px(60, 140, 80), { ...cfg, tolerance: 0.1, softness: 0.5 });
    expect(soft[3]).toBeGreaterThan(0);
    expect(soft[3]).toBeLessThan(255); // zona de transición
    expect(soft[1]).toBeLessThanOrEqual(80); // derrame de verde limitado
  });
  it("normaliza modo de mezcla, recorte y croma inválidos", () => {
    expect(sanitizeBlend("normal")).toBeUndefined();
    expect(sanitizeBlend("multiply")).toBe("multiply");
    expect(sanitizeBlend("nope")).toBeUndefined();
    expect(sanitizeCrop({ l: 0, t: 0, r: 0, b: 0 })).toBeUndefined();
    const c = sanitizeCrop({ l: 0.9, r: 0.9, t: 2, b: -1 })!;
    expect(c.l + c.r).toBeLessThanOrEqual(0.951);
    expect(c.t).toBe(0.9);
    expect(sanitizeChroma({ color: "rojo" })).toBeUndefined();
    expect(sanitizeChroma({ color: "#00FF00", tolerance: 9 })!.tolerance).toBe(1);
  });
  it("normalizeTracks conserva blend, crop y chroma de los clips", () => {
    const tracks = normalizeTracks({ tracks: [{ id: "t", kind: "video", clips: [{ id: "c", start: 0, duration: 1, blend: "screen", crop: { l: 0.2 }, chroma: { color: "#00ff00" } }] }] });
    const c = tracks[0].clips[0];
    expect(c.blend).toBe("screen");
    expect(c.crop?.l).toBe(0.2);
    expect(c.chroma?.color).toBe("#00ff00");
  });
  it("marcadores: se ordenan, se quitan y se navega entre ellos", () => {
    let m = addMarker(undefined, 5, "b");
    m = addMarker(m, 2, "a");
    expect(m.map((x) => x.name)).toEqual(["a", "b"]);
    expect(nextMarker(m, 2, 1)?.name).toBe("b");
    expect(nextMarker(m, 5, -1)?.name).toBe("a");
    expect(nextMarker(m, 9, 1)).toBeNull();
    expect(removeMarker(removeMarker(m, m[0].id), m[1].id)).toBeUndefined();
    expect(sanitizeMarkers([{ t: -4, name: "x" }, 3, { id: "k", t: 1, color: "malo" }])!.length).toBe(2);
  });
});
