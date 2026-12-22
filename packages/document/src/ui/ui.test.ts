import { describe, expect, it } from "vitest";
import {
  addNode, addPage, addVariant, alignNodes, applyStyle, approxMeasurer, brandPalette, bakeLayout, createUiData, cssDecls, deviceForSize,
  detachInstance, disableAutoLayout, duplicateNode, enableAutoLayout, findLayout, flowEdges, frameToCode, groupInFrame, hitTest,
  hotspots, instantiate, layoutRoot, makeComponent, moveNode, newUiNode, parseRid, patchByRid, reachableScreens, removeNode, removeStyle,
  renderFrameSvg, resizeNode, setInstanceVariant, setOverride, startPlay, stepPlay, syncBrandStyles, ungroup, updateNode, validatePrototype,
  addColorStyle, addInteraction, setFlowStart, addScreen, buildDemoUi, gridGuides, newGrid, resolveNode, flattenLayout, createDocument, serializeDocument, parseDocument,
  addComponentProp, removeComponentProp, setInstanceProp, instanceProp,
  type UiData, type AutoLayout,
} from "../index";

const AL = (p: Partial<AutoLayout> = {}): AutoLayout => ({ dir: "column", gap: 0, padT: 0, padR: 0, padB: 0, padL: 0, primary: "start", counter: "start", ...p });
function build(layout: AutoLayout | null, kids: Partial<Parameters<typeof newUiNode>[1]>[], frame: Partial<Parameters<typeof newUiNode>[1]> = {}) {
  let ui = createUiData(); const f = newUiNode("frame", { w: 400, h: 300, layout, ...frame }); ui = addNode(ui, f, null);
  const ids = kids.map((k) => { const n = newUiNode("rect", { w: 50, h: 40, ...k }); ui = addNode(ui, n, f.id); return n.id; });
  return { ui, f: f.id, ids };
}
const L = (ui: UiData, id: string) => layoutRoot(ui, id)!;

import { normalizeUi } from "./normalize";

describe("auto layout con ajuste de línea", () => {
  const five = [{ w: 100, h: 40 }, { w: 100, h: 60 }, { w: 100, h: 40 }, { w: 100, h: 40 }, { w: 100, h: 40 }];
  it("fila que no cabe pasa a otra línea con espacio entre líneas", () => {
    const { ui, f, ids } = build(AL({ dir: "row", gap: 10, wrap: true, counterGap: 20, padL: 5, padT: 5 }), five, { w: 350, sizeH: "hug", h: 100 });
    const l = L(ui, f); const p = ids.map((i) => findLayout(l, i)!);
    expect(p.map((n) => [n.x, n.y])).toEqual([[5, 5], [115, 5], [225, 5], [5, 85], [115, 85]]); // 3 por línea; la 1.ª línea mide 60
    expect(l.h).toBe(5 + 60 + 20 + 40);
  });
  it("sin wrap sigue en una sola línea y con un hijo no hace nada raro", () => {
    const a = build(AL({ dir: "row", gap: 10 }), five, { w: 350 });
    expect(findLayout(L(a.ui, a.f), a.ids[4])!.y).toBe(0);
    const b = build(AL({ dir: "row", wrap: true }), [{ w: 500 }], { w: 350 });
    expect(findLayout(L(b.ui, b.f), b.ids[0])!.w).toBe(350); // nunca más ancho que la línea
  });
  it("alineación principal centrada actúa por línea y exporta flex-wrap", () => {
    const { ui, f, ids } = build(AL({ dir: "row", gap: 0, wrap: true, primary: "center" }), five, { w: 350, sizeH: "hug", h: 100 });
    const l = L(ui, f);
    expect(findLayout(l, ids[3])!.x).toBe(75); // 2 hijos en la 2.ª línea: (350-200)/2
    expect(cssDecls(l, null).some(([k, v]) => k === "flex-wrap" && v === "wrap")).toBe(true);
  });
});

