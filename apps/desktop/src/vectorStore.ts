import { create } from "zustand";
import { defaultShapeOptions, type Anchor, type Paint, type ShapeOptions, type VectorShape } from "@estudio/document";

export interface NodeRef { layerId: string; sub: number; idx: number }

export interface NewStyle {
  fill: Paint | null; stroke: Paint | null; strokeWidth: number;
}

interface VectorState {
  /** capas seleccionadas (la última es la principal) */
  sel: string[];
  /** nodos seleccionados (herramienta de selección directa) */
  nodes: NodeRef[];
  artboardId: string | null;
  shape: VectorShape;
  shapeOpts: ShapeOptions;
  style: NewStyle;
  alignTo: "selection" | "artboard";
  /** trazado que se está dibujando con la pluma (coordenadas de documento) */
  draft: Anchor[] | null;
  setSel(ids: string[]): void;
  setNodes(n: NodeRef[]): void;
  setArtboard(id: string | null): void;
  setShape(s: VectorShape): void;
  setShapeOpts(o: Partial<ShapeOptions>): void;
  setStyle(s: Partial<NewStyle>): void;
  setAlignTo(a: "selection" | "artboard"): void;
  setDraft(d: Anchor[] | null): void;
}

export const useVector = create<VectorState>((set, get) => ({
  sel: [], nodes: [], artboardId: null, shape: "rect", shapeOpts: defaultShapeOptions(),
  style: { fill: "#6d5efc", stroke: "#111111", strokeWidth: 0 }, alignTo: "selection", draft: null,
  setSel: (sel) => set({ sel, nodes: [] }),
  setNodes: (nodes) => set({ nodes }),
  setArtboard: (artboardId) => set({ artboardId }),
  setShape: (shape) => set({ shape }),
  setShapeOpts: (o) => set({ shapeOpts: { ...get().shapeOpts, ...o } }),
  setStyle: (s) => set({ style: { ...get().style, ...s } }),
  setAlignTo: (alignTo) => set({ alignTo }),
  setDraft: (draft) => set({ draft }),
}));
