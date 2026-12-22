import { create } from "zustand";
import type { StudioDocument } from "@estudio/document";

/** Preferencias de visualización de las guías (no se guardan en el documento): ocultas (⌘;) y bloqueadas (⌥⌘;). */
interface GuideState { hidden: boolean; locked: boolean; set(p: Partial<{ hidden: boolean; locked: boolean }>): void }
export const useGuides = create<GuideState>((set) => ({ hidden: false, locked: false, set: (p) => set(p) }));

/** Documento sin guías para el imán cuando están ocultas (las guías ocultas no atraen). */
export const snapDoc = (doc: StudioDocument): StudioDocument => (useGuides.getState().hidden && doc.guides?.length ? { ...doc, guides: [] } : doc);
export const toggleGuidesHidden = () => useGuides.getState().set({ hidden: !useGuides.getState().hidden });
export const toggleGuidesLocked = () => useGuides.getState().set({ locked: !useGuides.getState().locked });
