import { create } from "zustand";
import { useMonitor } from "./monitor";
import { useApp } from "../store";
import { useTouch } from "../touch/touchStore";
import { runningInTauri } from "../platform";
import type { Perspective, Pt, Symmetry } from "./assist";
import type { HandMode } from "./hands";
import { drawFlag } from "./flag";

/** Modo de dibujo: el lienzo ocupa toda la pantalla y queda una sola cápsula. Solo interfaz. */
interface DrawState {
  active: boolean;
  hands: HandMode;
  collapsed: boolean;
  /** Posición elegida de la cápsula (px); `null` = lugar por defecto. */
  pos: { x: number; y: number } | null;
  /** Ayudas de la sesión: no se guardan, para no encontrarlas puestas por sorpresa otro día. */
  symmetry: Symmetry;
  spokes: number;
  perspective: Perspective;
  /** Puntos de fuga movidos a mano (coordenadas del documento); `null` = los de partida. */
  vps: Pt[] | null;
  /** Mantener quieto el lápiz endereza líneas y formas. */
  shapeAssist: boolean;
  /** Lo mismo con el pincel de Foto, fuera del modo: apagado de inicio para no torcer el trazo de quien no lo pidió. */
  shapePhoto: boolean;
  set(p: Partial<Pick<DrawState, "symmetry" | "spokes" | "perspective" | "vps" | "shapeAssist" | "shapePhoto">>): void;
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
  try { localStorage.setItem(KEY, JSON.stringify({ hands: s.hands, collapsed: s.collapsed, pos: s.pos, shapeAssist: s.shapeAssist, shapePhoto: s.shapePhoto })); } catch { /* sin almacenamiento */ }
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
  symmetry: "off",
  spokes: 6,
  perspective: "off",
  vps: null,
  shapeAssist: saved.shapeAssist !== false,
  shapePhoto: saved.shapePhoto === true,
  set(p) { set(p); persist(get()); },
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
    useMonitor.getState().stop();
    drawFlag.active = false;
    setImmersive(false);
    setTimeout(fit, 60);
  },
  setHands(hands) { set({ hands }); persist(get()); },
  setCollapsed(collapsed) { set({ collapsed }); persist(get()); },
  setPos(pos) { set({ pos }); persist(get()); },
}));

export function vanishingPoints(s: Pick<DrawState, "perspective" | "vps">, width: number, height: number): Pt[] {
  if (s.perspective === "off") return [];
  const base = s.perspective === "one" ? [{ x: width / 2, y: height / 2 }] : [{ x: width * 0.05, y: height / 2 }, { x: width * 0.95, y: height / 2 }];
  return base.map((p, i) => s.vps?.[i] ?? p);
}

// Fuera del editor o de Foto no hay modo de dibujo.
useApp.subscribe((s) => { if (useDraw.getState().active && (s.screen !== "editor" || s.workspace !== "foto" || !s.doc)) useDraw.getState().exit(); });
