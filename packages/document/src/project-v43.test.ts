import { describe, expect, it } from "vitest";
import { unzipSync } from "fflate";
import {
  FILE_VERSION, addAsset, addLayer, createDocument, makeAdjustments, newAsset, newRasterLayer, openProject, writeProjectPackage,
  createUiData, addNode, defaultShape, newUiNode,
} from "./index";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("formato v43", () => {
  it("guarda y abre los ajustes de color nuevos y las formas de UI", async () => {
    let d = createDocument({ name: "v43", width: 100, height: 100 });
    const a = newAsset(PNG, 1, 1, "image/png");
    d = addAsset(d, a);
    const adjustments = makeAdjustments({
      levels: { black: 10, white: 240, gamma: 1.2, outBlack: 0, outWhite: 255 },
      gradientMap: { from: "#000000", to: "#ffffff" },
      selective: { ranges: { reds: [10, 0, 0, 5] } },
      replaceColor: { from: "#ff0000", fuzziness: 40, h: 30, s: 0, l: 0 },
    });
    d = addLayer(d, { ...newRasterLayer(d, "Ajuste", a.id), adjustments });
    const star = newUiNode("rect", { shape: defaultShape("star"), corners: [1, 2, 3, 4] });
    d = { ...d, ui: addNode(createUiData(), star, null) };
    const { bytes } = await writeProjectPackage(d);
    expect(JSON.parse(new TextDecoder().decode(unzipSync(bytes)["manifest.json"])).version).toBe(FILE_VERSION);
    expect(FILE_VERSION).toBeGreaterThanOrEqual(43);
    const back = (await openProject(bytes)).doc;
    expect((back.layers[0] as { adjustments?: unknown }).adjustments).toEqual(adjustments);
    const node = Object.values(back.ui!.nodes)[0];
    expect(node.shape).toEqual(star.shape);
    expect(node.corners).toEqual([1, 2, 3, 4]);
  });
});
