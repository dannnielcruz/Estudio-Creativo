import { createDocument, newShapeLayer, newTextLayer } from "@estudio/document";
import { describe, expect, it } from "vitest";
import { summarizeProject } from "./index";

describe("resumen del proyecto para agentes", () => {
  it("describe las capas sin imágenes, rutas ni textos sin límite", () => {
    const doc = {
      ...createDocument({ name: "Prueba" }),
      assets: { img: { id: "img", mime: "image/png", src: "data:image/png;base64,AAAA", width: 1, height: 1 } },
      layers: [newShapeLayer({ id: "a", x: 0, y: 0 }), newTextLayer({ id: "t", x: 1, y: 2, text: "😀".repeat(600) })],
    };
    const summary = summarizeProject(doc, 3);
    expect(summary).toMatchObject({ revision: 3, totalLayers: 2, offset: 0 });
    expect([...summary.layers[1].text!]).toHaveLength(500);
    expect(summary.layers[1].textTruncated).toBe(true);
    expect(JSON.stringify(summary)).not.toContain("base64");
    expect(summarizeProject(doc, 3, 1).layers.map((l) => l.id)).toEqual(["t"]);
  });
});
