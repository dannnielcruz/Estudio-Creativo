import { create } from "zustand";
import type { WorkspaceId } from "../workspaces";
import { isRaster } from "../workspaces";

/**
 * Sustituto táctil de Mayús, Alt y Ctrl: botones visibles que se quedan pulsados y que, mientras lo están,
 * hacen que los toques sobre el área de trabajo lleguen como si la tecla estuviera apretada.
 */
export interface TouchMod {
  id: string;
  label: string;
  shift?: boolean;
  alt?: boolean;
  ctrl?: boolean;
  /** Solo durante el arrastre (lo que en escritorio se pulsa después de empezar). */
  onMove?: boolean;
  /** Se apaga solo tras el siguiente toque. */
  once?: boolean;
  /** No simula ninguna tecla: lo consulta el propio lienzo. */
  own?: boolean;
}

const m = (id: string, label: string, keys: Omit<TouchMod, "id" | "label">): TouchMod => ({ id, label, ...keys });
const add = m("add", "Sumar", { shift: true });
const subtract = m("subtract", "Restar", { alt: true });
const dup = m("dup", "Duplicar al arrastrar", { alt: true });
const straight = m("straight", "Línea recta", { shift: true, onMove: true });
const ratio = m("ratio", "Proporción", { shift: true, onMove: true });
const center = m("center", "Desde el centro", { alt: true, onMove: true });
const zoomOut = m("zoomout", "Alejar", { alt: true });

const PHOTO_SELECT = [add, subtract, m("square", "Cuadrado", { shift: true, onMove: true }), center];
const PHOTO: Record<string, TouchMod[]> = {
  move: [m("multi", "Varias capas", { ctrl: true }), dup, straight],
  marquee: PHOTO_SELECT,
  lasso: [add, subtract],
  wand: [add, subtract],
  polyLasso: [add, subtract],
  magLasso: [add, subtract],
  quickSelect: [add, subtract],
  shape: [ratio, center],
  clone: [m("source", "Elegir origen", { alt: true, once: true })],
  heal: [m("source", "Elegir origen", { alt: true, once: true })],
  eyedropper: [m("bgcolor", "Color de fondo", { alt: true })],
  zoom: [zoomOut],
  ruler: [m("angle", "Ángulos de 45°", { shift: true, onMove: true })],
};
const VECTOR: Record<string, TouchMod[]> = {
  move: [add, dup, straight, center],
  direct: [add, m("break", "Romper tirador", { alt: true })],
  width: [m("side", "Un solo lado", { alt: true })],
  pencil: [m("close", "Cerrar trazado", { alt: true })],
  shape: [ratio, center],
  builder: [m("erase", "Borrar región", { alt: true })],
  zoom: [zoomOut],
  ruler: [m("angle", "Ángulos de 45°", { shift: true, onMove: true })],
};
const UI_SELECT = [add, m("deep", "Elegir dentro", { ctrl: true }), dup, straight, m("measure", "Medir distancias", { own: true })];
const UI: Record<string, TouchMod[]> = {
  move: UI_SELECT,
  frame: [ratio, center],
  rect: [ratio, center],
  ellipse: [ratio, center],
};
const TRANSFORM = [ratio, center];

/** Los botones que tienen sentido con este modo y herramienta. */
export function modsFor(ws: WorkspaceId, tool: string, transforming = false): TouchMod[] {
  if (transforming) return TRANSFORM;
  if (isRaster(ws)) return PHOTO[tool] ?? [];
  if (ws === "vector") return VECTOR[tool] ?? [];
  if (ws === "ui") return UI[tool] ?? [];
  if (ws === "video") return [add];
  if (ws === "motion") return [add, straight];
  if (ws === "revelado") return [m("multi", "Varias fotos", { ctrl: true }), m("range", "Rango", { shift: true }), m("stack", "Sumar ajuste", { alt: true })];
  return [];
}

interface ModState {
  active: TouchMod[];
  toggle(mod: TouchMod): void;
  clear(): void;
}
export const useMods = create<ModState>((set, get) => ({
  active: [],
  toggle: (mod) => {
    const cur = get().active;
    set({ active: cur.some((x) => x.id === mod.id) ? cur.filter((x) => x.id !== mod.id) : [...cur, mod] });
  },
  clear: () => get().active.length && set({ active: [] }),
}));

const KEYS = { shift: "shiftKey", alt: "altKey", ctrl: "ctrlKey" } as const;

/** Marca el evento como si las teclas pulsadas en pantalla estuvieran apretadas. */
export function applyMods(e: Event, active: TouchMod[]) {
  for (const mod of active) {
    if (mod.own || (mod.onMove && e.type === "pointerdown")) continue;
    for (const k of ["shift", "alt", "ctrl"] as const) if (mod[k]) Object.defineProperty(e, KEYS[k], { configurable: true, get: () => true });
  }
}

/** Escucha antes que nadie en el área de trabajo. Devuelve cómo quitarlo. */
export function startTouchMods(): () => void {
  const handle = (e: Event) => {
    const { active } = useMods.getState();
    const t = e.target as Element | null;
    if (!active.length || !t?.closest?.(".ws") || t.closest(".toolbar,.optionsbar,.mod-bar,input,textarea,select")) return;
    applyMods(e, active);
    // Después de que la herramienta haya leído el toque.
    if (e.type === "pointerup" && active.some((x) => x.once)) window.setTimeout(() => useMods.setState((s) => ({ active: s.active.filter((x) => !x.once) })), 0);
  };
  const types = ["pointerdown", "pointermove", "pointerup", "click", "drop"];
  types.forEach((n) => window.addEventListener(n, handle, true));
  return () => types.forEach((n) => window.removeEventListener(n, handle, true));
}
