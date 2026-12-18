import { create } from "zustand";
import type { BuilderRegion } from "@estudio/document";

/** Estado del Constructor de formas de Vector: regiones calculadas, la que está bajo el cursor y las que se están arrastrando. */
interface BuilderState {
  regions: BuilderRegion[];
  ids: string[];
  hover: number | null;
  picked: number[];
  erase: boolean;
  trail: { x: number; y: number }[];
  set(p: Partial<Omit<BuilderState, "set">>): void;
}
export const useBuilder = create<BuilderState>((set) => ({ regions: [], ids: [], hover: null, picked: [], erase: false, trail: [], set: (p) => set(p) }));
