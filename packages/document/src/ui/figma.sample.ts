import type { FigmaFile, FigmaNode } from "./figma";

/** Respuesta de ejemplo de `GET /v1/files/:key?geometry=paths` (forma de la API de Figma), para las pruebas. */
export function figmaSample(): FigmaFile {
  const box = (x: number, y: number, width: number, height: number) => ({ absoluteBoundingBox: { x, y, width, height }, size: { x: width, y: height }, relativeTransform: [[1, 0, x], [0, 1, y]] });
  const solid = (r: number, g: number, b: number) => [{ type: "SOLID", color: { r, g, b, a: 1 } }];
  const layer = (type: string, id: string, name: string, b: ReturnType<typeof box>, extra: Record<string, unknown> = {}): FigmaNode => ({ type, id, name, ...b, fills: [], strokes: [], effects: [], blendMode: "PASS_THROUGH", ...extra });
  const label = (id: string, characters: string, x: number, y: number) => layer("TEXT", id, "Etiqueta", box(x, y, 60, 20), { characters, fills: solid(1, 1, 1), style: { fontFamily: "Poppins", fontSize: 14, fontWeight: 600, lineHeightPx: 20, textAutoResize: "WIDTH_AND_HEIGHT" }, characterStyleOverrides: [] });
  const button = (id: string, name: string, x: number, y: number, text: FigmaNode, type = "COMPONENT", extra: Record<string, unknown> = {}) =>
    layer(type, id, name, box(x, y, 100, 40), { fills: solid(0, 0.4, 1), cornerRadius: 8, layoutMode: "HORIZONTAL", primaryAxisAlignItems: "CENTER", counterAxisAlignItems: "CENTER", layoutSizingHorizontal: "FIXED", layoutSizingVertical: "FIXED", children: [text], ...extra });

  const home = layer("FRAME", "1:1", "Inicio", box(0, 0, 390, 640), {
    fills: solid(0.949, 0.949, 0.949), styles: { fill: "S:fill" }, clipsContent: true,
    layoutMode: "VERTICAL", itemSpacing: 12, paddingTop: 24, paddingRight: 24, paddingBottom: 24, paddingLeft: 24, layoutSizingHorizontal: "FIXED", layoutSizingVertical: "FIXED",
    interactions: [{ trigger: { type: "ON_CLICK" }, actions: [] }],
    children: [
      layer("TEXT", "1:2", "Título", box(24, 24, 342, 30), {
        characters: "Hola mundo", fills: solid(0.1, 0.1, 0.1), styles: { text: "S:text" }, layoutSizingHorizontal: "FILL", layoutSizingVertical: "HUG",
        style: { fontFamily: "Poppins", fontSize: 24, fontWeight: 700, lineHeightPx: 30, textAutoResize: "HEIGHT" },
        characterStyleOverrides: [0, 0, 0, 0, 0, 3, 3, 3, 3, 3], styleOverrideTable: { "3": { italic: true, fills: solid(1, 0, 0) } },
      }),
      layer("RECTANGLE", "1:3", "Foto", box(24, 66, 342, 200), { fills: [{ type: "IMAGE", imageRef: "ref-foto", scaleMode: "FILL" }], blendMode: "MULTIPLY", effects: [{ type: "BACKGROUND_BLUR", radius: 4, visible: true }] }),
      button("I2:1;3:1", "Botón comprar", 24, 278, label("I2:1;3:2", "Comprar", 42, 288), "INSTANCE", { componentId: "3:1", layoutSizingHorizontal: "FIXED" }),
      layer("STAR", "1:4", "Estrella", box(24, 330, 10, 10), { fills: solid(0, 0, 0), fillGeometry: [{ path: "M0 0L10 0L5 10Z", windingRule: "NONZERO" }] }),
      layer("INSTANCE", "1:5", "De biblioteca", box(24, 352, 40, 40), { componentId: "9:9", children: [] }),
    ],
  });

  const set = layer("COMPONENT_SET", "3:0", "Botón", box(0, 800, 260, 80), {
    children: [button("3:1", "Estado=Normal", 20, 820, label("3:2", "Enviar", 40, 830)), button("3:3", "Estado=Activo", 140, 820, label("3:4", "Enviar", 160, 830))],
  });

  return {
    name: "Mi app",
    styles: { "S:fill": { name: "Fondo", styleType: "FILL" }, "S:text": { name: "Título/H1", styleType: "TEXT" } },
    document: { type: "DOCUMENT", id: "0:0", children: [
      { type: "CANVAS", id: "0:1", name: "Pantallas", children: [home, layer("STICKY", "1:9", "Nota", box(500, 0, 100, 100))] },
      { type: "CANVAS", id: "0:2", name: "Componentes", children: [set] },
    ] },
  };
}
