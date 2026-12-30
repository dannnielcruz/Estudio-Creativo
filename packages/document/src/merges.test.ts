import { describe, expect, it } from "vitest";
import { cleanMerges, mergeCells, splitCell, tableLayers, type TableSpec } from "./content/book";

const table = (): TableSpec => ({
  id: "t", name: "T", artboardId: "a", x: 0, y: 0, colW: [100, 100, 100], rowH: 40, header: false, zebra: false,
  cells: [["a", "b", "c"], ["d", "e", "f"], ["g", "h", "i"]],
  fontFamily: "Inter", fontSize: 14, headerFill: "#000000", headerColor: "#ffffff", bodyColor: "#000000", line: "#000000", zebraFill: "#eeeeee",
});

describe("celdas combinadas", () => {
  it("combina, junta el texto y la capa ocupa todo el hueco", () => {
    const t = mergeCells(mergeCells(table(), 0, 0, "right"), 0, 0, "down");
    expect(t.merges).toEqual([{ r: 0, c: 0, rs: 2, cs: 2 }]);
    expect(t.cells[0][0]).toBe("a b d e");
    expect(t.cells[1][1]).toBe("");
    const shapes = tableLayers(t).filter((l) => l.kind === "shape");
    expect(shapes).toHaveLength(6);
    expect(shapes[0]).toMatchObject({ width: 200, height: 80 });
    expect(shapes[1]).toMatchObject({ x: 200, width: 100 });
  });
  it("al crecer absorbe la combinación que toca", () => {
    let t = mergeCells(table(), 0, 1, "down");
    t = mergeCells(t, 0, 0, "right");
    expect(t.merges).toEqual([{ r: 0, c: 0, rs: 2, cs: 2 }]);
  });
  it("no sale de la tabla, se puede separar y se descartan las que no caben", () => {
    expect(mergeCells(table(), 0, 2, "right")).toEqual(table());
    expect(splitCell(mergeCells(table(), 0, 0, "right"), 0, 1).merges).toBeUndefined();
    expect(cleanMerges([{ r: 0, c: 0, rs: 1, cs: 2 }, { r: 0, c: 1, rs: 2, cs: 1 }, { r: 2, c: 2, rs: 2, cs: 1 }], 3, 3)).toEqual([{ r: 0, c: 0, rs: 1, cs: 2 }]);
  });
});
