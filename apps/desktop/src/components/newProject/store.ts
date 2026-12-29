import { create } from "zustand";
import { useApp } from "../../store";
import type { WorkspaceId } from "../../workspaces";

/** Pantalla «Crear proyecto»: abierta desde «Crear proyecto» (sin modo), desde una tarjeta del inicio o desde un modo sin proyecto abierto. */
export const useNewProject = create<{ request: { mode?: WorkspaceId } | null; open(mode?: WorkspaceId): void; close(): void }>((set) => ({
  request: null,
  open: (mode) => set({ request: { mode } }),
  close: () => set({ request: null }),
}));

// Si mientras tanto se abre un proyecto por otra vía (menú nativo, archivo), la pantalla ya no aplica.
useApp.subscribe((s, prev) => {
  if (s.screen === "editor" && (s.screen !== prev.screen || s.doc !== prev.doc)) useNewProject.getState().close();
});
