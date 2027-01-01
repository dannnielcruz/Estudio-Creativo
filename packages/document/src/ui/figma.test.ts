import { describe, expect, it } from "vitest";
import { createDocument, newAsset } from "../document";
import { validateDocument } from "../project/check";
import { dataUrlToBytes } from "../project/base64";
import { FILE_VERSION } from "../serialize";
import { resolveNode } from "./components";
import { layoutRoot } from "./layout";
import { createUiData } from "./model";
import { figmaFileKey, figmaImageRefs, importFigma } from "./figma";
import { figmaSample } from "./figma.sample";

const images = () => new Map([["ref-foto", newAsset("data:image/png;base64,iVBORw0KGgo=", 400, 300)]]);
const run = () => importFigma(createUiData(), figmaSample(), images());
const byName = (r: ReturnType<typeof run>, name: string) => Object.values(r.ui.nodes).find((n) => n.name === name)!;

describe("importar de Figma", () => {
  it("lee la clave de una dirección o de la clave suelta", () => {
    expect(figmaFileKey("https://www.figma.com/design/AbC123def456/Mi-app?node-id=1-2")).toBe("AbC123def456");
    expect(figmaFileKey("figma.com/file/AbC123def456/x/branch/ZZZ999yyy888/x")).toBe("ZZZ999yyy888");
    expect(figmaFileKey(" AbC123def456 ")).toBe("AbC123def456");
    expect(figmaFileKey("https://figma.com.evil.test/design/AbC123def456")).toBeNull();
    expect(figmaFileKey("hola")).toBeNull();
  });

  it("pide solo las imágenes que usa", () => {
    expect(figmaImageRefs(figmaSample())).toEqual(["ref-foto"]);
  });

  it("trae páginas, marcos, auto layout, textos y estilos", () => {
    const r = run();
    expect(r.ui.pages.map((p) => p.name)).toEqual(["Pantallas", "Componentes"]);
    expect(byName(r, "Inicio").layout).toMatchObject({ dir: "column", gap: 12, padL: 24, counter: "start", primary: "start" });
    const title = byName(r, "Título");
    expect(title).toMatchObject({ type: "text", fontSize: 24, fontWeight: 700, lineHeight: 1.25, sizeW: "fill", sizeH: "hug" });
    expect(title.runs).toEqual([{ start: 5, end: 10, color: "#ff0000", italic: true }]);
    expect(r.ui.styles.texts[title.styles.text!].name).toBe("Título/H1");
    expect(r.ui.styles.colors[byName(r, "Inicio").styles.fill!]).toMatchObject({ name: "Fondo", value: "#f2f2f2" });
    expect(r.fonts).toEqual(["Poppins"]);
  });

  it("convierte componentes, variantes e instancias con sus cambios", () => {
    const r = run();
    expect(r.counts).toMatchObject({ components: 2, instances: 1 });
    expect(Object.values(r.ui.componentSets)[0].props).toEqual({ Estado: ["Normal", "Activo"] });
    const inst = byName(r, "Botón comprar");
    expect(inst).toMatchObject({ type: "instance", children: [] });
    const comp = r.ui.components[inst.instanceOf!];
    expect(comp).toMatchObject({ name: "Botón", variant: { Estado: "Normal" } });
    expect(resolveNode(r.ui, inst.id)!.children[0].node.text).toBe("Comprar");
    expect(resolveNode(r.ui, comp.rootId)!.children[0].node.text).toBe("Enviar");
  });

  it("trae las imágenes y dibuja las figuras como SVG", () => {
    const r = run();
    expect(byName(r, "Foto")).toMatchObject({ type: "image", fit: "cover" });
    const star = byName(r, "Estrella");
    expect(star.type).toBe("image");
    const svg = new TextDecoder().decode(dataUrlToBytes(r.assets.find((a) => a.id === star.assetId)!.src).bytes);
    expect(svg).toContain('<path d="M0 0L10 0L5 10Z" fill="#000000"');
    expect(r.counts.images).toBe(1);
    expect(r.assets).toHaveLength(2);
  });

  it("avisa de lo que no se pudo traducir", () => {
    const texts = run().notices.map((n) => n.text).join("\n");
    for (const t of ["modos de fusión", "desenfoque del fondo", "notas adhesivas", "otra biblioteca", "interacciones de prototipo"]) expect(texts).toContain(t);
  });

  it("el resultado sobrevive a guardar y abrir, y el auto layout se calcula", () => {
    const r = run();
    const doc = { ...createDocument({ name: "f", width: 100, height: 100 }), ui: r.ui, assets: Object.fromEntries(r.assets.map((a) => [a.id, a])) };
    const back = validateDocument(JSON.parse(JSON.stringify(doc)), FILE_VERSION);
    expect(Object.keys(back.ui!.nodes).length).toBe(Object.keys(r.ui.nodes).length);
    expect(layoutRoot(r.ui, byName(r, "Inicio").id)!.children[0]).toMatchObject({ x: 24, y: 24, w: 342 });
  });

  it("no toca lo que ya había en el proyecto", () => {
    const once = run();
    const twice = importFigma(once.ui, figmaSample(), images());
    expect(twice.ui.pages).toHaveLength(4);
    expect(twice.pageId).toBe(twice.ui.pages[2].id);
  });

  it("rechaza una respuesta sin páginas", () => {
    expect(() => importFigma(createUiData(), { document: { type: "DOCUMENT", children: [] } })).toThrow(/página/);
  });
});
