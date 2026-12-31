import type { ToolId } from "./store";

/** Herramientas de Vector. El constructor de formas lleva ícono propio (antes compartía el de Formas). */
export const VECTOR_TOOL_DEFS: { id: ToolId; icon: string; label: string; key: string }[] = [
  { id: "move", icon: "select", label: "Selección", key: "V" },
  { id: "direct", icon: "direct", label: "Selección directa (editar nodos)", key: "A" },
  { id: "width", icon: "strokeWidth", label: "Anchura del trazo (grosor variable)", key: "Mayús+W" },
  { id: "pen", icon: "penTool", label: "Pluma (curvas Bézier)", key: "P" },
  { id: "pencil", icon: "pen", label: "Lápiz (dibujo libre)", key: "N" },
  { id: "builder", icon: "union", label: "Constructor de formas (unir o borrar regiones)", key: "Mayús+M" },
  { id: "livepaint", icon: "bucket", label: "Pintura interactiva (rellenar recintos)", key: "K" },
  { id: "shape", icon: "shape", label: "Formas", key: "U" },
  { id: "text", icon: "text", label: "Texto", key: "T" },
  { id: "artboard", icon: "artboard", label: "Mesas de trabajo", key: "O" },
  { id: "ruler", icon: "ruler", label: "Regla (medir distancia y ángulo)", key: "Mayús+I" },
  { id: "zoom", icon: "zoom", label: "Zoom", key: "Z" },
  { id: "hand", icon: "hand", label: "Mano", key: "H" },
];

/** Mismo patrón de familias que Foto: un botón por familia y el modo en la barra de opciones. */
export const VECTOR_FAMILIES: { id: string; label: string; members: ToolId[] }[] = [
  { id: "nodes", label: "Nodos", members: ["direct", "width"] },
  { id: "draw", label: "Dibujo", members: ["pen", "pencil"] },
  { id: "shapes", label: "Formas", members: ["shape", "builder", "livepaint"] },
  { id: "text", label: "Texto", members: ["text"] },
  { id: "artboard", label: "Mesas", members: ["artboard"] },
  { id: "measure", label: "Medir", members: ["ruler"] },
  { id: "view", label: "Vista", members: ["zoom", "hand"] },
];