describe("auto layout", () => {
  it("fila con gap y padding", () => {
    const { ui, f, ids } = build(AL({ dir: "row", gap: 10, padL: 20, padT: 5 }), [{}, {}]);
    const l = L(ui, f); const [a, b] = ids.map((i) => findLayout(l, i)!);
    expect([a.x, a.y]).toEqual([20, 5]); expect([b.x, b.y]).toEqual([80, 5]);
  });
  it("columna centrada en ambos ejes", () => {
    const { ui, f, ids } = build(AL({ primary: "center", counter: "center" }), [{ w: 100, h: 100 }]);
    const a = findLayout(L(ui, f), ids[0])!; expect([a.x, a.y]).toEqual([150, 100]);
  });
  it("space-between reparte el espacio", () => {
    const { ui, f, ids } = build(AL({ dir: "row", primary: "between" }), [{ w: 50 }, { w: 50 }, { w: 50 }]);
    const xs = ids.map((i) => findLayout(L(ui, f), i)!.x); expect(xs).toEqual([0, 175, 350]);
  });
  it("hijos fill se reparten el sobrante", () => {
    const { ui, f, ids } = build(AL({ dir: "row", gap: 10 }), [{ w: 100 }, { sizeW: "fill" }, { sizeW: "fill" }]);
    const l = L(ui, f); const [, b, c] = ids.map((i) => findLayout(l, i)!);
    expect(b.w).toBe(140); expect(c.w).toBe(140); expect(c.x).toBe(260);
  });
  it("fill en el eje transversal estira", () => {
    const { ui, f, ids } = build(AL({ dir: "row", padT: 10, padB: 10 }), [{ sizeH: "fill" }]);
    expect(findLayout(L(ui, f), ids[0])!.h).toBe(280);
  });
  it("hug ajusta el frame al contenido", () => {
    const { ui, f } = build(AL({ gap: 8, padT: 10, padR: 10, padB: 10, padL: 10 }), [{ w: 60, h: 30 }, { w: 80, h: 20 }], { sizeW: "hug", sizeH: "hug" });
    const l = L(ui, f); expect([l.w, l.h]).toEqual([100, 78]);
  });
  it("el texto se ajusta al ancho y sube la altura del contenedor hug", () => {
    let ui = createUiData(); const f = newUiNode("frame", { w: 200, sizeH: "hug", layout: AL({ padT: 8, padB: 8 }) }); ui = addNode(ui, f, null);
    const t = newUiNode("text", { text: "uno dos tres cuatro cinco seis siete ocho nueve diez", fontSize: 20, sizeW: "fill", sizeH: "hug" }); ui = addNode(ui, t, f.id);
    const l = L(ui, f.id); const tl = findLayout(l, t.id)!;
    expect(tl.lines!.length).toBeGreaterThan(1); expect(tl.h).toBeCloseTo(tl.lines!.length * 28); expect(l.h).toBeCloseTo(tl.h + 16);
  });
  it("hijos ocultos no ocupan espacio", () => {
    const { ui, f, ids } = build(AL({ gap: 10 }), [{ visible: false }, {}]);
    expect(findLayout(L(ui, f), ids[1])!.y).toBe(0);
  });
  it("auto layout anidado", () => {
    let ui = createUiData(); const f = newUiNode("frame", { w: 300, h: 300, layout: AL({ gap: 10, padT: 10, padL: 10 }) }); ui = addNode(ui, f, null);
    const row = newUiNode("frame", { sizeW: "hug", sizeH: "hug", layout: AL({ dir: "row", gap: 4 }) }); ui = addNode(ui, row, f.id);
    const r1 = newUiNode("rect", { w: 20, h: 20 }), r2 = newUiNode("rect", { w: 20, h: 30 }), r3 = newUiNode("rect", { w: 10, h: 10 });
    ui = addNode(addNode(ui, r1, row.id), r2, row.id); ui = addNode(ui, r3, f.id);
    const l = L(ui, f.id); expect(findLayout(l, row.id)!.w).toBe(44); expect(findLayout(l, r3.id)!.y).toBe(50); expect(findLayout(l, r2.id)!.ax).toBe(34);
  });
});

describe("restricciones", () => {
  it("al redimensionar un frame, los hijos siguen sus restricciones", () => {
    const { ui, f, ids } = build(null, [
      { x: 10, y: 10, constraints: { h: "left", v: "top" } },
      { x: 340, y: 250, constraints: { h: "right", v: "bottom" } },
      { x: 10, y: 100, w: 380, constraints: { h: "leftright", v: "center" } },
    ]);
    const out = resizeNode(ui, f, 600, 400);
    const [a, b, c] = ids.map((i) => out.nodes[i]);
    expect([a.x, a.y]).toEqual([10, 10]); expect([b.x, b.y]).toEqual([540, 350]); expect(c.w).toBe(580); expect(c.y).toBe(150);
  });
  it("scale escala proporcionalmente", () => {
    const { ui, f, ids } = build(null, [{ x: 100, y: 100, w: 100, h: 100, constraints: { h: "scale", v: "scale" } }]);
    const n = resizeNode(ui, f, 800, 600).nodes[ids[0]]; expect([n.x, n.y, n.w, n.h]).toEqual([200, 200, 200, 200]);
  });
});

