import { describe, expect, it } from "vitest";
import {
  BUILTIN_PRESETS, addCurvePoint, addLayer, applyPreset, buildChannelLuts, buildCurveLut, computeHistogram, createDocument,
  defaultAdjustments, developImageData, developPixel, isNeutral, makeUserPreset, moveCurvePoint, newRasterLayer, normalizeAdjustments,
  parseDocument, prepareDevelop, removeCurvePoint, serializeDocument, setAdjustment, setHsl, setLayerAdjustments, makeAdjustments,
  type RasterLayer,
} from "./index";

const px = (rgb: [number, number, number], p: Parameters<typeof makeAdjustments>[0], u = 0.5, v = 0.5) => developPixel(rgb, prepareDevelop(makeAdjustments(p)), u, v);
const near = (a: number[], b: number[], eps = 0.004) => a.forEach((x, i) => expect(Math.abs(x - b[i])).toBeLessThan(eps));
const lumOf = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

describe("ajustes", () => {
  it("los ajustes por defecto son neutros e idénticos al original", () => {
    expect(isNeutral(defaultAdjustments())).toBe(true);
    for (const c of [[0, 0, 0], [1, 1, 1], [0.2, 0.5, 0.8], [0.9, 0.1, 0.4]] as [number, number, number][]) near(px(c, {}), c, 0.003);
  });
  it("setAdjustment limita al rango", () => {
    expect(setAdjustment(defaultAdjustments(), "exposure", 99).exposure).toBe(5);
    expect(setAdjustment(defaultAdjustments(), "sharpen", -4).sharpen).toBe(0);
    expect(isNeutral(setAdjustment(defaultAdjustments(), "contrast", 10))).toBe(false);
  });
  it("normalizeAdjustments rellena y arregla datos incompletos", () => {
    const n = normalizeAdjustments({ exposure: 99, contrast: "x" as never, curves: { rgb: [{ x: 0.5, y: 0.5 }] } as never, hsl: [{ h: 500 }] as never });
    expect(n.exposure).toBe(5); expect(n.contrast).toBe(0);
    expect(n.curves.rgb).toHaveLength(2); expect(n.hsl).toHaveLength(8); expect(n.hsl[0].h).toBe(100);
    expect(normalizeAdjustments(null)).toEqual(defaultAdjustments());
  });
});

