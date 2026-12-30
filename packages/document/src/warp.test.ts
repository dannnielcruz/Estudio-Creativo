import { describe, expect, it } from "vitest";
import { NO_SKEW, applyLiquify, createField, fieldIsIdentity, isNoSkew, liquifyBrush, quadBounds, scaleField, skewQuad, warpImage, warpMesh } from "./warp";
import { NO_REFINE, refineMask, selectSubject } from "./subject";
import { rectMask } from "./selection";

const solid = (w: number, h: number, c: [number, number, number, number]) => { const d = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) d.set(c, i * 4); return d; };
const alphaAt = (d: Uint8ClampedArray, w: number, x: number, y: number) => d[(y * w + x) * 4 + 3];

describe("sesgar y perspectiva", () => {
  it("sin deformación el cuadrilátero es el rectángulo y la imagen no cambia", () => {
    const q = skewQuad(20, 10, NO_SKEW); expect(isNoSkew(NO_SKEW)).toBe(true);
    expect(quadBounds(q)).toEqual({ x: 0, y: 0, width: 20, height: 10 });
    const src = solid(20, 10, [200, 100, 50, 255]); const r = warpImage(src, 20, 10, q)!;
    expect(r.width).toBe(20); expect(r.height).toBe(10);
    expect([...r.data.slice(40, 44)]).toEqual([200, 100, 50, 255]);
  });
  it("el sesgo horizontal ensancha la caja y deja huecos transparentes en las esquinas", () => {
    const q = skewQuad(40, 20, { ...NO_SKEW, skewX: 45 }); const b = quadBounds(q);
    expect(b.width).toBeCloseTo(60, 3); expect(b.height).toBeCloseTo(20, 3);
    const r = warpImage(solid(40, 20, [255, 0, 0, 255]), 40, 20, q)!;
    expect(r.width).toBe(60); expect(alphaAt(r.data, r.width, 0, 10)).toBe(0); expect(alphaAt(r.data, r.width, 30, 10)).toBe(255);
    expect(r.data[(10 * r.width + 30) * 4]).toBe(255); // el color no se oscurece
  });
  it("la perspectiva estrecha el borde superior", () => {
    const q = skewQuad(100, 50, { ...NO_SKEW, perspH: 0.5 });
    expect(q[0][0]).toBeCloseTo(25); expect(q[1][0]).toBeCloseTo(75); expect(q[2][0]).toBeCloseTo(100);
    const r = warpImage(solid(100, 50, [0, 0, 255, 255]), 100, 50, q)!;
    expect(alphaAt(r.data, r.width, 5, 1)).toBe(0); expect(alphaAt(r.data, r.width, 50, 1)).toBeGreaterThan(200); expect(alphaAt(r.data, r.width, 5, 48)).toBeGreaterThan(200);
  });
});

describe("licuar", () => {
  it("el campo vacío no cambia la imagen y empujar mueve los píxeles con el pincel", () => {
    const w = 40, h = 10; const src = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) src.set(x < 20 ? [255, 255, 255, 255] : [0, 0, 0, 255], (y * w + x) * 4);
    const f = createField(w, h); expect(fieldIsIdentity(f)).toBe(true);
    expect([...applyLiquify(src, f)]).toEqual([...src]);
    for (let i = 0; i < 6; i++) liquifyBrush(f, "push", 20, 5, 12, 1, 3, 0); // arrastra hacia la derecha
    expect(fieldIsIdentity(f)).toBe(false);
    const out = applyLiquify(src, f);
    expect(out[(5 * w + 24) * 4]).toBeGreaterThan(150); // el blanco avanzó
  });
  it("hinchar y pellizcar son opuestos y restaurar vuelve al origen", () => {
    const f = createField(30, 30); liquifyBrush(f, "bloat", 15, 15, 10, 1);
    const dx = f.dx[15 * 30 + 20]; expect(dx).toBeLessThan(0);
    const g = createField(30, 30); liquifyBrush(g, "pinch", 15, 15, 10, 1); expect(g.dx[15 * 30 + 20]).toBeCloseTo(-dx);
    for (let i = 0; i < 40; i++) liquifyBrush(f, "restore", 15, 15, 14, 1);
    expect(Math.abs(f.dx[15 * 30 + 20])).toBeLessThan(0.01);
  });
  it("escalar el campo conserva el desplazamiento relativo", () => {
    const f = createField(10, 10); f.dx.fill(1); const s = scaleField(f, 20, 20);
    expect(s.dx[5 * 20 + 5]).toBeCloseTo(2);
  });
});