describe("componentes e instancias", () => {
  function setup() {
    let ui = createUiData();
    const btn = newUiNode("frame", { name: "Botón", w: 120, h: 40, sizeW: "hug", sizeH: "hug", fill: "#6d5efc", layout: AL({ dir: "row", padL: 16, padR: 16, padT: 8, padB: 8 }) });
    ui = addNode(ui, btn, null); const label = newUiNode("text", { name: "Etiqueta", text: "Aceptar", fill: "#ffffff" }); ui = addNode(ui, label, btn.id);
    const mk = makeComponent(ui, btn.id)!; return { ui: mk.ui, comp: mk.id, btn: btn.id, label: label.id };
  }
  it("la instancia refleja cambios del componente principal", () => {
    let { ui, comp, btn } = setup(); const i = instantiate(ui, comp, null, { x: 500, y: 0 })!; ui = i.ui;
    expect(resolveNode(ui, i.id)!.node.fill).toBe("#6d5efc");
    ui = updateNode(ui, btn, { fill: "#ff0000" });
    expect(resolveNode(ui, i.id)!.node.fill).toBe("#ff0000");
    expect(L(ui, i.id).ax).toBe(500);
  });
  it("sobrescribe texto y el resto sigue vinculado", () => {
    let { ui, comp, label, btn } = setup(); const i = instantiate(ui, comp, null)!; ui = setOverride(i.ui, i.id, label, { text: "Cancelar texto largo" });
    const l = L(ui, i.id); const t = flattenLayout(l).find((x) => x.node.type === "text")!;
    expect(t.node.text).toBe("Cancelar texto largo"); expect(l.w).toBeGreaterThan(L(ui, btn).w);
    ui = updateNode(ui, label, { fill: "#000000" }); expect(flattenLayout(L(ui, i.id)).find((x) => x.node.type === "text")!.node.fill).toBe("#000000");
  });
  it("patchByRid escribe sobrescrituras de hijos de instancias", () => {
    let { ui, comp, label } = setup(); const i = instantiate(ui, comp, null)!; ui = i.ui;
    const rid = `${i.id}/${label}`; expect(parseRid(ui, rid)).toEqual({ kind: "child", instId: i.id, key: label });
    ui = patchByRid(ui, rid, { text: "Hola" }); expect(ui.nodes[i.id].overrides[label].text).toBe("Hola");
    ui = patchByRid(ui, i.id, { fill: "#00ff00", x: 9 }); expect(ui.nodes[i.id].x).toBe(9); expect(resolveNode(ui, i.id)!.node.fill).toBe("#00ff00");
  });
  it("desvincular convierte la instancia en frames normales", () => {
    let { ui, comp, label } = setup(); const i = instantiate(ui, comp, null)!; ui = setOverride(i.ui, i.id, label, { text: "X" });
    ui = detachInstance(ui, i.id); const n = ui.nodes[i.id];
    expect(n.type).toBe("frame"); expect(n.instanceOf).toBeUndefined();
    expect(ui.nodes[n.children[0]].text).toBe("X"); expect(ui.nodes[n.children[0]].id).not.toBe(label);
  });
  it("borrar el componente desvincula las instancias", () => {
    let { ui, comp, btn } = setup(); const i = instantiate(ui, comp, null)!; ui = removeNode(i.ui, btn);
    expect(ui.components[comp]).toBeUndefined(); expect(ui.nodes[i.id].type).toBe("frame"); expect(ui.nodes[i.id].children.length).toBe(1);
  });
  it("no se puede instanciar un componente dentro de sí mismo", () => {
    const { ui, comp, btn } = setup(); expect(instantiate(ui, comp, btn)).toBeNull();
  });
  it("variantes: cambia la instancia conservando sobrescrituras por nombre", () => {
    let { ui, comp, label } = setup(); const v = addVariant(ui, comp, { Estilo: "Secundario" })!; ui = v.ui;
    const vRoot = ui.components[v.id].rootId; ui = updateNode(ui, vRoot, { fill: "#ffffff" });
    expect(ui.components[comp].variant).toEqual({ Estilo: "Predeterminado" });
    expect(ui.componentSets[ui.components[comp].setId!].props.Estilo).toEqual(["Predeterminado", "Secundario"]);
    const i = instantiate(ui, comp, null)!; ui = setOverride(i.ui, i.id, label, { text: "Hola" });
    ui = setInstanceVariant(ui, i.id, { Estilo: "Secundario" });
    expect(ui.nodes[i.id].instanceOf).toBe(v.id); expect(resolveNode(ui, i.id)!.node.fill).toBe("#ffffff");
    expect(flattenLayout(L(ui, i.id)).find((x) => x.node.type === "text")!.node.text).toBe("Hola");
  });
  it("cambiar de variante conserva el tamaño propio de la instancia", () => {
    let { ui, comp } = setup(); const v = addVariant(ui, comp, { Estilo: "B" })!; ui = v.ui;
    const i = instantiate(ui, comp, null)!; ui = updateNode(i.ui, i.id, { sizeW: "fill" });
    ui = setInstanceVariant(ui, i.id, { Estilo: "B" }); expect(ui.nodes[i.id].sizeW).toBe("fill");
  });
  it("cambiar el tamaño de una instancia aplica restricciones del componente", () => {
    let ui = createUiData(); const c = newUiNode("frame", { w: 100, h: 50 }); ui = addNode(ui, c, null);
    const k = newUiNode("rect", { x: 80, y: 0, w: 20, h: 50, constraints: { h: "right", v: "top" } }); ui = addNode(ui, k, c.id);
    const mk = makeComponent(ui, c.id)!; const i = instantiate(mk.ui, mk.id, null)!; ui = updateNode(i.ui, i.id, { w: 300 });
    expect(flattenLayout(L(ui, i.id)).find((x) => x.node.type === "rect")!.x).toBe(280);
  });
});