describe("matemática del revelado", () => {
  it("+1 de exposición duplica la luz lineal; -1 la reduce a la mitad", () => {
    const up = px([0.2, 0.2, 0.2], { exposure: 1 }), down = px([0.5, 0.5, 0.5], { exposure: -1 });
    expect(up[0]).toBeGreaterThan(0.2); expect(down[0]).toBeLessThan(0.5);
    const lin = (c: number) => Math.pow(c, 2.2);
    expect(lin(up[0]) / lin(0.2)).toBeGreaterThan(1.8); expect(lin(up[0]) / lin(0.2)).toBeLessThan(2.2);
  });
  it("contraste aleja de gris medio", () => {
    const hi = px([0.7, 0.7, 0.7], { contrast: 50 }), lo = px([0.7, 0.7, 0.7], { contrast: -50 });
    expect(hi[0]).toBeGreaterThan(0.7); expect(lo[0]).toBeLessThan(0.7);
    near(px([0.5, 0.5, 0.5], { contrast: 80 }), [0.5, 0.5, 0.5]);
  });
  it("sombras aclara las zonas oscuras y deja las claras casi igual; altas luces al revés", () => {
    expect(lumOf(px([0.15, 0.15, 0.15], { shadows: 100 }))).toBeGreaterThan(0.15 + 0.1);
    expect(Math.abs(px([0.95, 0.95, 0.95], { shadows: 100 })[0] - 0.95)).toBeLessThan(0.01);
    expect(px([0.9, 0.9, 0.9], { highlights: -100 })[0]).toBeLessThan(0.9 - 0.1);
    expect(Math.abs(px([0.1, 0.1, 0.1], { highlights: -100 })[0] - 0.1)).toBeLessThan(0.01);
  });
  it("blancos y negros mueven los extremos", () => {
    expect(px([0.9, 0.9, 0.9], { whites: 100 })[0]).toBeGreaterThan(0.95);
    expect(px([0.05, 0.05, 0.05], { blacks: -100 })[0]).toBeLessThan(0.05);
    expect(px([0.0, 0.0, 0.0], { blacks: 100 })[0]).toBeGreaterThan(0.05);
  });
  it("temperatura cálida sube rojo y baja azul; tinte positivo baja el verde", () => {
    const w = px([0.5, 0.5, 0.5], { temperature: 60 });
    expect(w[0]).toBeGreaterThan(w[2]);
    const t = px([0.5, 0.5, 0.5], { tint: 60 });
    expect(t[1]).toBeLessThan(t[0]);
  });
  it("saturación -100 da gris y +100 aumenta la separación", () => {
    const g = px([0.8, 0.3, 0.2], { saturation: -100 });
    near([g[0], g[1]], [g[2], g[2]], 0.01);
    const s = px([0.6, 0.4, 0.4], { saturation: 100 });
    expect(s[0] - s[1]).toBeGreaterThan(0.6 - 0.4);
  });
  it("vibrance afecta más a los colores apagados", () => {
    const dull = px([0.55, 0.5, 0.5], { vibrance: 100 }), vivid = px([0.9, 0.2, 0.2], { vibrance: 100 });
    const gainDull = (dull[0] - dull[1]) / 0.05, gainVivid = (vivid[0] - vivid[1]) / 0.7;
    expect(gainDull).toBeGreaterThan(gainVivid);
  });
  it("la viñeta oscurece las esquinas y no toca el centro", () => {
    near(px([0.6, 0.6, 0.6], { vignette: -100 }, 0.5, 0.5), px([0.6, 0.6, 0.6], {}), 0.003);
    expect(px([0.6, 0.6, 0.6], { vignette: -100 }, 0, 0)[0]).toBeLessThan(0.3);
    expect(px([0.6, 0.6, 0.6], { vignette: 100 }, 0, 0)[0]).toBeGreaterThan(0.7);
  });
  it("HSL: subir la saturación del rojo solo afecta al rojo", () => {
    const a = setHsl(defaultAdjustments(), 0, { s: 100 });
    const c = prepareDevelop(a);
    const red = developPixel([0.7, 0.3, 0.3], c), blue = developPixel([0.3, 0.3, 0.7], c);
    expect(red[0] - red[1]).toBeGreaterThan(0.7 - 0.3 + 0.05);
    near(blue, developPixel([0.3, 0.3, 0.7], prepareDevelop(defaultAdjustments())), 0.01);
    // desplazar el tono del verde hacia el amarillo/aqua cambia el tono pero no el azul
    const green = developPixel([0.2, 0.7, 0.2], prepareDevelop(setHsl(defaultAdjustments(), 3, { h: 100 })));
    expect(green[2]).toBeGreaterThan(0.2);
  });
  it("las curvas se aplican por canal y en maestra", () => {
    const master = defaultAdjustments();
    master.curves.rgb = [{ x: 0, y: 0 }, { x: 0.5, y: 0.8 }, { x: 1, y: 1 }];
    expect(developPixel([0.5, 0.5, 0.5], prepareDevelop(master))[1]).toBeGreaterThan(0.75);
    const red = defaultAdjustments();
    red.curves.r = [{ x: 0, y: 0 }, { x: 1, y: 0.5 }];
    const o = developPixel([1, 1, 1], prepareDevelop(red));
    expect(o[0]).toBeCloseTo(0.5, 2); expect(o[1]).toBeCloseTo(1, 2);
  });
});

