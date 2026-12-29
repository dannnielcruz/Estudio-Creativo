import { describe, expect, it } from "vitest";
import { addInteraction, addNode, createUiData, renameKeepingSmartPairs, findLayout, layoutRoot, mixPaint, newUiNode, renderSmartFrame, smartFrameAt, smartMatches } from "../index";

function two() {
  let ui = createUiData();
  const a = newUiNode("frame", { name: "A", w: 300, h: 200, fill: "#ffffff" }); const b = newUiNode("frame", { name: "B", x: 400, w: 300, h: 200, fill: "#000000" });
  ui = addNode(ui, a, null); ui = addNode(ui, b, null);
  const ca = newUiNode("rect", { name: "Caja", x: 0, y: 0, w: 100, h: 50, fill: "#ff0000", radius: 0 }); const cb = newUiNode("rect", { name: "Caja", x: 200, y: 100, w: 50, h: 50, fill: "#0000ff", radius: 20 });
  ui = addNode(ui, ca, a.id); ui = addNode(ui, cb, b.id);
  const only = newUiNode("rect", { name: "Solo origen", w: 10, h: 10 }); ui = addNode(ui, only, a.id);
  const nu = newUiNode("rect", { name: "Solo destino", w: 10, h: 10 }); ui = addNode(ui, nu, b.id);
  return { ui, a: a.id, b: b.id, ca: ca.id, cb: cb.id, only: only.id, nu: nu.id };
}
describe("Smart Animate", () => {
  it("casa capas por nombre y tipo", () => {
    const s = two(); const m = smartMatches(layoutRoot(s.ui, s.a)!, layoutRoot(s.ui, s.b)!);
    expect([...m.keys()]).toEqual([s.cb]); expect(m.get(s.cb)!.id).toBe(s.ca);
  });
  it("interpola posición, tamaño, color y radio; extremos exactos", () => {
    const s = two(); const A = layoutRoot(s.ui, s.a)!, B = layoutRoot(s.ui, s.b)!;
    const half = findLayout(smartFrameAt(A, B, 0.5), s.cb)!;
    expect([half.x, half.y, half.w, half.h]).toEqual([100, 50, 75, 50]);
    expect(half.node.radius).toBe(10); expect(half.node.fill).toBe("rgba(128,0,128,1)");
    const t0 = findLayout(smartFrameAt(A, B, 0), s.cb)!; expect([t0.x, t0.w]).toEqual([0, 100]);
    const t1 = findLayout(smartFrameAt(A, B, 1), s.cb)!; expect([t1.x, t1.w]).toEqual([200, 50]);
  });
  it("lo que no casa aparece y se desvanece", () => {
    const s = two(); const A = layoutRoot(s.ui, s.a)!, B = layoutRoot(s.ui, s.b)!;
    const f = smartFrameAt(A, B, 0.25);
    expect(findLayout(f, s.nu)!.node.opacity).toBeCloseTo(0.25);
    const out = f.children.find((c) => c.id === s.only)!; expect(out.node.opacity).toBeCloseTo(0.75);
  });
  it("genera SVG y mezcla colores", () => {
    const s = two(); const r = renderSmartFrame(s.ui, s.a, s.b, 0.5)!; expect(r.svg).toContain("<svg"); expect(r.width).toBe(300);
    expect(mixPaint("#000000", "#ffffff", 0.5)).toBe("rgba(128,128,128,1)"); expect(mixPaint("#000", { type: "linear" }, 0.2)).toBe("#000");
  });
});

describe("renombrar sin desemparejar la animación inteligente", () => {
  const linked = (type: "smart" | "dissolve") => {
    const s = two();
    return { ...s, ui: addInteraction(s.ui, s.ca, { target: s.b, transition: { type, duration: 300, easing: "ease" } }).ui };
  };
  const pairs = (ui: ReturnType<typeof two>["ui"], a: string, b: string) => smartMatches(layoutRoot(ui, a)!, layoutRoot(ui, b)!).size;

  it("renombra también la pareja, desde cualquiera de los dos lados", () => {
    for (const side of ["ca", "cb"] as const) {
      const s = linked("smart");
      const r = renameKeepingSmartPairs(s.ui, s[side], "Tarjeta");
      expect([r.ui.nodes[s.ca].name, r.ui.nodes[s.cb].name]).toEqual(["Tarjeta", "Tarjeta"]);
      expect([r.partners, r.repaired]).toEqual([1, false]);
      expect(pairs(r.ui, s.a, s.b)).toBe(1);
    }
  });
  it("sin transición inteligente solo cambia la capa elegida", () => {
    const s = linked("dissolve");
    const r = renameKeepingSmartPairs(s.ui, s.ca, "Tarjeta");
    expect([r.ui.nodes[s.ca].name, r.ui.nodes[s.cb].name, r.partners]).toEqual(["Tarjeta", "Caja", 0]);
  });
  it("avisa si el nombre nuevo ya lo usa otra capa y cambia las parejas", () => {
    const s = linked("smart");
    // En B ya hay una «Tarjeta» antes de la pareja: la animación casaría con ella.
    const nodes = { ...s.ui.nodes, [s.b]: { ...s.ui.nodes[s.b], children: [s.nu, s.cb] }, [s.nu]: { ...s.ui.nodes[s.nu], name: "Tarjeta" } };
    expect(renameKeepingSmartPairs({ ...s.ui, nodes }, s.ca, "Tarjeta").repaired).toBe(true);
  });
});
