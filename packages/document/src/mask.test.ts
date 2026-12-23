import { describe, expect, it } from "vitest";
import { unzipSync, zipSync, type Zippable } from "fflate";
import {
  FILE_VERSION, InvalidFileError, addAsset, addLayer, createDocument, newAsset, newRasterLayer, openProject, pruneAssets,
  resizeImage, updateLayer, writeProjectPackage, layerAssetIds, type StudioDocument,
} from "./index";

const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const png = () => newAsset(`data:image/png;base64,${PNG_B64}`, 1, 1, "image/png");
const enc = new TextEncoder();

function withMask(): { doc: StudioDocument; maskId: string; layerId: string } {
  let d = createDocument({ width: 400, height: 200 });
  const img = png(), mk = png();
  d = addAsset(addAsset(d, img), mk);
  const l = newRasterLayer(d, "Foto", img.id);
  d = addLayer(d, l);
  d = updateLayer(d, l.id, { mask: { assetId: mk.id, x: 0, y: 0, width: 400, height: 200, outside: 0, enabled: true } });
  d = addLayer(d, { ...newRasterLayer(d, "Detalle", img.id), clip: true });
  return { doc: d, maskId: mk.id, layerId: l.id };
}
const tamper = (bytes: Uint8Array, fn: (f: Record<string, Uint8Array>) => void) => {
  const f = unzipSync(bytes); fn(f);
  const z: Zippable = {}; for (const [k, v] of Object.entries(f)) z[k] = [v, { level: 0 }];
  return zipSync(z);
};
const editJson = (f: Record<string, Uint8Array>, path: string, fn: (j: any) => void) => { const j = JSON.parse(new TextDecoder().decode(f[path])); fn(j); f[path] = enc.encode(JSON.stringify(j)); };

describe("máscaras de capa y recorte", () => {
  it("la máscara cuenta como asset de la capa y pruneAssets la conserva", () => {
    const { doc, maskId } = withMask();
    expect(layerAssetIds(doc.layers[0])).toContain(maskId);
    expect(Object.keys(pruneAssets(doc).assets)).toContain(maskId);
    const quitada = updateLayer(doc, doc.layers[0].id, { mask: undefined });
    expect(Object.keys(pruneAssets(quitada).assets)).not.toContain(maskId);
  });

  it("ida y vuelta por el paquete conserva mask y clip", async () => {
    const { doc, maskId } = withMask();
    const back = await openProject((await writeProjectPackage(doc)).bytes);
    expect(back.doc.layers[0].mask).toEqual({ assetId: maskId, x: 0, y: 0, width: 400, height: 200, outside: 0, enabled: true });
    expect(back.doc.layers[1].clip).toBe(true);
    expect(back.doc.layers[0].clip).toBeUndefined();
  });

  it("una máscara sin su imagen se rechaza como dañada", async () => {
    const { doc, maskId } = withMask();
    const bytes = tamper((await writeProjectPackage(doc)).bytes, (f) => editJson(f, "document.json", (j) => { j.layers[0].mask.assetId = "no_existe"; }));
    await expect(openProject(bytes)).rejects.toBeInstanceOf(InvalidFileError);
    expect(maskId).toBeTruthy();
  });

  it("un paquete v5 (sin máscaras) se abre, avisa de la migración y se guarda en la versión actual", async () => {
    const { doc } = withMask();
    const plain = updateLayer(doc, doc.layers[0].id, { mask: undefined });
    const v5 = tamper((await writeProjectPackage(plain)).bytes, (f) => editJson(f, "manifest.json", (m) => { m.version = 5; }));
    const o = await openProject(v5);
    expect(o.migratedFrom).toBe(5); expect(o.readOnly).toBeNull();
    const m = JSON.parse(new TextDecoder().decode(unzipSync((await writeProjectPackage(o.doc)).bytes)["manifest.json"]));
    expect(m.version).toBe(FILE_VERSION);
    expect(FILE_VERSION).toBeGreaterThanOrEqual(36);
  });

  it("la máscara escala con la capa al cambiar el tamaño de imagen", () => {
    const { doc } = withMask();
    const r = resizeImage(doc, 800, 400);
    expect(r.layers[0].mask).toMatchObject({ width: 800, height: 400 });
  });
});