describe("curvas", () => {
  it("la curva identidad es lineal y la LUT es monótona con puntos arbitrarios", () => {
    const id = buildCurveLut([{ x: 0, y: 0 }, { x: 1, y: 1 }]);
    expect(id[0]).toBe(0); expect(id[255]).toBeCloseTo(1, 5); expect(id[128]).toBeCloseTo(128 / 255, 3);
    const lut = buildCurveLut([{ x: 0, y: 0 }, { x: 0.25, y: 0.5 }, { x: 0.6, y: 0.55 }, { x: 1, y: 1 }]);
    for (let i = 1; i < lut.length; i++) expect(lut[i]).toBeGreaterThanOrEqual(lut[i - 1] - 1e-6);
    expect(Math.max(...lut)).toBeLessThanOrEqual(1);
  });
  it("agregar, mover y quitar puntos", () => {
    let pts = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
    const added = addCurvePoint(pts, 0.5, 0.7); pts = added.points;
    expect(pts).toHaveLength(3); expect(added.index).toBe(1);
    pts = moveCurvePoint(pts, 1, 2, 0.2);
    expect(pts[1].x).toBeLessThan(1); expect(pts[1].y).toBe(0.2);
    pts = moveCurvePoint(pts, 0, 0.5, 0.3); expect(pts[0]).toEqual({ x: 0, y: 0.3 });
    expect(removeCurvePoint(pts, 0)).toHaveLength(3);
    expect(removeCurvePoint(pts, 1)).toHaveLength(2);
  });
  it("buildChannelLuts combina maestra y canal", () => {
    const c = defaultAdjustments().curves; c.rgb = [{ x: 0, y: 0 }, { x: 1, y: 0.5 }]; c.g = [{ x: 0, y: 0 }, { x: 1, y: 0.5 }];
    const l = buildChannelLuts(c);
    expect(l.r[255]).toBeCloseTo(0.5, 3); expect(l.g[255]).toBeCloseTo(0.25, 3);
  });
});

describe("preajustes, histograma y documento", () => {
  it("los preajustes de fábrica son válidos y no neutros", () => {
    expect(BUILTIN_PRESETS.length).toBeGreaterThanOrEqual(6);
    for (const p of BUILTIN_PRESETS) { expect(isNeutral(p.adjustments)).toBe(false); expect(normalizeAdjustments(p.adjustments)).toEqual(p.adjustments); }
  });
  it("aplicar reemplaza o suma", () => {
    const warm = BUILTIN_PRESETS.find((p) => p.id === "warm")!;
    const cur = setAdjustment(defaultAdjustments(), "exposure", 1);
    expect(applyPreset(cur, warm).exposure).toBe(warm.adjustments.exposure);
    const add = applyPreset(cur, warm, "add");
    expect(add.exposure).toBeCloseTo(1 + warm.adjustments.exposure, 5); expect(add.temperature).toBe(warm.adjustments.temperature);
  });
  it("guarda un preajuste del usuario con nombre", () => {
    const p = makeUserPreset("  Mi look ", setAdjustment(defaultAdjustments(), "contrast", 20));
    expect(p.name).toBe("Mi look"); expect(p.adjustments.contrast).toBe(20); expect(p.id).toMatch(/^preset/);
    expect(makeUserPreset("", defaultAdjustments()).name).toBe("Preajuste");
  });
  it("histograma cuenta píxeles opacos", () => {
    const data = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 10, 10, 10, 0]);
    const h = computeHistogram(data);
    expect(h.count).toBe(2); expect(h.r[255]).toBe(1); expect(h.g[255]).toBe(1); expect(h.r[0]).toBe(1);
  });
  it("developImageData cambia los píxeles y respeta la transparencia", () => {
    const d = new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 0]);
    developImageData(d, 2, 1, makeAdjustments({ exposure: 1 }));
    expect(d[0]).toBeGreaterThan(100); expect(d[4]).toBe(100); expect(d[7]).toBe(0);
  });
  it("los ajustes se guardan en la capa y sobreviven a guardar/abrir; neutros se omiten", () => {
    let doc = createDocument({ width: 10, height: 10 });
    const layer = newRasterLayer(doc, "Foto", "asset_1");
    doc = addLayer(doc, layer);
    const adj = setAdjustment(defaultAdjustments(), "exposure", 1.5);
    doc = setLayerAdjustments(doc, layer.id, adj);
    expect((doc.layers[0] as RasterLayer).adjustments?.exposure).toBe(1.5);
    const back = parseDocument(serializeDocument({ ...doc, assets: { asset_1: { id: "asset_1", mime: "image/png", src: "data:image/png;base64,AA==", width: 1, height: 1 } } }));
    expect((back.layers[0] as RasterLayer).adjustments).toEqual(adj);
    const reset = setLayerAdjustments(doc, layer.id, defaultAdjustments());
    expect((reset.layers[0] as RasterLayer).adjustments).toBeUndefined();
  });
});

