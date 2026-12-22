import { describe, expect, it } from "vitest";
import { addLayer, createDocument } from "./document";
import { rectPath } from "./path";
import { createSymbol, deleteSymbol, detachSymbolInstance, geomBox, getSymbol, insertInstance, instanceGroups, instanceLayers, redefineSymbol, symbolsOf } from "./symbols";
import { newPathLayer, scaleAbout, transformLayers } from "./vector";
import { parseDocument, serializeDocument } from "./serialize";
import { FILE_VERSION } from "./serialize";
import type { PathLayer } from "./types";

const base = () => addLayer(createDocument({ name: "t", width: 400, height: 400, background: null }), newPathLayer({ subpaths: rectPath(40, 20), x: 100, y: 50, fill: "#ff0000", name: "A" }), null);

describe("símbolos", () => {
  it("crea el símbolo y la selección pasa a ser su instancia", () => {
    const d0 = base(); const id = d0.layers[0].id;
    const r = createSymbol(d0, [id], "Botón");
    expect(r.symbolId).toBeTruthy();
    const def = getSymbol(r.doc, r.symbolId!)!;
    expect(def.name).toBe("Botón"); expect(def.width).toBeCloseTo(40); expect(def.height).toBeCloseTo(20);
    expect(def.layers[0].x).toBeCloseTo(0);
    expect(instanceLayers(r.doc, r.groupId!)).toHaveLength(1);
    expect(r.doc.layers).toHaveLength(1);
  });
  it("inserta instancias donde se pide", () => {
    expect(createSymbol(base(), ["no-existe"], "x").symbolId).toBeNull();
    const d0 = base(); const c = createSymbol(d0, [d0.layers[0].id]);
    const ins = insertInstance(c.doc, c.symbolId!, 200, 300);
    expect(ins.doc.layers).toHaveLength(2);
    const l = ins.doc.layers.at(-1) as PathLayer;
    expect(geomBox([l]).x).toBeCloseTo(200); expect(geomBox([l]).y).toBeCloseTo(300);
    expect(instanceGroups(ins.doc, c.symbolId!)).toHaveLength(2);
  });
  it("redefinir actualiza las demás instancias conservando posición y escala", () => {
    const d0 = base(); const c = createSymbol(d0, [d0.layers[0].id]);
    let d = insertInstance(c.doc, c.symbolId!, 200, 300).doc;
    const second = d.layers.at(-1)!.id;
    d = transformLayers(d, [second], scaleAbout(2, 2, 200, 300)); // la segunda instancia al doble
    // cambia el dibujo de la primera: más alta y azul
    d = { ...d, layers: d.layers.map((l) => (l.id === c.doc.layers[0].id ? ({ ...l, subpaths: rectPath(40, 60), fill: "#0000ff" } as PathLayer) : l)) };
    const r = redefineSymbol(d, c.groupId!);
    expect(r.updated).toBe(1);
    const g2 = instanceGroups(r.doc, c.symbolId!).find((g) => g !== c.groupId)!;
    const ls = instanceLayers(r.doc, g2); const b = geomBox(ls);
    expect(b.x).toBeCloseTo(200); expect(b.y).toBeCloseTo(300);
    expect(b.width).toBeCloseTo(80); expect(b.height).toBeCloseTo(120); // 2× del nuevo maestro 40×60
    expect(ls[0].fill).toBe("#0000ff");
    // la primera no cambió de sitio
    expect(geomBox(instanceLayers(r.doc, c.groupId!)).x).toBeCloseTo(100);
    // volver a redefinir sin cambios no mueve nada
    const again = redefineSymbol(r.doc, c.groupId!);
    expect(geomBox(instanceLayers(again.doc, g2)).width).toBeCloseTo(80);
  });
  it("mantiene el orden de pila al regenerar", () => {
    const d0 = base(); const c = createSymbol(d0, [d0.layers[0].id]);
    let d = insertInstance(c.doc, c.symbolId!, 10, 10).doc;
    d = addLayer(d, newPathLayer({ subpaths: rectPath(5, 5), name: "Encima" }), null);
    const before = d.layers.map((l) => l.name);
    const r = redefineSymbol(d, c.groupId!);
    expect(r.doc.layers.map((l) => l.name)).toEqual(before);
  });
  it("separar y borrar dejan dibujo normal", () => {
    const d0 = base(); const c = createSymbol(d0, [d0.layers[0].id]);
    const det = detachSymbolInstance(c.doc, c.groupId!);
    expect(instanceGroups(det, c.symbolId!)).toHaveLength(0);
    const del = deleteSymbol(c.doc, c.symbolId!);
    expect(symbolsOf(del)).toHaveLength(0); expect(del.symbols).toBeUndefined();
    expect((del.layers[0] as PathLayer).symbol).toBeUndefined();
    expect(del.layers).toHaveLength(1);
  });
  it("se guarda y se abre", () => {
    const d0 = base(); const c = createSymbol(d0, [d0.layers[0].id], "Icono");
    const text = serializeDocument(c.doc);
    const back = parseDocument(text);
    expect(back.symbols?.[0].name).toBe("Icono");
    expect((back.layers[0] as PathLayer).symbol?.id).toBe(c.symbolId);
    expect(FILE_VERSION).toBeGreaterThanOrEqual(35);
  });
});

describe("el pincel de arte sobrevive a guardar y abrir", () => {
  it("conserva brush", () => {
    const d0 = addLayer(createDocument({ name: "t", width: 100, height: 100, background: null }), newPathLayer({ subpaths: rectPath(40, 20), brush: { shape: "star", size: 9, spacing: 120, scatter: 3, sizeJitter: 10, rotateJitter: 20, follow: false, taper: "end", seed: 7 } }), null);
    const back = parseDocument(serializeDocument(d0));
    expect((back.layers[0] as PathLayer).brush?.shape).toBe("star");
    expect((back.layers[0] as PathLayer).brush?.follow).toBe(false);
  });
});
