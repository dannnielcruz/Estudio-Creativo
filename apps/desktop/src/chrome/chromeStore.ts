import { create } from "zustand";
import type { Stop } from "../touch/sheet";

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
  /** Hoja inferior (tablet en vertical): altura elegida por proyecto, pestaña por modo y alto mientras se arrastra. */
  sheets: Record<string, Stop>;
  sheetTabs: Record<string, string>;
  sheetDrag: number | null;
  setSheet(docId: string, stop: Stop): void;
  setSheetTab(workspace: string, tab: string): void;
  setSheetDrag(h: number | null): void;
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
  sheets: saved.sheets ?? {},
  sheetTabs: saved.sheetTabs ?? {},
  sheetDrag: null,
  setSheet: (docId, stop) => { set({ sheets: { ...get().sheets, [docId]: stop } }); persist(get()); },
  setSheetTab: (workspace, tab) => { set({ sheetTabs: { ...get().sheetTabs, [workspace]: tab } }); persist(get()); },
  setSheetDrag: (sheetDrag) => set({ sheetDrag }),
  // Al desanclar queda abierto, para que se vea de dónde sale después.
  setPinned: (side, pinned) => { set({ unpinned: { ...get().unpinned, [side]: !pinned }, peek: pinned ? null : side }); persist(get()); },
  setPeek: (peek) => set({ peek }),
  setFocus: (focus) => set({ focus }),
  togglePanel: () => { set({ panelCollapsed: !get().panelCollapsed }); persist(get()); },
  setSection: (key, open) => { set({ sections: { ...get().sections, [key]: open } }); persist(get()); },
}));

function persist(s: ChromeState) {
  try { localStorage.setItem(KEY, JSON.stringify({ panelHidden: s.panelCollapsed, sections: s.sections, unpinned: s.unpinned, sheets: s.sheets, sheetTabs: s.sheetTabs })); } catch { /* sin almacenamiento */ }
}
