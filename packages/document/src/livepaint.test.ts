import { describe, expect, it } from "vitest";
import { createDocument, addLayer } from "./document";
import { newPathLayer, transformLayers, defaultMesh, meshQuads, resizeMesh, meshColorAt, isGradient } from "./vector";
import { rectPath, linePath, boundsOf, anchor } from "./path";
import { paintRegion, syncLivePaint, planarCycles, faceAt } from "./livepaint";
import { setEnvelope, removeEnvelope, envelopeOf, defaultWarp, meshWarp } from "./envelope";
import { validateDocument } from "./project/check";
import { paintDef } from "./paintsvg";
import type { PathLayer } from "./types";

const get = (d: ReturnType<typeof createDocument>, id: string) => d.layers.find((l) => l.id === id) as PathLayer;

describe("pintura interactiva", () => {
  const cross = () => {
    const square = newPathLayer({ subpaths: rectPath(100, 100), x: 0, y: 0 });
    const line = newPathLayer({ subpaths: linePath(0, 140), x: 50, y: -20 });
    return { square, line, doc: addLayer(addLayer(createDocument({ name: "x", width: 200, height: 200 }), square), line) };
  };
  it("una línea divide el cuadrado en dos recintos, y el relleno sigue a la línea", () => {
    const { doc, line } = cross();
    const r = paintRegion(doc, [], { x: 20, y: 50 }, "#ff0000");
    expect(boundsOf(get(r.doc, r.id!).subpaths).width).toBeCloseTo(50, 0);
    // el cuadrado queda como línea para no tapar el relleno
    expect(get(r.doc, r.doc.layers[1].id).fill).toBeNull();
    const moved = syncLivePaint({ ...r.doc, layers: r.doc.layers.map((l) => (l.id === line.id ? { ...l, x: 80 } : l)) });
    expect(boundsOf(get(moved, r.id!).subpaths).width).toBeCloseTo(80, 0);
    // el mismo recinto se recolorea, no se duplica
    const again = paintRegion(moved, [], { x: 20, y: 50 }, "#00ff00");
    expect(again.id).toBe(r.id);
    expect(get(again.doc, r.id!).fill).toBe("#00ff00");
  });
  it("fuera de los trazos no pinta y los huecos se respetan", () => {
    const { doc } = cross();
    expect(paintRegion(doc, [], { x: 180, y: 180 }, "#000000").id).toBeNull();
    const outer = newPathLayer({ subpaths: rectPath(100, 100) }), inner = newPathLayer({ subpaths: rectPath(20, 20), x: 40, y: 40 });
    const face = faceAt(planarCycles([outer, inner]), { x: 10, y: 10 })!;
    expect(face.holes).toHaveLength(1);
  });
});

describe("envolventes", () => {
  const base = () => {
    const a = newPathLayer({ subpaths: rectPath(200, 50), x: 10, y: 10 });
    return { a, doc: addLayer(createDocument({ name: "x", width: 400, height: 400 }), a) };
  };
  it("deforma, se puede cambiar y restaurar el original", () => {
    const { a, doc } = base();
    const d = setEnvelope(doc, [a.id], { ...defaultWarp(), type: "preset", preset: "arch", bend: 1, vertical: false });
    expect(boundsOf(get(d, a.id).subpaths).y).toBeCloseTo(-25, 0);
    expect(envelopeOf(get(d, a.id))).not.toBeNull();
    const d2 = setEnvelope(d, [a.id], { type: "preset", preset: "arch", bend: 0, vertical: false });
    expect(boundsOf(get(d2, a.id).subpaths).y).toBeCloseTo(0, 3);
    const back = get(removeEnvelope(d, [a.id], true), a.id);
    expect(back.subpaths).toEqual(a.subpaths);
    expect(back.envelope).toBeUndefined();
  });
  it("una malla regular no cambia la forma y sobrevive a escalar", () => {
    const { a, doc } = base();
    const d = setEnvelope(doc, [a.id], meshWarp(3, 2));
    const b = boundsOf(get(d, a.id).subpaths);
    expect([b.width, b.height]).toEqual([expect.closeTo(200, 3), expect.closeTo(50, 3)]);
    const scaled = transformLayers(d, [a.id], [2, 0, 0, 2, 0, 0]);
    expect(envelopeOf(get(scaled, a.id))).not.toBeNull();
  });
  it("editar un nodo la invalida", () => {
    const { a, doc } = base();
    const d = setEnvelope(doc, [a.id], defaultWarp());
    const l = get(d, a.id);
    expect(envelopeOf({ ...l, subpaths: [{ closed: false, nodes: [anchor(0, 0), anchor(1, 1)] }] })).toBeNull();
  });
  it("se guarda y se vuelve a leer, con malla de degradado", () => {
    const { a, doc } = base();
    let d = setEnvelope(doc, [a.id], meshWarp(2, 2));
    d = { ...d, layers: d.layers.map((l) => ({ ...(l as PathLayer), fill: defaultMesh() })) };
    const read = validateDocument(JSON.parse(JSON.stringify(d)), 48);
    expect(read.layers[0]).toEqual(d.layers[0]);
  });
});

describe("malla de degradado", () => {
  it("interpola, se redivide y se exporta", () => {
    const m = defaultMesh("#000000");
    expect(meshColorAt(m, 0.5, 0.5)).toBe("#ff6bb5");
    expect(meshColorAt(resizeMesh(m, 4, 4), 0.5, 0.5)).toBe("#ff6bb5");
    expect(meshQuads(m, 4)).toHaveLength(64);
    expect(isGradient(m)).toBe(false);
    expect(paintDef(m, { x: 0, y: 0, width: 10, height: 10 }, "g")).toContain("<pattern");
  });
});
