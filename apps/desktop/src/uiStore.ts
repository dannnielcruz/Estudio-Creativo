import { create } from "zustand";

export type UiMode = "design" | "prototype" | "inspect";
export type UiTool = "move" | "frame" | "rect" | "ellipse" | "line" | "arrow" | "polygon" | "star" | "text" | "hand";

interface UiState {
  mode: UiMode;
  tool: UiTool;
  /** ids de render seleccionados (pueden ser `instancia/hijo`). */
  sel: string[];
  pageId: string | null;
  zoom: number; panX: number; panY: number;
  fitTick: number;
  leftTab: "layers" | "assets";
  /** Nodo en edición de texto */
  editing: string | null;
  /** Reproductor de prototipo abierto */
  playing: boolean;
  showGrids: boolean;
  hover: string | null;
  setMode(m: UiMode): void;
  setTool(t: UiTool): void;
  setSel(ids: string[]): void;
  setPage(id: string | null): void;
  setView(v: Partial<Pick<UiState, "zoom" | "panX" | "panY">>): void;
  fit(): void;
  setLeftTab(t: UiState["leftTab"]): void;
  setEditing(id: string | null): void;
  setPlaying(p: boolean): void;
  setShowGrids(v: boolean): void;
  setHover(id: string | null): void;
}

export const useUi = create<UiState>((set) => ({
  mode: "design", tool: "move", sel: [], pageId: null, zoom: 1, panX: 40, panY: 40, fitTick: 1, leftTab: "layers", editing: null, playing: false, showGrids: true, hover: null,
  setMode: (mode) => set({ mode, tool: "move", editing: null }),
  setTool: (tool) => set({ tool, editing: null }),
  setSel: (sel) => set({ sel, editing: null }),
  setPage: (pageId) => set({ pageId, sel: [], fitTick: Date.now() }),
  setView: (v) => set(v),
  fit: () => set({ fitTick: Date.now() }),
  setLeftTab: (leftTab) => set({ leftTab }),
  setEditing: (editing) => set({ editing }),
  setPlaying: (playing) => set({ playing }),
  setShowGrids: (showGrids) => set({ showGrids }),
  setHover: (hover) => set({ hover }),
}));
