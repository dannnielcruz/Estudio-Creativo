import { describe, expect, it } from "vitest";
import { addLayer, createDocument, eraseBackgroundDisc, eraseMask, floodFill, floodFillClosed, similarMask, newRasterLayer, newShapeLayer, newTextLayer, resizeCanvas, resizeImage, straightenLayers } from "./index";

describe("tamaño de imagen y de lienzo", () => {
  it("escala todo el contenido en proporción", () => {
    let d = createDocument({ width: 200, height: 100 });
    d = addLayer(d, newShapeLayer({ x: 20, y: 10, shape: "rect", width: 40, height: 20 }));
    d = addLayer(d, newTextLayer({ x: 10, y: 10, text: "Hola", fontSize: 20 }));
    const r = resizeImage(d, 400, 200);
    expect([r.width, r.height]).toEqual([400, 200]);
    const s = r.layers[0] as any;
    expect([s.x, s.y, s.width, s.height]).toEqual([40, 20, 80, 40]);
    expect((r.layers[1] as any).fontSize).toBe(40);
    expect(r.artboards[0].width).toBe(400);
    expect(d.width).toBe(200); // inmutable
  });
  it("amplía el lienzo con anclaje sin escalar", () => {
    let d = createDocument({ width: 100, height: 100 });
    d = addLayer(d, newRasterLayer(d, "A"));
    const c = resizeCanvas(d, 200, 150, { col: 1, row: 1 });
    expect([c.layers[0].x, c.layers[0].y]).toEqual([50, 25]);
    const tl = resizeCanvas(d, 200, 150, { col: 0, row: 0 });
    expect([tl.layers[0].x, tl.layers[0].y]).toEqual([0, 0]);
    const br = resizeCanvas(d, 150, 150, { col: 2, row: 2 });
    expect([br.layers[0].x, br.layers[0].y]).toEqual([50, 50]);
  });
});

describe("relleno por inundación", () => {
  const img = (w: number, h: number, f: (x: number, y: number) => number[]) => {
    const a = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a.set(f(x, y), (y * w + x) * 4);
    return a;
  };
  it("rellena solo la región contigua", () => {
    // Dos mitades separadas por una columna negra.
    const a = img(9, 5, (x) => (x === 4 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
    const f = floodFill(a, 9, 5, 1, 1, 0);
    expect(f.bounds).toEqual({ x: 0, y: 0, width: 4, height: 5 });
    expect(f.mask.reduce((s, v) => s + v, 0)).toBe(20);
    expect(f.mask[4]).toBe(0);
  });
  it("la tolerancia une colores cercanos", () => {
    const a = img(4, 1, (x) => [x * 10, 0, 0, 255]);
    expect(floodFill(a, 4, 1, 0, 0, 0).mask.reduce((s, v) => s + v, 0)).toBe(1);
    expect(floodFill(a, 4, 1, 0, 0, 12).mask.reduce((s, v) => s + v, 0)).toBe(2);
    expect(floodFill(a, 4, 1, 0, 0, 40).mask.reduce((s, v) => s + v, 0)).toBe(4);
  });
  it("respeta el límite de la selección", () => {
    const a = img(10, 10, () => [9, 9, 9, 255]);
    const f = floodFill(a, 10, 10, 4, 3, 0, { x: 2, y: 2, width: 4, height: 3 });
    expect(f.bounds).toEqual({ x: 2, y: 2, width: 4, height: 3 });
    expect(floodFill(a, 10, 10, 0, 0, 0, { x: 2, y: 2, width: 4, height: 3 }).bounds).toBeNull();
  });
});

describe("borradores", () => {
  const img = (w: number, h: number, f: (x: number, y: number) => number[]) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(f(x, y), (y * w + x) * 4); return d; };
  it("similarMask toma todos los píxeles parecidos, no solo los contiguos", () => {
    const d = img(5, 1, (x) => (x === 2 ? [0, 0, 0, 255] : [255, 0, 0, 255]));
    const g = similarMask(d, 5, 1, 0, 0, 10);
    expect(Array.from(g.mask)).toEqual([1, 1, 0, 1, 1]);
    expect(floodFill(d, 5, 1, 0, 0, 10).mask[3]).toBe(0);
  });
  it("eraseMask borra y suaviza el contorno", () => {
    const d = img(5, 1, (x) => (x < 2 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
    const g = similarMask(d, 5, 1, 0, 0, 10);
    eraseMask(d, 5, 1, g.mask, g.bounds!, true);
    expect([d[3], d[7], d[11], d[15]]).toEqual([0, 0, 128, 255]);
  });
  it("eraseBackgroundDisc solo quita lo parecido al color de muestra dentro del disco", () => {
    const d = img(10, 1, (x) => (x < 5 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
    eraseBackgroundDisc(d, 10, 1, 5, 0.5, 4, [255, 255, 255, 255], 20, 1);
    expect(d[3 * 4 + 3]).toBe(0); // blanco dentro del disco
    expect(d[0 * 4 + 3]).toBe(255); // blanco fuera del disco
    expect(d[7 * 4 + 3]).toBe(255); // negro intacto
  });
});

describe("enderezar", () => {
  it("gira capas de pintura alrededor del centro del recorte sin tocar los píxeles", () => {
    const base = createDocument({ name: "t", width: 400, height: 400 });
    const mk = (x: number, y: number) => ({ ...newRasterLayer(base, "a", "asset", { width: 100, height: 100 }), x, y });
    const doc = addLayer(base, mk(150, 150));
    const r = straightenLayers(doc, 200, 200, 90);
    const out = r.doc.layers[0] as any;
    expect(out.rotation).toBe(90);
    expect(out.x + 50).toBeCloseTo(200); expect(out.y + 50).toBeCloseTo(200);
    const o2 = straightenLayers(addLayer(base, mk(300, 150)), 200, 200, 90).doc.layers[0] as any;
    expect(o2.x + 50).toBeCloseTo(200); expect(o2.y + 50).toBeCloseTo(200 + 150);
    expect(straightenLayers(doc, 0, 0, 0).doc).toBe(doc);
  });
});

describe("bote con huecos", () => {
  // Un cuadro de 1 px de línea con un hueco de 2 px arriba, en una imagen de 30×30.
  const W = 30;
  const art = new Uint8ClampedArray(W * W * 4);
  for (let i = 5; i <= 24; i++)
    for (const [x, y] of [[i, 5], [i, 24], [5, i], [24, i]]) if (!(y === 5 && (x === 14 || x === 15))) art[(y * W + x) * 4 + 3] = 255;

  it("sin cerrar huecos se escapa fuera", () => {
    expect(floodFillClosed(art, W, W, 15, 15, 10, null, 0, 0).mask[0]).toBe(1);
  });
  it("cerrando huecos se queda dentro y llega hasta la línea", () => {
    const { mask } = floodFillClosed(art, W, W, 15, 15, 10, null, 4, 0);
    expect(mask[0]).toBe(0);
    expect(mask[6 * W + 6]).toBe(1);
    expect(mask[15 * W + 23]).toBe(1);
  });
  it("puede meterse bajo el borde de la línea", () => {
    expect(floodFillClosed(art, W, W, 15, 15, 10, null, 4, 1).mask[15 * W + 24]).toBe(1);
  });
});
