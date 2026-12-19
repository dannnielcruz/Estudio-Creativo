import { describe, expect, it } from "vitest";
import { addColorStyle, addNode, buildLibrary, createUiData, ensureLibraryId, importLibrary, instantiate, makeComponent, newUiNode, parseLibrary, resolveNode, updateNode, newAsset, type UiData } from "../index";

function project() {
  let ui = createUiData();
  const f = newUiNode("frame", { name: "Botón", w: 120, h: 40, fill: "#ff0000" }); ui = addNode(ui, f, null);
  const t = newUiNode("text", { name: "Etiqueta", text: "Hola" }); ui = addNode(ui, t, f.id);
  const c = makeComponent(ui, f.id, "Botón")!; ui = c.ui;
  const r = addColorStyle(ui, "Marca", "#00ff00"); ui = (r as any).ui ?? r;
  return { ui: ensureLibraryId(ui), comp: c.id, root: f.id, text: t.id };
}
describe("bibliotecas compartidas", () => {
  it("publica componentes y estilos y valida el archivo", () => {
    const p = project(); const lib = buildLibrary(p.ui, {}, "Mi sistema")!;
    expect(lib.components).toHaveLength(1); expect(lib.components[0].nodes).toHaveLength(2); expect(lib.id).toBe(p.ui.libraryId);
    const back = parseLibrary(JSON.parse(JSON.stringify(lib)))!; expect(back.components).toHaveLength(1);
    expect(parseLibrary({ kind: "otra" })).toBeNull(); expect(parseLibrary({ ...lib, version: 99 })).toBeNull();
  });
  it("importa en otro proyecto con ids nuevos y los componentes se pueden instanciar", () => {
    const p = project(); const lib = buildLibrary(p.ui, {}, "Mi sistema")!;
    const r = importLibrary(createUiData(), lib);
    expect(r.added).toBe(1); expect(r.updated).toBe(0);
    const comp = Object.values(r.ui.components)[0]; expect(comp.source).toEqual({ lib: lib.id, key: p.comp });
    expect(comp.rootId).not.toBe(p.root); expect(r.ui.pages.some((pg) => pg.name === "Biblioteca · Mi sistema" && pg.roots.includes(comp.rootId))).toBe(true);
    const inst = instantiate(r.ui, comp.id, null, { x: 10, y: 10 }); expect(inst).toBeTruthy();
    const ids = Object.keys(r.ui.nodes); expect(ids).not.toContain(p.root); expect(ids).not.toContain(p.text);
  });
  it("volver a importar actualiza el componente y no duplica estilos", () => {
    const p = project(); const lib1 = buildLibrary(p.ui, {}, "Mi sistema")!;
    let first = importLibrary(createUiData(), lib1).ui;
    const changed = updateNode(p.ui, p.root, { fill: "#0000ff", w: 200 });
    const lib2 = buildLibrary(changed, {}, "Mi sistema")!;
    const r2 = importLibrary(first, lib2);
    expect(r2.added).toBe(0); expect(r2.updated).toBe(1); expect(r2.styles).toBe(0);
    expect(Object.keys(r2.ui.components)).toHaveLength(1);
    const comp = Object.values(r2.ui.components)[0]; expect(r2.ui.nodes[comp.rootId].fill).toBe("#0000ff"); expect(r2.ui.nodes[comp.rootId].w).toBe(200);
    expect(Object.keys(r2.ui.nodes)).toHaveLength(2); // sin nodos huérfanos
  });
  it("lo importado no se vuelve a publicar", () => {
    const p = project(); const lib = buildLibrary(p.ui, {}, "A")!; const imp = importLibrary(createUiData(), lib).ui;
    expect(buildLibrary(imp, {}, "B")!.components).toHaveLength(0); void resolveNode; void newAsset;
  });
});
