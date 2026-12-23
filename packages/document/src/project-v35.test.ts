import { describe, expect, it } from "vitest";
import {
  FILE_VERSION, addAsset, createDocument, addLayer, addMedia, createSymbol, getVideo, makeAdjustments, newAsset, newMediaClip, newPathLayer,
  newRasterLayer, openProject, placeClip, setPhotoMeta, updateLayer, updateVideo, writeProjectPackage, insertInstance,
  type MediaItem, type RasterLayer, type StudioDocument,
} from "./index";

const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const MP4 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 1, 2, 3]);
const item: MediaItem = { id: "m1", kind: "video", name: "m1.mp4", mime: "video/mp4", duration: 4, width: 1280, height: 720, hasAudio: true, size: 5 };

/** Documento con datos de RAW (lente), catálogo, símbolos y estabilización: lo añadido por #106 al formato v35. */
function rich(d: StudioDocument): StudioDocument {
  const raster = d.layers.find((l) => l.kind === "raster") as RasterLayer;
  d = updateLayer<RasterLayer>(d, raster.id, { adjustments: makeAdjustments({ lensDistortion: 20, lensCa: 12, lensVignette: -15, exposure: 0.5 }) });
  d = setPhotoMeta(d, [raster.id], { rating: 4, flag: "pick", label: "red", addTags: ["raw", "boda"] });
  d = addLayer(d, newPathLayer({ x: 3, y: 3, subpaths: [{ closed: true, nodes: [{ x: 0, y: 0, inX: 0, inY: 0, outX: 5, outY: 0 }, { x: 10, y: 10, inX: 0, inY: 0, outX: 0, outY: 0 }, { x: 0, y: 10, inX: 0, inY: 0, outX: 0, outY: 0 }] }] }));
  const path = d.layers.filter((l) => l.kind === "path").at(-1)!;
  const s = createSymbol(d, [path.id], "Icono");
  d = insertInstance(s.doc, s.symbolId!, 40, 40).doc;
  d = updateVideo(d, (v) => addMedia(v, item));
  const v = getVideo(d);
  const clip = newMediaClip(item, 0, { stabilize: { track: { t0: 0, step: 0.1, x: [0, 0.01, -0.02, 0.005], y: [0, -0.01, 0.02, 0] }, smooth: 70, crop: true } });
  d = updateVideo(d, (vv) => placeClip(vv, v.tracks[0].id, clip));
  return d;
}

describe("ida y vuelta .estudio v35 (RAW/lente, catálogo, símbolos, estabilización)", () => {
  it("guarda, abre y conserva todo", async () => {
    let d = createDocument({ name: "Rico", width: 400, height: 300 });
    const a = newAsset(`data:image/png;base64,${PNG_B64}`, 1, 1, "image/png");
    d = addAsset(d, a);
    d = addLayer(d, newRasterLayer(d, "Foto RAW", a.id));
    const src = rich(d);
    expect(FILE_VERSION).toBeGreaterThanOrEqual(35);
    const { bytes } = await writeProjectPackage(src, { media: { m1: MP4 } });
    const back = await openProject(bytes);
    const norm = (x: StudioDocument) => JSON.parse(JSON.stringify(x));
    const a1 = norm(src), b1 = norm(back.doc);
    expect(b1.symbols).toEqual(a1.symbols);
    expect(Object.keys(b1.symbols ?? {}).length + (Array.isArray(b1.symbols) ? b1.symbols.length : 0)).toBeGreaterThan(0);
    const r0 = a1.layers.find((l: any) => l.kind === "raster"), r1 = b1.layers.find((l: any) => l.kind === "raster");
    expect(r1.adjustments).toEqual(r0.adjustments);
    expect(r1.adjustments.lensDistortion).toBe(20);
    expect(r1.meta).toEqual(r0.meta);
    expect(r1.meta.tags).toContain("boda");
    expect(b1.layers.filter((l: any) => l.symbol).length).toBeGreaterThan(0);
    expect(b1.layers.map((l: any) => [l.kind, l.groupId ? 1 : 0, l.symbol?.id ? 1 : 0])).toEqual(a1.layers.map((l: any) => [l.kind, l.groupId ? 1 : 0, l.symbol?.id ? 1 : 0]));
    const c0 = getVideo(src).tracks[0].clips[0], c1 = getVideo(back.doc).tracks[0].clips[0];
    expect(c1.stabilize).toEqual(c0.stabilize);
    expect(c1.stabilize?.track.x).toEqual([0, 0.01, -0.02, 0.005]);
    // segunda vuelta: estable
    const again = await openProject((await writeProjectPackage(back.doc, { media: { m1: MP4 } })).bytes);
    expect(norm(again.doc)).toEqual(b1);
  });
});
