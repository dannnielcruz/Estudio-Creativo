import { describe, expect, it } from "vitest";
import {
  addInteraction, addNode, addVariant, createUiData, instantiate, makeComponent, newUiNode, nodeInteractions, resolveNode, statefulInstances, statefulUi,
} from "../index";

function setup() {
  let ui = createUiData();
  const screen = newUiNode("frame", { w: 400, h: 300 }); ui = addNode(ui, screen, null);
  const btn = newUiNode("frame", { w: 100, h: 40, fill: "#111111" }); ui = addNode(ui, btn, null);
  const made = makeComponent(ui, btn.id, "Botón")!; ui = made.ui;
  const on = addVariant(ui, made.id, { Estado: "Activo" })!; ui = on.ui;
  ui = { ...ui, nodes: { ...ui.nodes, [ui.components[on.id].rootId]: { ...ui.nodes[ui.components[on.id].rootId], fill: "#00ff00" } } };
  const inst = instantiate(ui, made.id, screen.id)!; ui = inst.ui;
  return { ui, screen: screen.id, normal: made.id, activo: on.id, inst: inst.id };
}

describe("estados interactivos", () => {
  it("cambia de variante sin tocar el documento", () => {
    const s = setup();
    const v = statefulUi(s.ui, { [s.inst]: { Estado: "Activo" } });
    expect(resolveNode(v, s.inst)!.node.fill).toBe("#00ff00");
    expect(resolveNode(s.ui, s.inst)!.node.fill).toBe("#111111");
  });
  it("las instancias heredan los cambios de estado del componente; las propias mandan", () => {
    const s = setup();
    let ui = addInteraction(s.ui, s.ui.components[s.normal].rootId, { action: "variant", variant: { Estado: "Activo" } }).ui;
    expect(nodeInteractions(ui, s.inst).map((i) => i.variant)).toEqual([{ Estado: "Activo" }]);
    expect(statefulInstances(ui, s.screen)).toEqual([s.inst]);
    ui = addInteraction(ui, s.inst, { trigger: "hover", action: "variant", variant: { Estado: "Predeterminado" } }).ui;
    expect(nodeInteractions(ui, s.inst).map((i) => i.trigger)).toEqual(["hover"]);
  });
  it("sin interacciones no hay zonas", () => {
    const s = setup();
    expect(statefulInstances(s.ui, s.screen)).toEqual([]);
  });
});
