import { create } from "zustand";
import { BOARD_COLORS } from "@estudio/document";

export type BoardTool = "select" | "hand" | "note" | "rect" | "ellipse" | "text" | "link" | "draw";

interface BoardState {
  tool: BoardTool;
  color: string;
  sel: string[];
  editing: string | null;
  zoom: number; panX: number; panY: number;
  set(v: Partial<Omit<BoardState, "set">>): void;
}

export const useBoard = create<BoardState>((set) => ({
  tool: "select", color: BOARD_COLORS[0], sel: [], editing: null, zoom: 1, panX: 80, panY: 80,
  set: (v) => set(v),
}));
