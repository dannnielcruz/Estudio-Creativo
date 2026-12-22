import { describe, expect, it } from "vitest";
import {
  addBookPage, addMaster, addParagraphStyle, applyParagraphStyle, bookPages, createDocument, defaultParagraphStyles, encodePdfVector, masterOf, newTable, newTextLayer,
  openProject, pageNumber, paragraphStylesOf, parseTableText, pdfPages, removeBookPage, removeParagraphStyle, removeTable, styleFromLayer, tableLayers, tablesOf, tableSize,
  updateParagraphStyle, upsertTable, withMaster, writeProjectPackage, moveBookPage, addLayer, setPageMaster, setStartNumber,
} from "./index";

const mk = () => createDocument({ width: 600, height: 800, name: "Libro" } as any);

describe("documento multipágina", () => {
  it("agrega, reordena y quita páginas", () => {
    let d = mk(); expect(bookPages(d)).toHaveLength(1);
    d = addBookPage(d).doc; d = addBookPage(d).doc;
    const ids = bookPages(d).map((a) => a.id); expect(ids).toHaveLength(3);
    d = moveBookPage(d, ids[2], 0); expect(bookPages(d).map((a) => a.id)[0]).toBe(ids[2]);
    d = removeBookPage(d, ids[2]); expect(bookPages(d)).toHaveLength(2);
    expect(removeBookPage(removeBookPage(d, bookPages(d)[0].id), bookPages(d)[1].id)).toBeDefined();
  });
  it("copiar una página duplica su contenido", () => {
    let d = mk(); d = addLayer(d, newTextLayer({ x: 10, y: 10, text: "Hola" }));
    const r = addBookPage(d, { copyOf: d.artboards[0].id });
    expect(r.doc.layers.filter((l) => l.kind === "text")).toHaveLength(2);
  });
  it("la maestra pone el número de página detrás y no cuenta como página", () => {
    let d = mk(); d = addBookPage(d).doc; d = addMaster(d).doc;
    expect(bookPages(d)).toHaveLength(2);
    const [p1, p2] = bookPages(d);
    expect(masterOf(d, p1.id)).not.toBeNull();
    d = setStartNumber(d, 5); expect(pageNumber(d, p2.id)).toBe(6);
    const w = withMaster(d, p2.id);
    const t = w.layers.find((l) => l.kind === "text" && l.text === "6");
    expect(t).toBeTruthy();
    expect(w.layers.indexOf(t!)).toBeLessThan(w.layers.findIndex((l) => l.id === d.layers[0].id) + w.layers.length); // detrás de las del documento
    d = setPageMaster(d, p2.id, null); expect(masterOf(d, p2.id)).toBeNull();
    expect(withMaster(d, p2.id)).toBe(d);
  });
  it("estilos de párrafo: aplicar, propagar y desvincular", () => {
    let d = mk(); d = addLayer(d, newTextLayer({ x: 0, y: 0, text: "A" })); const id = d.layers[0].id;
    for (const s of defaultParagraphStyles(d)) d = addParagraphStyle(d, s);
    const st = paragraphStylesOf(d)[0]; d = applyParagraphStyle(d, [id], st.id);
    expect((d.layers[0] as any).fontSize).toBe(48);
    d = updateParagraphStyle(d, st.id, { fontSize: 60 }); expect((d.layers[0] as any).fontSize).toBe(60);
    d = removeParagraphStyle(d, st.id); expect((d.layers[0] as any).styleId).toBeUndefined();
    const f = styleFromLayer(d, id, "Mío"); expect(f.style?.fontSize).toBe(60); expect((f.doc.layers[0] as any).styleId).toBe(f.style!.id);
  });
  it("tablas: crear, editar y quitar", () => {
    let d = mk(); const t = newTable(d, d.artboards[0].id, { rows: 3, cols: 2 });
    t.cells[1][0] = "Uno"; d = upsertTable(d, t);
    const n1 = d.layers.length; expect(n1).toBe(3 * 2 + 3); // 6 celdas + 2 encabezados + 1 texto
    t.cells[2][1] = "Dos"; d = upsertTable(d, t); expect(d.layers.length).toBe(n1 + 1); expect(tablesOf(d)).toHaveLength(1);
    expect(tableSize(t).height).toBe(120); expect(tableLayers(t).every((l) => l.groupId === t.id)).toBe(true);
    d = removeTable(d, t.id); expect(d.layers).toHaveLength(0); expect(tablesOf(d)).toHaveLength(0);
    expect(parseTableText("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("sobrevive a guardar y abrir", async () => {
    let d = mk(); d = addBookPage(d).doc; d = addMaster(d).doc; d = upsertTable(d, newTable(d, d.artboards[0].id));
    for (const s of defaultParagraphStyles(d)) d = addParagraphStyle(d, s);
    d = addLayer(d, newTextLayer({ x: 0, y: 0, text: "T" })); d = applyParagraphStyle(d, [d.layers[d.layers.length - 1].id], paragraphStylesOf(d)[0].id);
    d = addLayer(d, newTextLayer({ x: 0, y: 0, text: "Caja", boxWidth: 321 }));
    const back = (await openProject((await writeProjectPackage(d)).bytes)).doc;
    expect(bookPages(back)).toHaveLength(2); expect(paragraphStylesOf(back)).toHaveLength(4); expect(tablesOf(back)).toHaveLength(1);
    expect(masterOf(back, bookPages(back)[0].id)).not.toBeNull();
    expect((back.layers.at(-1) as any).boxWidth).toBe(321);
    expect((back.layers.find((l: any) => l.styleId) as any).styleId).toBe(paragraphStylesOf(back)[0].id);
  });
  it("PDF con varias páginas", async () => {
    let d = mk(); d = addBookPage(d).doc; d = addMaster(d).doc;
    const r = await encodePdfVector(d, { pages: pdfPages(d), deflate: async (b) => b, rasterize: async () => null });
    const txt = new TextDecoder("latin1").decode(r.bytes);
    expect(txt).toContain("/Count 2"); expect((txt.match(/\/Type \/Page /g) ?? []).length).toBe(2);
  });
});
