import { create } from "zustand";

const KEY = "estudio.search.v1";
type Usage = Record<string, { n: number; t: number }>;
const load = (): Usage => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };

interface PaletteState {
  open: boolean;
  usage: Usage;
  show(): void; hide(): void; toggle(): void;
  used(id: string): void;
}

export const usePalette = create<PaletteState>((set, get) => ({
  open: false, usage: load(),
  show: () => set({ open: true }), hide: () => set({ open: false }), toggle: () => set({ open: !get().open }),
  used(id) {
    const u = { ...get().usage }; u[id] = { n: (u[id]?.n ?? 0) + 1, t: Date.now() };
    const ids = Object.keys(u); if (ids.length > 200) for (const k of ids.sort((a, b) => u[a].t - u[b].t).slice(0, ids.length - 200)) delete u[k];
    set({ usage: u });
    try { localStorage.setItem(KEY, JSON.stringify(u)); } catch { /* sin almacenamiento */ }
  },
}));
