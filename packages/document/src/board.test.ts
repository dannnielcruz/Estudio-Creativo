import { describe, expect, it } from "vitest";
import { createDocument } from "./index";
import { addItem, boardBounds, boardItems, boardLines, boardSvg, linkPoints, moveItems, newBox, removeItems, sanitizeBoard, type BoardLink } from "./board";

describe("pizarra", () => {
  const a = newBox("note", 0, 0, "#fde68a"), b = newBox("rect", 400, 0, "#bfdbfe");
  const link: BoardLink = { id: "l1", type: "link", from: { id: a.id }, to: { id: b.id }, color: "#111111" };
  const doc = [a, b, link].reduce((d, i) => addItem(d, i), createDocument());

  it("el conector va de borde a borde y sigue a lo que une", () => {
    const p = linkPoints(boardItems(doc), link);
    expect(p.a.x).toBe(200);
    expect(p.b.x).toBe(400);
    const moved = moveItems(doc, [b.id], 0, 500);
    expect(linkPoints(boardItems(moved), link).b.y).toBeGreaterThan(400);
  });
  it("borrar un elemento se lleva sus conectores", () => {
    expect(boardItems(removeItems(doc, [b.id])).map((i) => i.id)).toEqual([a.id]);
  });
  it("exporta un SVG con los textos escapados", () => {
    const d = addItem(doc, { ...newBox("text", 0, 300, "#111111"), text: "a < b" });
    const out = boardSvg(boardItems(d))!;
    expect(out.svg).toContain("a &lt; b");
    expect(boardBounds(boardItems(d))!.w).toBe(580);
    expect(boardSvg([])).toBeNull();
  });
  it("parte las líneas largas y valida lo que se abre", () => {
    expect(boardLines("uno dos tres", 40).length).toBeGreaterThan(1);
    const s = sanitizeBoard({ items: [a, { ...a }, { id: "x", type: "cubo" }, { ...link, color: "url(x)" }] })!;
    expect(s.items.map((i) => i.type)).toEqual(["note", "link"]);
    expect((s.items[1] as BoardLink).color).toBe("#111111");
    expect(sanitizeBoard(null)).toBeUndefined();
  });
});
