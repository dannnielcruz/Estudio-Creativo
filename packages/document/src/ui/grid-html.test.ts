import { describe, expect, it } from "vitest";
import { addNode, addResponsiveVariant, baseScreens, createUiData, cssDecls, findLayout, layoutRoot, newUiNode, screenToHtml, setResponsive, siteFiles, updateNode, variantsOf, addInteraction, type AutoLayout, type UiData } from "../index";

const AL = (p: Partial<AutoLayout> = {}): AutoLayout => ({ dir: "column", gap: 0, padT: 0, padR: 0, padB: 0, padL: 0, primary: "start", counter: "start", ...p });
function grid(cols: number, kids: Parameters<typeof newUiNode>[1][], layout: Partial<AutoLayout> = {}, frame: Parameters<typeof newUiNode>[1] = {}) {
  let ui = createUiData(); const f = newUiNode("frame", { name: "Inicio", w: 400, h: 300, layout: AL({ grid: { cols }, ...layout }), ...frame }); ui = addNode(ui, f, null);
  const ids = kids.map((k) => { const n = newUiNode("rect", { w: 50, h: 40, ...k }); ui = addNode(ui, n, f.id); return n.id; });
  return { ui, f: f.id, ids };
}

describe("cuadrícula CSS", () => {
  it("reparte en columnas iguales y filas con espacio", () => {
    const { ui, f, ids } = grid(3, Array.from({ length: 5 }, () => ({ sizeW: "fill" as const })), { gap: 10, counterGap: 20, padL: 5, padR: 5, padT: 5 });
    const l = layoutRoot(ui, f)!; const p = ids.map((i) => findLayout(l, i)!);
    expect(p[0].w).toBeCloseTo((390 - 20) / 3); expect([p[0].x, p[0].y]).toEqual([5, 5]);
    expect(p[3].y).toBe(5 + 40 + 20); expect(p[3].x).toBe(5);
    expect(p[1].x).toBeCloseTo(5 + p[0].w + 10);
  });
  it("colSpan ocupa varias columnas y salta de fila si no cabe", () => {
    const { ui, f, ids } = grid(3, [{ sizeW: "fill", colSpan: 2 }, { sizeW: "fill", colSpan: 2 }, { sizeW: "fill" }], { gap: 0 });
    const l = layoutRoot(ui, f)!; const p = ids.map((i) => findLayout(l, i)!);
    expect(p[0].w).toBeCloseTo(400 * 2 / 3); expect(p[1].y).toBe(40); expect(p[1].x).toBe(0); expect(p[2].y).toBe(40); expect(p[2].x).toBeCloseTo(400 * 2 / 3);
  });
  it("alineación centra los hijos fijos dentro de su celda", () => {
    const { ui, f, ids } = grid(2, [{ w: 100 }], { primary: "center" });
    expect(findLayout(layoutRoot(ui, f)!, ids[0])!.x).toBe(50);
  });
  it("exporta display:grid y span", () => {
    const { ui, f } = grid(4, [{ sizeW: "fill", colSpan: 2 }], { gap: 8, counterGap: 16 });
    const l = layoutRoot(ui, f)!; const d = Object.fromEntries(cssDecls(l, null));
    expect(d["display"]).toBe("grid"); expect(d["grid-template-columns"]).toBe("repeat(4, minmax(0, 1fr))"); expect(d["gap"]).toBe("16px 8px");
    expect(Object.fromEntries(cssDecls(l.children[0], l))["grid-column"]).toBe("span 2");
  });
});

describe("HTML y puntos de interrupción", () => {
  const base = () => {
    let { ui, f } = grid(1, [{ sizeW: "fill" }, { sizeW: "fill" }, { sizeW: "fill" }], { gap: 12 });
    ui = updateNode(ui, f, { sizeW: "fixed", w: 360 });
    return { ui, f };
  };
  it("página completa con estilos, grid y sin errores de marcado", () => {
    const { ui, f } = base(); const html = screenToHtml(ui, f)!;
    expect(html).toContain("<!doctype html>"); expect(html).toContain("display: grid"); expect(html).toContain('<main class="inicio">'); expect(html).toContain("width: 100%");
    expect((html.match(/<div class=/g) ?? []).length).toBe(3);
  });
  it("la variante responsiva solo emite lo que cambia dentro de @media", () => {
    const { ui, f } = base();
    const r = addResponsiveVariant(ui, f, 1024)!; expect(r.id).toBeTruthy();
    const u2 = updateNodeLayout(r.ui, r.id!, 3);
    expect(variantsOf(u2, f)).toHaveLength(1); expect(baseScreens(u2)).toHaveLength(1);
    const html = screenToHtml(u2, f)!;
    expect(html).toContain("@media (min-width: 1024px)"); expect(html).toMatch(/@media[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/s);
    expect(html.split("@media")[0]).toContain("repeat(1, minmax(0, 1fr))");
  });
  it("no se puede apuntar una variante a sí misma ni a otra variante", () => {
    const { ui, f } = base(); const r = addResponsiveVariant(ui, f, 800)!;
    expect(setResponsive(r.ui, f, f)).toBe(r.ui); expect(setResponsive(r.ui, f, r.id!)).toBe(r.ui);
    expect(setResponsive(r.ui, r.id!, null).nodes[r.id!].responsive).toBeUndefined();
  });
  it("sitio estático: index, enlaces del prototipo y sin variantes como páginas", () => {
    let ui = createUiData(); const a = newUiNode("frame", { name: "Inicio", w: 300, h: 200, flowStart: true }); const b = newUiNode("frame", { name: "Contacto", x: 400, w: 300, h: 200 });
    ui = addNode(ui, a, null); ui = addNode(ui, b, null);
    const btn = newUiNode("rect", { name: "Botón", w: 80, h: 30 }); ui = addNode(ui, btn, a.id);
    ui = addInteraction(ui, btn.id, { trigger: "click", action: "navigate", target: b.id }).ui;
    const files = siteFiles(ui); expect(files.map((x) => x.path).sort()).toEqual(["contacto.html", "index.html"]);
    expect(files.find((x) => x.path === "index.html")!.data).toContain('data-href="contacto.html"');
  });
});

function updateNodeLayout(ui: UiData, id: string, cols: number): UiData {
  return updateNode(ui, id, { layout: { ...ui.nodes[id].layout!, grid: { cols } } });
}
