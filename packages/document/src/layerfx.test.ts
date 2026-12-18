import { describe, expect, it } from "vitest";
import { unzipSync, zipSync, type Zippable } from "fflate";
import { InvalidFileError, addAsset, addLayer, createDocument, hasFx, newAsset, newRasterLayer, openProject, updateLayer, withFx, writeProjectPackage } from "./index";

const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const enc = new TextEncoder();
const edit = (bytes: Uint8Array, fn: (j: any) => void, path = "document.json") => {
  const f = unzipSync(bytes); const j = JSON.parse(new TextDecoder().decode(f[path])); fn(j); f[path] = enc.encode(JSON.stringify(j));
  const z: Zippable = {}; for (const [k, v] of Object.entries(f)) z[k] = [v, { level: 0 }];
  return zipSync(z);
};

function base() {
  let d = createDocument({ width: 100, height: 100 });
  const a = newAsset(`data:image/png;base64,${PNG_B64}`, 1, 1, "image/png"); d = addAsset(d, a);
  const l = newRasterLayer(d, "Foto", a.id); d = addLayer(d, l);
  return { d, id: l.id };
}

describe("estilos de capa", () => {
  it("withFx crea con valores por defecto, parchea y quita", () => {
    let fx = withFx(undefined, "shadow", { blur: 30 });
    expect(fx?.shadow).toMatchObject({ enabled: true, blur: 30, dx: 8 });
    fx = withFx(fx, "stroke", { width: 10 });
    expect(Object.keys(fx!)).toEqual(["shadow", "stroke"]);
    fx = withFx(fx, "shadow", null); fx = withFx(fx, "stroke", null);
    expect(fx).toBeUndefined();
  });
  it("hasFx solo cuenta efectos activos", () => {
    expect(hasFx({})).toBe(false);
    expect(hasFx({ fx: withFx(undefined, "glow", { enabled: false }) })).toBe(false);
    expect(hasFx({ fx: withFx(undefined, "glow", {}) })).toBe(true);
  });
  it("sobrevive a guardar y reabrir; un archivo v6 sin fx se abre y migra", async () => {
    const { d, id } = base();
    const doc = updateLayer(d, id, { fx: withFx(withFx(undefined, "shadow", { blur: 20 }), "stroke", { position: "inside" }) });
    const o = await openProject((await writeProjectPackage(doc)).bytes);
    expect(o.doc.layers[0].fx?.shadow?.blur).toBe(20);
    expect(o.doc.layers[0].fx?.stroke?.position).toBe("inside");
    const v6 = edit((await writeProjectPackage(base().d)).bytes, (m) => { m.version = 6; }, "manifest.json");
    const m = await openProject(v6);
    expect(m.migratedFrom).toBe(6); expect(m.doc.layers[0].fx).toBeUndefined();
  });
  it("un color inválido es archivo dañado", async () => {
    const { d, id } = base();
    const doc = updateLayer(d, id, { fx: withFx(undefined, "shadow", {}) });
    const bad = edit((await writeProjectPackage(doc)).bytes, (j) => { j.layers[0].fx.shadow.color = "rojo"; });
    await expect(openProject(bad)).rejects.toBeInstanceOf(InvalidFileError);
  });
});

describe("SVG con estilos y recorte", () => {
  it("exporta sombra, brillo y trazo como filtro y el recorte como clipPath", async () => {
    const { exportSvg, createDocument, addLayer, newPathLayer, ellipsePath, rectPath } = await import("./index");
    let d = createDocument({ width: 400, height: 300, background: null });
    const base = newPathLayer({ x: 10, y: 10, subpaths: ellipsePath(100, 80), fill: "#ff0000", fx: { shadow: { enabled: true, color: "#000000", opacity: 0.5, dx: 4, dy: 4, blur: 8 }, glow: { enabled: true, color: "#ffd24a", opacity: 0.8, size: 10 }, stroke: { enabled: true, color: "#ffffff", opacity: 1, width: 3, position: "inside" } } });
    const top = newPathLayer({ x: 0, y: 0, subpaths: rectPath(200, 50), fill: "#0000ff", clip: true });
    d = addLayer(addLayer(d, base, null), top, null);
    const svg = exportSvg(d);
    expect(svg).toMatch(/<filter id="fx1"[^>]*userSpaceOnUse/);
    expect(svg).toContain('stdDeviation="4"');
    expect(svg).toContain('operator="erode"');
    expect(svg).toMatch(/<clipPath id="cp\d+"><path/);
    expect(svg).toMatch(/<g clip-path="url\(#cp\d+\)">/);
    // Sin estilos ni recorte, el SVG no cambia de forma.
    const plain = exportSvg(addLayer(createDocument({ width: 10, height: 10 }), newPathLayer({ subpaths: rectPath(5, 5) }), null));
    expect(plain).not.toContain("<filter");
    expect(plain).not.toContain("clipPath");
  });
});
