import { create } from "zustand";
import { setHistoryLimit } from "@estudio/document";
import { setBudgetMB } from "./raster";

/** Preferencias de este equipo que no tienen su propio almacén. No entran en el .estudio. */
export const HISTORY_STEPS = [30, 100, 200, 500] as const;
export const MEMORY_MB = [512, 1024, 2048, 4096] as const;
export interface Prefs {
  /** Pasos de deshacer que se conservan por proyecto. */
  historySteps: number;
  /** Memoria para las versiones de imagen del historial. */
  memoryMB: number;
  /** Separación de la cuadrícula al mostrarla, en píxeles del documento. */
  gridStep: number;
}
export const DEFAULT_PREFS: Prefs = { historySteps: 100, memoryMB: 1024, gridStep: 50 };

export function cleanPrefs(raw: unknown): Prefs {
  const o = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Prefs, unknown>>;
  const pick = (v: unknown, list: readonly number[], d: number) => (list.includes(v as number) ? (v as number) : d);
  const grid = typeof o.gridStep === "number" && Number.isFinite(o.gridStep) ? Math.min(500, Math.max(2, Math.round(o.gridStep))) : DEFAULT_PREFS.gridStep;
  return { historySteps: pick(o.historySteps, HISTORY_STEPS, DEFAULT_PREFS.historySteps), memoryMB: pick(o.memoryMB, MEMORY_MB, DEFAULT_PREFS.memoryMB), gridStep: grid };
}

const KEY = "estudio.prefs.v1";
const load = (): Prefs => { try { return cleanPrefs(JSON.parse(localStorage.getItem(KEY) ?? "{}")); } catch { return { ...DEFAULT_PREFS }; } };

function apply(p: Prefs) { setHistoryLimit(p.historySteps); setBudgetMB(p.memoryMB); }

interface PrefsState extends Prefs {
  open: boolean;
  show(open?: boolean): void;
  set(p: Partial<Prefs>): void;
}

export const usePrefs = create<PrefsState>((set, get) => ({
  ...load(),
  open: false,
  show: (open = true) => set({ open }),
  set(p) {
    const next = cleanPrefs({ ...get(), ...p });
    set(next);
    apply(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* sin almacenamiento */ }
  },
}));
apply(cleanPrefs(usePrefs.getState()));