describe("estilos", () => {
  it("un estilo de color actualiza todos los nodos vinculados", () => {
    let ui = createUiData(); const a = newUiNode("rect"), b = newUiNode("rect"); ui = addNode(addNode(ui, a, null), b, null);
    const s = addColorStyle(ui, "Primario", "#111111"); ui = applyStyle(applyStyle(s.ui, a.id, "fill", s.id), b.id, "fill", s.id);
    expect(resolveNode(ui, a.id)!.node.fill).toBe("#111111");
    ui = { ...ui, styles: { ...ui.styles, colors: { [s.id]: { ...ui.styles.colors[s.id], value: "#222222" } } } };
    expect(resolveNode(ui, b.id)!.node.fill).toBe("#222222");
  });
  it("borrar un estilo conserva el aspecto", () => {
    let ui = createUiData(); const a = newUiNode("rect"); ui = addNode(ui, a, null);
    const s = addColorStyle(ui, "X", "#abcdef"); ui = applyStyle(s.ui, a.id, "fill", s.id); ui = removeStyle(ui, "colors", s.id);
    expect(ui.nodes[a.id].fill).toBe("#abcdef"); expect(ui.nodes[a.id].styles.fill).toBeUndefined();
  });
  it("sincronizar con Marca crea y luego actualiza estilos vinculados", () => {
    let ui = syncBrandStyles(createUiData(), "#6d5efc", "analogous");
    const ids = Object.keys(ui.styles.colors); expect(ids.length).toBe(5);
    expect(Object.values(ui.styles.colors).map((c) => c.value)).toEqual(brandPalette("#6d5efc", "analogous"));
    const n = newUiNode("rect"); ui = addNode(ui, n, null); ui = applyStyle(ui, n.id, "fill", ids[0]);
    ui = syncBrandStyles(ui, "#e11d48", "triad");
    expect(Object.keys(ui.styles.colors)).toEqual(ids); expect(resolveNode(ui, n.id)!.node.fill).toBe(brandPalette("#e11d48", "triad")[0]);
    expect(ui.styles.brand).toEqual({ base: "#e11d48", harmony: "triad" });
  });
});

describe("prototipo", () => {
  function flow() {
    let ui = createUiData(); const p = ui.pages[0].id; const a = addScreen(ui, p, { name: "A" }); const b = addScreen(a.ui, p, { name: "B" }); const c = addScreen(b.ui, p, { name: "C" });
    ui = c.ui; const btn = newUiNode("rect", { x: 20, y: 20, w: 100, h: 40 }); ui = addNode(ui, btn, a.id);
    ui = addInteraction(ui, btn.id, { target: b.id }).ui; ui = setFlowStart(ui, a.id);
    return { ui, a: a.id, b: b.id, c: c.id, btn: btn.id };
  }
  it("conexiones y alcance", () => {
    const { ui, a, b, c } = flow();
    expect(flowEdges(ui).map((e) => [e.from, e.to])).toEqual([[a, b]]);
    expect([...reachableScreens(ui)].sort()).toEqual([a, b].sort());
    expect(validatePrototype(ui).map((v) => v.kind)).toEqual(["unreachable"]); expect(validatePrototype(ui)[0].nodeId).toBe(c);
  });
  it("borrar una pantalla limpia sus enlaces", () => {
    const { ui, b, btn } = flow(); expect(removeNode(ui, b).nodes[btn].interactions).toEqual([]);
  });
  it("reproductor: navegar y volver", () => {
    let { ui, a, b, btn } = flow(); const back = newUiNode("rect", { w: 10, h: 10 }); ui = addNode(ui, back, b);
    ui = addInteraction(ui, back.id, { action: "back" }).ui;
    const st = startPlay(ui)!; expect(st.current).toBe(a);
    const s1 = stepPlay(ui, st, ui.nodes[btn].interactions[0])!; expect(s1.state).toEqual({ current: b, stack: [a] });
    const s2 = stepPlay(ui, s1.state, ui.nodes[back.id].interactions[0])!; expect(s2.state.current).toBe(a); expect(s2.direction).toBe("back");
    expect(stepPlay(ui, st, { ...ui.nodes[btn].interactions[0], action: "back" })).toBeNull();
  });
  it("zonas interactivas con posición relativa al frame", () => {
    const { ui, a } = flow(); const hs = hotspots(L(ui, a), ui);
    expect(hs).toHaveLength(1); expect([hs[0].x, hs[0].y, hs[0].w, hs[0].h]).toEqual([20, 20, 100, 40]);
  });
  it("destino inexistente se reporta", () => {
    let { ui, btn } = flow(); ui = addInteraction(ui, btn, { target: null }).ui;
    expect(validatePrototype(ui).some((v) => v.kind === "no-target")).toBe(true);
  });
});

