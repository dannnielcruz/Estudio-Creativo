import { create } from "zustand";
import { useApp } from "../store";
import { useTouch } from "../touch/touchStore";
import { runningInTauri } from "../platform";
import type { HandMode } from "./hands";
import { drawFlag } from "./flag";

/** Modo de dibujo: el lienzo ocupa toda la pantalla y queda una sola cápsula. Solo interfaz. */
interface DrawState {
  active: boolean;
  hands: HandMode;
  collapsed: boolean;
  /** Posición elegida de la cápsula (px); `null` = lugar por defecto. */
  pos: { x: number; y: number } | null;
  enter(): void;
  exit(): void;
  setHands(h: HandMode): void;
  setCollapsed(v: boolean): void;
  setPos(p: DrawState["pos"]): void;
}

const KEY = "estudio.draw.v1";
const load = (): Partial<DrawState> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
const saved = load();
const persist = (s: DrawState) => {
  try { localStorage.setItem(KEY, JSON.stringify({ hands: s.hands, collapsed: s.collapsed, pos: s.pos })); } catch { /* sin almacenamiento */ }
};

/** Oculta las barras de Android (necesita código nativo: la WebView no admite pantalla completa). */
function setImmersive(on: boolean) {
  if (!runningInTauri() || !/Android/i.test(navigator.userAgent)) return;
  void import("@tauri-apps/api/core").then(({ invoke }) => invoke("set_immersive", { on })).catch(() => undefined);
}

const fit = () => { const a = useApp.getState(); a.setView({ fitted: true, rot: 0 }); };

export const useDraw = create<DrawState>((set, get) => ({
  active: false,
  hands: saved.hands === "pen" || saved.hands === "finger" ? saved.hands : "gestures",
  collapsed: !!saved.collapsed,
  pos: saved.pos ?? null,
  enter() {
    const app = useApp.getState();
    if (!app.doc) return;
    if (app.workspace !== "foto") app.switchWorkspace("foto");
    useApp.getState().setTool("brush");
    useTouch.getState().setDrawer(null);
    set({ active: true });
    drawFlag.active = true;
    setImmersive(true);
    // El lienzo cambia de tamaño al ocultar las barras: se ajusta después.
    setTimeout(fit, 60);
  },
  exit() {
    set({ active: false });
    drawFlag.active = false;
    setImmersive(false);
    setTimeout(fit, 60);
  },
  setHands(hands) { set({ hands }); persist(get()); },
  setCollapsed(collapsed) { set({ collapsed }); persist(get()); },
  setPos(pos) { set({ pos }); persist(get()); },
}));

// Fuera del editor o de Foto no hay modo de dibujo.
useApp.subscribe((s) => { if (useDraw.getState().active && (s.screen !== "editor" || s.workspace !== "foto" || !s.doc)) useDraw.getState().exit(); });
