import { describe, expect, it } from "vitest";
import { addAsset, addLayer, createDocument, newAsset, newRasterLayer } from "./document";
import { createGroup } from "./groups";
import { extractLayers, insertLayers, remapPackage } from "./transfer";

describe("copiar capas entre proyectos", () => {
  it("lleva medios y grupo con ids nuevos y no toca el origen", () => {
    let a = createDocument({ name: "A", width: 100, height: 100, background: null });
    const asset = newAsset("data:image/png;base64,AAAA", 10, 10, "image/png");
    a = addAsset(a, asset);
    const l1 = newRasterLayer(a, "uno", asset.id);
    a = addLayer(a, l1, null);
    const l2 = newRasterLayer(a, "dos");
    a = addLayer(a, l2, null);
    a = createGroup(a, [l1.id, l2.id]).doc;
    const pkg = remapPackage(extractLayers(a, [l1.id, l2.id]));
    const b0 = createDocument({ name: "B", width: 50, height: 50, background: null });
    const b = insertLayers(b0, pkg);
    expect(b.layers).toHaveLength(2);
    expect(b.layers.map((l) => l.id)).not.toContain(l1.id);
    const copy = b.layers[0] as any;
    expect(copy.assetId).not.toBe(asset.id);
    expect(b.assets[copy.assetId].src).toBe(asset.src);
    expect(b.groups).toHaveLength(1);
    expect(b.layers[0].groupId).toBe(b.groups![0].id);
    expect(b.layers[0].groupId).not.toBe(a.layers[0].groupId);
    expect(a.layers).toHaveLength(2);
  });
});