describe("edición", () => {
  it("agrupar y desagrupar conserva posiciones", () => {
    const { ui, f, ids } = build(null, [{ x: 10, y: 10 }, { x: 100, y: 50 }]);
    const g = groupInFrame(ui, ids)!; const fr = g.ui.nodes[g.id];
    expect([fr.x, fr.y, fr.w, fr.h]).toEqual([10, 10, 140, 80]); expect(g.ui.nodes[ids[1]].x).toBe(90);
    const u = ungroup(g.ui, g.id); expect(u.ui.nodes[ids[1]].x).toBe(100); expect(u.ui.nodes[ids[1]].parentId).toBe(f); expect(u.ui.nodes[g.id]).toBeUndefined();
  });
  it("activar auto layout infiere dirección, orden y gap", () => {
    const { ui, f, ids } = build(null, [{ x: 20, y: 200, h: 40 }, { x: 20, y: 20, h: 40 }, { x: 20, y: 100, h: 40 }]);
    const out = enableAutoLayout(ui, f); expect(out.nodes[f].layout!.dir).toBe("column");
    expect(out.nodes[f].children).toEqual([ids[1], ids[2], ids[0]]); expect(out.nodes[f].layout!.gap).toBe(40); expect(out.nodes[f].layout!.padL).toBe(20);
  });
  it("desactivar auto layout deja cada hijo en su lugar", () => {
    const { ui, f, ids } = build(AL({ dir: "row", gap: 10, padL: 5, padT: 5 }), [{}, {}]);
    const out = disableAutoLayout(ui, f); expect(out.nodes[f].layout).toBeNull();
    expect([out.nodes[ids[1]].x, out.nodes[ids[1]].y]).toEqual([65, 5]);
    expect(L(out, f).children.map((c) => c.x)).toEqual([5, 65]);
  });
  it("alinear respecto al padre", () => {
    const { ui, ids } = build(null, [{ x: 7, y: 7 }]);
    const out = alignNodes(alignNodes(ui, ids, "hcenter", "parent"), ids, "bottom", "parent");
    expect([out.nodes[ids[0]].x, out.nodes[ids[0]].y]).toEqual([175, 260]);
  });
  it("mover entre frames y evitar ciclos", () => {
    const { ui, f, ids } = build(null, [{}]); const f2 = newUiNode("frame"); let u = addNode(ui, f2, null);
    u = moveNode(u, ids[0], f2.id); expect(u.nodes[f2.id].children).toEqual([ids[0]]); expect(u.nodes[f].children).toEqual([]);
    expect(moveNode(u, f2.id, ids[0])).toBe(u);
    const u2 = moveNode(addNode(u, newUiNode("frame"), null), f2.id, null); expect(u2.pages[0].roots).toContain(f2.id);
  });
  it("duplicar clona el subárbol con ids nuevos", () => {
    const { ui, f, ids } = build(null, [{}, {}]); const d = duplicateNode(ui, f);
    expect(d.ui.nodes[d.id!].children).toHaveLength(2); expect(d.ui.nodes[d.id!].children).not.toContain(ids[0]);
  });
  it("hitTest devuelve el hijo más alto", () => {
    const { ui, f, ids } = build(null, [{ x: 0, y: 0, w: 100, h: 100 }, { x: 50, y: 50, w: 100, h: 100 }]);
    const l = L(ui, f); expect(hitTest([l], 60, 60)!.id).toBe(ids[1]); expect(hitTest([l], 10, 10)!.id).toBe(ids[0]); expect(hitTest([l], 390, 290)!.id).toBe(f);
  });
  it("páginas", () => {
    const { ui } = addPage(createUiData()); expect(ui.pages.map((p) => p.name)).toEqual(["Página 1", "Página 2"]);
  });
  it("dispositivos", () => { expect(deviceForSize(874, 402)?.id).toBe("iphone-18-pro");
    expect(deviceForSize(393, 852)?.id).toBe("iphone-15"); // los proyectos anteriores se siguen reconociendo
  });
  it("cuadrículas de diseño", () => {
    const g = gridGuides(newGrid("columns", { count: 4, gutter: 20, margin: 20 }), 400, 100);
    expect(g).toHaveLength(4); expect(g[0]).toEqual({ x: 20, y: 0, w: 75, h: 100 }); expect(g[3].x).toBe(305);
    expect(gridGuides(newGrid("rows", { count: 2, gutter: 0, margin: 0 }), 100, 100).map((r) => r.h)).toEqual([50, 50]);
  });
});

