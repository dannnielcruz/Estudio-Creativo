import { create } from "zustand";
interface S { open: boolean; show(): void; hide(): void; toggle(): void }
export const useShortcuts = create<S>((set, get) => ({ open: false, show: () => set({ open: true }), hide: () => set({ open: false }), toggle: () => set({ open: !get().open }) }));
