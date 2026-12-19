import { create } from "zustand";

/** Preferencias de entrada táctil / lápiz. Solo interfaz: no forman parte del documento. Se recuerdan entre sesiones. */
export type FingerMode = "pan" | "tool";

/** ¿Pantalla principalmente táctil (tablet)? En Android siempre; en escritorio solo con puntero grueso y sin ratón. */
export function detectTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  if (/Android/i.test(navigator.userAgent)) return true;
  return window.matchMedia?.("(pointer: coarse) and (hover: none)").matches ?? false;
}

interface TouchState {
  isTouch: boolean;
  /** Un dedo: mover la vista (por defecto) o usar la herramienta como un ratón. Dos dedos siempre mueven y hacen zoom. */
  fingerMode: FingerMode;
  /** Sombreado por inclinación: con el lápiz tumbado el trazo se ensancha. */
  tiltShading: boolean;
  setFingerMode(m: FingerMode): void;
  setTiltShading(v: boolean): void;
}

const KEY = "estudio.touch.v1";
const load = (): Partial<TouchState> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
const saved = load();

export const useTouch = create<TouchState>((set, get) => ({
  isTouch: detectTouchDevice(),
  fingerMode: saved.fingerMode === "tool" ? "tool" : "pan",
  tiltShading: !!saved.tiltShading,
  setFingerMode: (fingerMode) => { set({ fingerMode }); persist(get()); },
  setTiltShading: (tiltShading) => { set({ tiltShading }); persist(get()); },
}));

function persist(s: TouchState) {
  try { localStorage.setItem(KEY, JSON.stringify({ fingerMode: s.fingerMode, tiltShading: s.tiltShading })); } catch { /* sin almacenamiento */ }
}