describe("CSS, SVG y código", () => {
  it("CSS de auto layout y tamaños", () => {
    const { ui, f, ids } = build(AL({ dir: "row", gap: 12, padT: 8, padB: 8, padL: 16, padR: 16, primary: "between", counter: "center" }), [{ sizeW: "fill", radius: 8, fill: "#ff0000", stroke: "#000000", strokeWidth: 2, opacity: 0.5 }]);
    const l = L(ui, f); const fd = Object.fromEntries(cssDecls(l, null));
    expect(fd).toMatchObject({ display: "flex", "flex-direction": "row", gap: "12px", padding: "8px 16px", "justify-content": "space-between", "align-items": "center" });
    const cd = Object.fromEntries(cssDecls(l.children[0], l)); expect(cd).toMatchObject({ flex: "1 1 0", height: "40px", "background-color": "#ff0000", "border-radius": "8px", border: "2px solid #000000", opacity: "0.5" });
    void ids;
  });
  it("CSS de posición absoluta, sombra y degradado", () => {
    const { ui, f } = build(null, [{ x: 12, y: 30, effects: [{ kind: "shadow", x: 0, y: 4, blur: 12, spread: 0, color: "#00000033" }], fill: { type: "linear", angle: 0, stops: [{ offset: 0, color: "#fff" }, { offset: 1, color: "#000" }] } }]);
    const l = L(ui, f); const cd = Object.fromEntries(cssDecls(l.children[0], l));
    expect(cd).toMatchObject({ position: "absolute", left: "12px", top: "30px", "box-shadow": "0px 4px 12px 0px #00000033", background: "linear-gradient(90deg, #fff 0%, #000 100%)" });
  });
  it("código HTML+CSS del frame", () => {
    const { ui, f } = build(AL({ gap: 4 }), [{ name: "Tarjeta" }, { name: "Tarjeta" }]); const code = frameToCode(L(ui, f));
    expect(code.html).toContain('<div class="tarjeta">'); expect(code.html).toContain('class="tarjeta-2"'); expect(code.css).toContain(".tarjeta-2 {");
  });
  it("SVG del frame: formas, texto, clip, sombra y degradado", () => {
    let ui = createUiData(); const f = newUiNode("frame", { w: 200, h: 100, clip: true, radius: 12, name: "F" }); ui = addNode(ui, f, null);
    ui = addNode(ui, newUiNode("rect", { w: 50, h: 20, x: 10, y: 10, fill: { type: "linear", angle: 0, stops: [{ offset: 0, color: "#f00" }, { offset: 1, color: "#00f" }] }, effects: [{ kind: "shadow", x: 0, y: 2, blur: 6, spread: 0, color: "#00000040" }] }), f.id);
    ui = addNode(ui, newUiNode("text", { text: "Hola <mundo>", x: 10, y: 50, fill: "#111111" }), f.id);
    const r = renderFrameSvg(ui, f.id)!; expect(r.width).toBe(200);
    expect(r.svg).toContain('viewBox="0 0 200 100"'); expect(r.svg).toContain("<clipPath"); expect(r.svg).toContain("linearGradient"); expect(r.svg).toContain("feGaussianBlur"); expect(r.svg).toContain("Hola &lt;mundo&gt;");
    expect(r.svg).not.toMatch(/NaN|undefined/);
    expect(renderFrameSvg(ui, f.id, { scale: 2 })!.svg).toContain('width="400"');
  });
  it("SVG de una instancia incluye el contenido del componente", () => {
    let ui = createUiData(); const c = newUiNode("frame", { w: 80, h: 30, fill: "#123456" }); ui = addNode(ui, c, null); const mk = makeComponent(ui, c.id)!;
    const i = instantiate(mk.ui, mk.id, null, { x: 300, y: 0 })!; expect(renderFrameSvg(i.ui, i.id)!.svg).toContain("#123456");
  });
});

