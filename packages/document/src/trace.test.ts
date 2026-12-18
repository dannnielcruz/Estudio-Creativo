import { describe, expect, it } from "vitest";
import { DEFAULT_TRACE, boundsOf, flattenSubpath, maskLoops, medianCut, traceImage } from "./index";

/** Imagen RGBA sintética con una función de color por píxel. */
const img = (w: number, h: number, f: (x: number, y: number) => [number, number, number, number]) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(f(x, y), (y * w + x) * 4);
  return d;
};
const area = (sp: Parameters<typeof flattenSubpath>[0]) => {
  const p = flattenSubpath(sp, 0.05); let s = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i].x * q.y - q.x * p[i].y; }
  return Math.abs(s / 2);
};

describe("vectorizar imágenes", () => {
  it("la paleta por corte mediano separa dos colores", () => {
    const d = img(10, 10, (x) => (x < 5 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
    const pal = medianCut(d, 2).map((c) => c.map(Math.round).join());
    expect(pal.sort()).toEqual(["0,0,255", "255,0,0"]);
  });
  it("contornos de un cuadrado: un bucle y de un anillo: dos", () => {
    const sq = new Uint8Array(100).fill(0); for (let y = 2; y < 8; y++) for (let x = 2; x < 8; x++) sq[y * 10 + x] = 1;
    expect(maskLoops(sq, 10, 10)).toHaveLength(1);
    for (let y = 4; y < 6; y++) for (let x = 4; x < 6; x++) sq[y * 10 + x] = 0;
    expect(maskLoops(sq, 10, 10)).toHaveLength(2);
  });
  it("un disco rojo sobre fondo blanco da dos capas y el disco queda curvo y con su área", () => {
    const W = 120, R = 40;
    const d = img(W, W, (x, y) => (Math.hypot(x + 0.5 - 60, y + 0.5 - 60) < R ? [220, 20, 20, 255] : [255, 255, 255, 255]));
    const r = traceImage(d, W, W, { colors: 2 });
    expect(r.layers).toHaveLength(2);
    const disc = r.layers.find((l) => l.color.startsWith("#dc"))!;
    expect(disc).toBeTruthy();
    expect(disc.subpaths).toHaveLength(1);
    const sp = disc.subpaths[0];
    expect(sp.nodes.length).toBeLessThanOrEqual(24);
    expect(sp.nodes.some((n) => n.outX || n.outY)).toBe(true);
    expect(Math.abs(area(sp) - Math.PI * R * R) / (Math.PI * R * R)).toBeLessThan(0.03);
    const b = boundsOf(disc.subpaths); expect(Math.abs(b.width - 2 * R)).toBeLessThan(3);
    // La capa de fondo cubre toda la imagen (sin rendijas bajo el disco).
    expect(r.layers[0].area).toBeGreaterThan(W * W * 0.98);
  });
  it("manchas diminutas se ignoran y lo transparente no se traza", () => {
    const d = img(40, 40, (x, y) => (x === 5 && y === 5 ? [0, 0, 0, 255] : x < 20 ? [10, 200, 10, 255] : [0, 0, 0, 0]));
    const r = traceImage(d, 40, 40, { colors: 3, minArea: 4 });
    expect(r.layers.every((l) => l.area >= 4)).toBe(true);
    const total = r.layers[0].area; expect(total).toBeLessThan(40 * 40 * 0.55);
  });
  it("las opciones por defecto son razonables", () => { expect(DEFAULT_TRACE.colors).toBeGreaterThanOrEqual(2); });
});