describe("neblina, grano y graduación de color", () => {
  it("quitar neblina aumenta el contraste local y añadirla lo reduce", () => {
    const hazy = px([0.7, 0.72, 0.74], { dehaze: 100 }), flat = px([0.7, 0.72, 0.74], {}), more = px([0.7, 0.72, 0.74], { dehaze: -100 });
    expect(hazy[2] - hazy[0]).toBeGreaterThanOrEqual(flat[2] - flat[0]);
    expect(more[0]).toBeGreaterThan(flat[0] - 0.001);
    expect(normalizeAdjustments({ dehaze: 500 }).dehaze).toBe(100);
  });
  it("la graduación tiñe sombras y luces con su tono", () => {
    const sh = px([0.1, 0.1, 0.1], { toneShadowHue: 240, toneShadowSat: 100 });
    expect(sh[2]).toBeGreaterThan(sh[0] + 0.02);
    const hi = px([0.9, 0.9, 0.9], { toneHighHue: 0, toneHighSat: 100 });
    expect(hi[0]).toBeGreaterThan(hi[2]);
  });
  it("el grano es determinista por posición y distinto entre posiciones", () => {
    const a = px([0.5, 0.5, 0.5], { grain: 80 }, 0.2, 0.3), b = px([0.5, 0.5, 0.5], { grain: 80 }, 0.2, 0.3), c = px([0.5, 0.5, 0.5], { grain: 80 }, 0.7, 0.9);
    expect(a).toEqual(b);
    expect(a[0]).not.toBe(c[0]);
  });
  it("un ajuste solo con tono (intensidad 0) no estropea nada y los nuevos cuentan para isNeutral", () => {
    expect(isNeutral(makeAdjustments({ grain: 5 }))).toBe(false);
    expect(isNeutral(makeAdjustments({}))).toBe(true);
  });
});

import { hasLens, lensResample, lensSource, lensVignetteGain } from "./develop";
describe("corrección de lente", () => {
  it("sin ajustes no mueve nada y es neutral", () => {
    const s = lensSource({ lensDistortion: 0, lensCa: 0 }, 0.2, 0.7);
    expect(s.g[0]).toBeCloseTo(0.2); expect(s.g[1]).toBeCloseTo(0.7); expect(s.r[0]).toBeCloseTo(0.2);
    expect(isNeutral(defaultAdjustments())).toBe(true);
    expect(hasLens(defaultAdjustments())).toBe(false);
  });
  it("las esquinas se quedan fijas y el centro se mueve con la distorsión", () => {
    const s = lensSource({ lensDistortion: 60, lensCa: 0 }, 1, 1);
    expect(s.g[0]).toBeCloseTo(1); expect(s.g[1]).toBeCloseTo(1);
    const m = lensSource({ lensDistortion: 60, lensCa: 0 }, 0.75, 0.5);
    expect(m.g[0]).not.toBeCloseTo(0.75);
  });
  it("la aberración mueve rojo y azul en sentidos opuestos", () => {
    const s = lensSource({ lensDistortion: 0, lensCa: 80 }, 0.9, 0.5);
    expect(s.r[0] - 0.9).toBeGreaterThan(0); expect(s.b[0] - 0.9).toBeLessThan(0); expect(s.g[0]).toBeCloseTo(0.9);
  });
  it("el viñeteo aclara las esquinas y no el centro", () => {
    expect(lensVignetteGain(50, 0.5, 0.5)).toBe(1);
    expect(lensVignetteGain(50, 0, 0)).toBeGreaterThan(1.5);
  });
  it("lensResample cambia píxeles y conserva el centro", () => {
    const w = 9, h = 9, d = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) { d[i * 4] = (i * 29) % 256; d[i * 4 + 1] = (i * 13) % 256; d[i * 4 + 2] = 50; d[i * 4 + 3] = 255; }
    const c = d[(4 * w + 4) * 4], before = d.slice();
    lensResample(d, w, h, { lensDistortion: 80, lensCa: 0 });
    expect(d[(4 * w + 4) * 4]).toBe(c);
    expect(Array.from(d)).not.toEqual(Array.from(before));
  });
  it("normalizeAdjustments conserva los campos de lente y acepta archivos viejos", () => {
    expect(normalizeAdjustments({ lensDistortion: 500 } as never).lensDistortion).toBe(100);
    expect(normalizeAdjustments({ exposure: 1 } as never).lensCa).toBe(0);
  });
});
