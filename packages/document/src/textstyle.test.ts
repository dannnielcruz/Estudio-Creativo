import { describe, expect, it } from "vitest";
import { unzipSync, zipSync, type Zippable } from "fflate";
import { InvalidFileError, exportSvg, addLayer, createDocument, newTextLayer, openProject, writeProjectPackage } from "./index";

const edit = (bytes: Uint8Array, fn: (j: any) => void, path = "document.json") => {
  const f = unzipSync(bytes); const j = JSON.parse(new TextDecoder().decode(f[path])); fn(j); f[path] = new TextEncoder().encode(JSON.stringify(j));
  const z: Zippable = {}; for (const [k, v] of Object.entries(f)) z[k] = [v, { level: 0 }];
  return zipSync(z);
};
const docWith = (p: object = {}) => addLayer(createDocument({ width: 200, height: 100 }), newTextLayer({ x: 5, y: 5, text: "Hola", ...p }));

describe("tipografía avanzada del texto", () => {
  it("interlineado, espaciado, subrayado y giro sobreviven a guardar y reabrir", async () => {
    const o = await openProject((await writeProjectPackage(docWith({ lineHeight: 1.8, letterSpacing: 4, underline: true, rotation: 30 }))).bytes);
    expect(o.doc.layers[0]).toMatchObject({ lineHeight: 1.8, letterSpacing: 4, underline: true, rotation: 30 });
  });
  it("un archivo v7 sin esos campos se abre, migra y mantiene el aspecto por defecto", async () => {
    const v7 = edit((await writeProjectPackage(docWith())).bytes, (m) => { m.version = 7; }, "manifest.json");
    const o = await openProject(v7);
    expect(o.migratedFrom).toBe(7);
    expect((o.doc.layers[0] as any).lineHeight).toBeUndefined();
  });
  it("valores fuera de rango son archivo dañado", async () => {
    const bad = edit((await writeProjectPackage(docWith({ lineHeight: 2 }))).bytes, (j) => { j.layers[0].lineHeight = 99; });
    await expect(openProject(bad)).rejects.toBeInstanceOf(InvalidFileError);
  });
  it("el SVG exporta espaciado, subrayado, interlineado y giro", () => {
    const svg = exportSvg(docWith({ text: "a\nb", fontSize: 10, lineHeight: 2, letterSpacing: 3, underline: true, rotation: 45 }));
    expect(svg).toContain('letter-spacing="3"');
    expect(svg).toContain('text-decoration="underline"');
    expect(svg).toContain('dy="20"');
    expect(svg).toContain("rotate(45");
  });
});