describe("demo y serialización", () => {
  it("el diseño de ejemplo es consistente", () => {
    const ui = buildDemoUi(); expect(ui.pages).toHaveLength(2);
    expect(Object.keys(ui.components).length).toBe(3); expect(validatePrototype(ui)).toEqual([]);
    const screens = ui.pages[0].roots.map((r) => ui.nodes[r]).filter((n) => !n.componentId);
    expect(screens.map((s) => s.name)).toEqual(["Bienvenida", "Inicio", "Detalle"]);
    for (const p of ui.pages) for (const r of p.roots) { const l = layoutRoot(ui, r)!; for (const n of flattenLayout(l)) { expect(Number.isFinite(n.x + n.y + n.w + n.h)).toBe(true); expect(n.w).toBeGreaterThanOrEqual(0); } }
    const first = layoutRoot(ui, screens[0].id)!; expect([first.w, first.h]).toEqual([402, 874]);
    const svg = renderFrameSvg(ui, screens[1].id)!.svg; expect(svg).not.toMatch(/NaN|undefined/);
  });
  it("las pantallas del demo no se salen del frame", () => {
    const ui = buildDemoUi(); const s = ui.pages[0].roots.map((r) => ui.nodes[r]).find((n) => n.name === "Inicio")!;
    const l = layoutRoot(ui, s.id)!; for (const c of l.children) { expect(c.y + c.h).toBeLessThanOrEqual(l.h + 0.5); expect(c.x + c.w).toBeLessThanOrEqual(l.w + 0.5); }
  });
  it("guardar y abrir conserva el diseño UI", () => {
    const doc = { ...createDocument({ name: "x" }), ui: buildDemoUi() };
    const back = parseDocument(serializeDocument(doc));
    expect(back.ui!.pages.length).toBe(2); expect(Object.keys(back.ui!.nodes).length).toBe(Object.keys(doc.ui.nodes).length);
    expect(renderFrameSvg(back.ui!, back.ui!.pages[0].roots[3])!.svg).toBe(renderFrameSvg(doc.ui, doc.ui.pages[0].roots[3])!.svg);
  });
  it("un documento sin ui sigue abriendo", () => { expect(parseDocument(serializeDocument(createDocument())).ui).toBeUndefined(); });
  it("approxMeasurer parte líneas por palabras", () => {
    const m = approxMeasurer.text({ text: "aaa bbb ccc", fontFamily: "x", fontSize: 10, fontWeight: 400, lineHeight: 1.5, letterSpacing: 0 }, 30);
    expect(m.lines).toEqual(["aaa", "bbb", "ccc"]); expect(m.h).toBe(45);
  });
  it("bakeLayout ignora hijos de instancias", () => {
    const ui = buildDemoUi(); const inicio = Object.values(ui.nodes).find((n) => n.name === "Inicio")!; const baked = bakeLayout(ui, inicio.id);
    expect(baked.nodes[inicio.children[0]].sizeW).toBe("fixed");
  });
});

describe("modos de color", () => {
  it("resuelve por modo activo, por frame y por instancia, y limpia al quitar un modo", async () => {
    const { addMode, setActiveMode, setColorInMode, setNodeMode, removeMode, tokensCss } = await import("../index");
    const { normalizeUi } = await import("./normalize");
    let ui = createUiData();
    const f = newUiNode("frame", { w: 100, h: 100 }), r = newUiNode("rect"), g = newUiNode("frame", { w: 100, h: 100 }), r2 = newUiNode("rect");
    ui = addNode(addNode(addNode(addNode(ui, f, null), r, f.id), g, null), r2, g.id);
    const s = addColorStyle(ui, "Texto base", "#ffffff"); ui = applyStyle(applyStyle(s.ui, r.id, "fill", s.id), r2.id, "fill", s.id);
    const m = addMode(ui, "Oscuro"); ui = setColorInMode(m.ui, s.id, m.id, "#000000");
    expect(resolveNode(ui, f.id)!.children[0].node.fill).toBe("#ffffff");
    ui = setActiveMode(ui, m.id);
    expect(resolveNode(ui, f.id)!.children[0].node.fill).toBe("#000000");
    ui = setNodeMode(ui, g.id, ui.styles.modes[0].id);
    expect(resolveNode(ui, g.id)!.children[0].node.fill).toBe("#ffffff");
    expect(tokensCss(ui)).toContain("--texto-base: #ffffff;");
    expect(tokensCss(ui)).toContain('[data-modo="oscuro"]');
    const norm = normalizeUi(JSON.parse(JSON.stringify(ui)));
    expect(norm.styles.modes).toHaveLength(2);
    expect(norm.styles.colors[s.id].modes![m.id]).toBe("#000000");
    const back = removeMode(ui, m.id);
    expect(back.styles.activeMode).toBe(back.styles.modes[0].id);
    expect(back.styles.colors[s.id].modes).toBeUndefined();
    expect(removeMode(back, back.styles.modes[0].id)).toBe(back);
    expect(normalizeUi({ pages: [], nodes: {}, styles: {} }).styles.modes).toHaveLength(1);
  });
});

