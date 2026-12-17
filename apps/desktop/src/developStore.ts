import { create } from "zustand";
import { makeUserPreset, normalizeAdjustments, type Adjustments, type CurveChannel, type DevelopPreset } from "@estudio/document";

const KEY = "estudio.develop-presets";
const load = (): DevelopPreset[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((p) => p && typeof p.name === "string" && p.adjustments).map((p) => ({ id: String(p.id), name: p.name, adjustments: normalizeAdjustments(p.adjustments) })) : [];
  } catch { return []; }
};
const save = (p: DevelopPreset[]) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* sin espacio */ } };

interface DevelopState {
  compare: "after" | "before" | "split";
  split: number; // 0..100
  channel: CurveChannel;
  band: number;
  presets: DevelopPreset[];
  clipboard: Adjustments | null;
  setCompare(c: DevelopState["compare"]): void;
  setSplit(n: number): void;
  setChannel(c: CurveChannel): void;
  setBand(i: number): void;
  setClipboard(a: Adjustments | null): void;
  savePreset(name: string, a: Adjustments): DevelopPreset;
  deletePreset(id: string): void;
}

export const useDevelop = create<DevelopState>((set, get) => ({
  compare: "after", split: 50, channel: "rgb", band: 0, presets: load(), clipboard: null,
  setCompare: (compare) => set({ compare }), setSplit: (split) => set({ split }),
  setChannel: (channel) => set({ channel }), setBand: (band) => set({ band }), setClipboard: (clipboard) => set({ clipboard }),
  savePreset(name, a) {
    const p = makeUserPreset(name, a);
    const presets = [...get().presets, p]; save(presets); set({ presets }); return p;
  },
  deletePreset(id) { const presets = get().presets.filter((p) => p.id !== id); save(presets); set({ presets }); },
}));