describe("selección de sujeto y refinar borde", () => {
  const scene = () => { // fondo gris liso, círculo rojo con un hueco
    const w = 120, h = 90; const d = solid(w, h, [200, 200, 205, 255]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const r = Math.hypot(x - 60, y - 45); if (r < 28 && r > 8) d.set([190, 30, 40, 255], (y * w + x) * 4); }
    return { d, w, h };
  };
  it("encuentra el sujeto, rellena el hueco y no toca el fondo", () => {
    const { d, w, h } = scene(); const m = selectSubject(d, w, h)!; expect(m).not.toBeNull();
    const at = (x: number, y: number) => m.data[(y - m.y) * m.width + (x - m.x)] ?? 0;
    expect(at(60, 45)).toBeGreaterThan(200); // el centro (hueco) queda dentro
    expect(at(60, 22)).toBeGreaterThan(200);
    expect(m.x + m.width).toBeLessThan(100); expect(m.x).toBeGreaterThan(20);
  });
  it("una imagen lisa no tiene sujeto", () => { expect(selectSubject(solid(50, 50, [10, 20, 30, 255]), 50, 50)).toBeNull(); });
  it("refinar: ampliar, contraer y pluma cambian el borde", () => {
    const m = rectMask({ x: 20, y: 20, width: 40, height: 40 }, 100, 100);
    expect(refineMask(m, { ...NO_REFINE, shift: 5 }, 100, 100).width).toBe(50);
    expect(refineMask(m, { ...NO_REFINE, shift: -5 }, 100, 100).width).toBe(30);
    const f = refineMask(m, { ...NO_REFINE, feather: 6 }, 100, 100); expect(f.data.some((v) => v > 0 && v < 255)).toBe(true);
    const hard = refineMask({ ...f }, { ...NO_REFINE, contrast: 100 }, 100, 100); expect(hard.data.filter((v) => v > 0 && v < 255).length).toBeLessThan(f.data.filter((v) => v > 0 && v < 255).length);
  });
});

import { maskFromAlpha } from "./subject";
describe("máscara desde el alfa", () => {
  it("usa el alfa como cobertura y descarta imágenes casi vacías", () => {
    const w = 20, h = 10; const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 10; x < 20; x++) d[(y * w + x) * 4 + 3] = x === 10 ? 128 : 255;
    const m = maskFromAlpha(d, w, h)!; expect(m.x).toBe(10); expect(m.width).toBe(10); expect(m.data[0]).toBe(128); expect(m.data[1]).toBe(255);
    expect(maskFromAlpha(new Uint8ClampedArray(w * h * 4), w, h)).toBeNull();
  });
});

describe("warpMesh", () => {
  const solid = (w: number, h: number) => {
    const d = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) d.set([200, i % w, Math.floor(i / w), 255], i * 4);
    return d;
  };

  it("sin deformación devuelve la misma imagen", () => {
    const src = solid(40, 30);
    const r = warpMesh(src, 40, 30, (x, y) => [x, y], 8)!;
    expect([r.width, r.height, r.offsetX, r.offsetY]).toEqual([40, 30, 0, 0]);
    expect(Array.from(r.data)).toEqual(Array.from(src));
  });

  it("amplía la caja y desplaza el origen cuando se estira hacia fuera", () => {
    const r = warpMesh(solid(20, 10), 20, 10, (x, y) => [x * 2 - 5, y - 3], 4)!;
    expect([r.width, r.height, r.offsetX, r.offsetY]).toEqual([40, 10, -5, -3]);
    expect(r.data[(5 * 40 + 20) * 4 + 3]).toBe(255);
  });

  it("rechaza resultados desmesurados o no finitos", () => {
    const src = solid(10, 10);
    expect(warpMesh(src, 10, 10, (x, y) => [x * 1e6, y], 2)).toBeNull();
    expect(warpMesh(src, 10, 10, () => [NaN, 0], 2)).toBeNull();
  });
});
