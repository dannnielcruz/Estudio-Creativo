import { create } from "zustand";

export const useProjects = create<{ open: boolean; show(open: boolean): void }>((set) => ({ open: false, show: (open) => set({ open }) }));
/** Diálogo «Cliente, carpeta y etiquetas» de un proyecto (abierto o no). */
export const useProjectInfo = create<{ id: string | null; show(id: string | null): void }>((set) => ({ id: null, show: (id) => set({ id }) }));
