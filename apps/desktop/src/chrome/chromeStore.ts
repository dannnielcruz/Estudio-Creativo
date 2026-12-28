import { create } from "zustand";

/** Estado puramente visual del chrome (no es parte del documento ni del historial). Se recuerda entre sesiones. */
interface ChromeState {
  /** Modo enfoque: oculta barra, herramientas y paneles. */
  focus: boolean;
  /** Panel derecho colapsado. */
  panelCollapsed: boolean;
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
  setFocus: (focus) => set({ focus }),
  togglePanel: () => { set({ panelCollapsed: !get().panelCollapsed }); persist(get()); },
  setSection: (key, open) => { set({ sections: { ...get().sections, [key]: open } }); persist(get()); },
}));

function persist(s: ChromeState) {
  try { localStorage.setItem(KEY, JSON.stringify({ panelHidden: s.panelCollapsed, sections: s.sections })); } catch { /* sin almacenamiento */ }
}