describe("propiedades de componente", () => {
  function setup() {
    let ui = createUiData();
    const btn = newUiNode("frame", { name: "Botón", w: 120, h: 40, sizeW: "hug", sizeH: "hug", layout: AL({ dir: "row" }) });
    ui = addNode(ui, btn, null);
    const label = newUiNode("text", { name: "Etiqueta", text: "Aceptar" }); ui = addNode(ui, label, btn.id);
    const icon = newUiNode("rect", { name: "Ícono", w: 16, h: 16 }); ui = addNode(ui, icon, btn.id);
    const mk = makeComponent(ui, btn.id)!; return { ui: mk.ui, comp: mk.id, label: label.id, icon: icon.id };
  }
  const texts = (ui: UiData, id: string) => flattenLayout(layoutRoot(ui, id)!).filter((x) => x.node.type === "text").map((x) => x.node.text);
  it("texto y booleana controlan el nodo interno desde cada instancia", () => {
    let { ui, comp, label, icon } = setup();
    const t = addComponentProp(ui, comp, "text", label, "Texto")!; ui = t.ui;
    const b = addComponentProp(ui, comp, "bool", icon, "Ícono")!; ui = b.ui;
    expect(ui.components[comp].props![0]).toMatchObject({ kind: "text", def: "Aceptar" });
    const i = instantiate(ui, comp, null)!; ui = i.ui; const j = instantiate(ui, comp, null)!; ui = j.ui;
    ui = setInstanceProp(ui, i.id, t.id, "Enviar"); ui = setInstanceProp(ui, i.id, b.id, false);
    expect(texts(ui, i.id)).toEqual(["Enviar"]); expect(texts(ui, j.id)).toEqual(["Aceptar"]);
    const rects = (id: string) => flattenLayout(layoutRoot(ui, id)!).filter((x) => x.node.type === "rect").length;
    expect(rects(i.id)).toBe(0); expect(rects(j.id)).toBe(1);
    expect(instanceProp(ui.nodes[i.id], ui.components[comp].props![0])).toBe("Enviar");
    ui = setInstanceProp(ui, i.id, t.id, undefined); expect(texts(ui, i.id)).toEqual(["Aceptar"]);
  });
  it("el valor de la instancia gana a una sobrescritura manual y el componente sigue mandando por defecto", () => {
    let { ui, comp, label } = setup(); const t = addComponentProp(ui, comp, "text", label)!; ui = t.ui;
    const i = instantiate(ui, comp, null)!; ui = setOverride(i.ui, i.id, label, { text: "Manual" });
    expect(texts(ui, i.id)).toEqual(["Manual"]);
    ui = setInstanceProp(ui, i.id, t.id, "Prop"); expect(texts(ui, i.id)).toEqual(["Prop"]);
  });
  it("intercambia el componente de una instancia interna", () => {
    let { ui, comp } = setup();
    const ic1 = newUiNode("frame", { name: "A" }); ui = addNode(ui, ic1, null); const a = newUiNode("text", { text: "AAA" }); ui = addNode(ui, a, ic1.id);
    const ic2 = newUiNode("frame", { name: "B" }); ui = addNode(ui, ic2, null); const b = newUiNode("text", { text: "BBB" }); ui = addNode(ui, b, ic2.id);
    const c1 = makeComponent(ui, ic1.id)!; ui = c1.ui; const c2 = makeComponent(ui, ic2.id)!; ui = c2.ui;
    const card = newUiNode("frame", { name: "Tarjeta", w: 200, h: 100 }); ui = addNode(ui, card, null);
    const slot = instantiate(ui, c1.id, card.id)!; ui = slot.ui;
    const cc = makeComponent(ui, card.id)!; ui = cc.ui;
    const sp = addComponentProp(ui, cc.id, "swap", slot.id, "Ícono")!; ui = sp.ui;
    const inst = instantiate(ui, cc.id, null)!; ui = inst.ui;
    expect(texts(ui, inst.id)).toEqual(["AAA"]);
    ui = setInstanceProp(ui, inst.id, sp.id, c2.id); expect(texts(ui, inst.id)).toEqual(["BBB"]);
    void comp;
  });
  it("rechaza tipos que no encajan, quitar la propiedad limpia las instancias y normalize descarta propiedades rotas", () => {
    let { ui, comp, label, icon } = setup();
    expect(addComponentProp(ui, comp, "text", icon)).toBeNull(); expect(addComponentProp(ui, comp, "swap", label)).toBeNull();
    expect(addComponentProp(ui, comp, "bool", ui.components[comp].rootId)).toBeNull();
    const t = addComponentProp(ui, comp, "text", label)!; ui = t.ui; const i = instantiate(ui, comp, null)!; ui = setInstanceProp(i.ui, i.id, t.id, "X");
    const raw = JSON.parse(JSON.stringify(ui));
    raw.components[comp].props.push({ id: "p", name: "x", kind: "bool", target: "no-existe", def: true });
    expect(normalizeUi(raw).components[comp].props).toHaveLength(1);
    ui = removeComponentProp(ui, comp, t.id);
    expect(ui.components[comp].props).toEqual([]); expect(ui.nodes[i.id].propValues).toEqual({});
    expect(texts(ui, i.id)).toEqual(["Aceptar"]);
  });
});
