import { create } from "zustand";

/** Estado puramente visual del chrome (no es parte del documento ni del historial). Se recuerda entre sesiones. */
export type Side = "left" | "right";

interface ChromeState {
  /** Modo enfoque: oculta barra, herramientas y paneles. */
  focus: boolean;
  /** Panel derecho colapsado. */
  panelCollapsed: boolean;
  /** Paneles desanclados (tablet y DeX): se esconden al trabajar en el lienzo. Por defecto, anclados. */
  unpinned: Record<Side, boolean>;
  /** Panel desanclado que está abierto ahora. No se recuerda. */
  peek: Side | null;
  setPinned(side: Side, pinned: boolean): void;
  setPeek(side: Side | null): void;
  /** Alto de los paneles de abajo (tablet en vertical) en px; null = el de cada modo. */
  dockH: number | null;
  setDockH(h: number | null): void;
  /** Memoria de secciones plegables: clave `espacio:título` → abierta. */
  sections: Record<string, boolean>;
  setFocus(v: boolean): void;
  togglePanel(): void;
  setSection(key: string, open: boolean): void;
}

const KEY = "estudio.chrome.v1";
const load = (): Partial<ChromeState> & { panelHidden?: boolean } => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
const saved = load();

export const useChrome = create<ChromeState>((set, get) => ({
  focus: false,
  // Clave nueva: el valor anterior pudo quedar oculto sin querer desde la tablet (botón sin efecto visible).
  panelCollapsed: !!saved.panelHidden,
  sections: saved.sections ?? {},
  unpinned: { left: !!saved.unpinned?.left, right: !!saved.unpinned?.right },
  peek: null,
  dockH: typeof saved.dockH === "number" ? saved.dockH : null,
  setDockH: (dockH) => { set({ dockH }); persist(get()); },
  // Al desanclar queda abierto, para que se vea de dónde sale después.
  setPinned: (side, pinned) => { set({ unpinned: { ...get().unpinned, [side]: !pinned }, peek: pinned ? null : side }); persist(get()); },
  setPeek: (peek) => set({ peek }),
  setFocus: (focus) => set({ focus }),
  togglePanel: () => { set({ panelCollapsed: !get().panelCollapsed }); persist(get()); },
  setSection: (key, open) => { set({ sections: { ...get().sections, [key]: open } }); persist(get()); },
}));

function persist(s: ChromeState) {
  try { localStorage.setItem(KEY, JSON.stringify({ panelHidden: s.panelCollapsed, sections: s.sections, unpinned: s.unpinned, dockH: s.dockH })); } catch { /* sin almacenamiento */ }
}
