import { create } from "zustand";
import { useMonitor } from "./monitor";
import { useApp } from "../store";
import { useTouch } from "../touch/touchStore";
import { runningInTauri } from "../platform";
import type { Perspective, Pt, Symmetry } from "./assist";
import type { HandMode } from "./hands";
import { drawFlag } from "./flag";
import type { WorkspaceId } from "../workspaces";

/** Modo de trabajo Dibujo: lienzo, cápsula de herramientas y panel de capas. Aquí solo vive el estado de interfaz. */
interface DrawState {
  /** Estamos en el modo Dibujo (sigue al modo de la app). */
  active: boolean;
  /** Lienzo completo: sin barra superior ni panel. */
  full: boolean;
  /** Panel de capas fijo a la derecha. */
  layers: boolean;
  /** Modo desde el que se entró con «Dibujar»; `null` si se llegó por las pestañas. */
  from: WorkspaceId | null;
  setFull(v: boolean): void;
  toggleLayers(): void;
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
  try { localStorage.setItem(KEY, JSON.stringify({ hands: s.hands, collapsed: s.collapsed, layers: s.layers, pos: s.pos, shapeAssist: s.shapeAssist, shapePhoto: s.shapePhoto })); } catch { /* sin almacenamiento */ }
};

/** Oculta las barras de Android (necesita código nativo: la WebView no admite pantalla completa). */
function setImmersive(on: boolean) {
  if (!runningInTauri() || !/Android/i.test(navigator.userAgent)) return;
  void import("@tauri-apps/api/core").then(({ invoke }) => invoke("set_immersive", { on })).catch(() => undefined);
}

const fit = () => { const a = useApp.getState(); a.setView({ fitted: true, rot: 0 }); };

/** En pantallas angostas el panel empieza cerrado para no tapar el lienzo. */
const roomy = () => typeof window !== "undefined" && window.innerWidth >= 900;

export const useDraw = create<DrawState>((set, get) => ({
  active: false,
  full: false,
  layers: typeof saved.layers === "boolean" ? saved.layers : roomy(),
  from: null,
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
    if (!app.doc || app.workspace === "dibujo") return;
    set({ from: app.workspace });
    app.switchWorkspace("dibujo");
    useApp.getState().setTool("brush");
  },
  exit() { useApp.getState().switchWorkspace(get().from ?? "foto"); },
  setFull(full) {
    if (!get().active || get().full === full) return;
    set({ full });
    setImmersive(full);
    // El lienzo cambia de tamaño al ocultar las barras: se ajusta después.
    setTimeout(fit, 60);
  },
  toggleLayers() { set({ layers: !get().layers }); persist(get()); },
  setHands(hands) { set({ hands }); persist(get()); },
  setCollapsed(collapsed) { set({ collapsed }); persist(get()); },
  setPos(pos) { set({ pos }); persist(get()); },
}));

export function vanishingPoints(s: Pick<DrawState, "perspective" | "vps">, width: number, height: number): Pt[] {
  if (s.perspective === "off") return [];
  const base = s.perspective === "one" ? [{ x: width / 2, y: height / 2 }] : [{ x: width * 0.05, y: height / 2 }, { x: width * 0.95, y: height / 2 }];
  return base.map((p, i) => s.vps?.[i] ?? p);
}

// El modo se enciende y se apaga siguiendo al modo de la app (pestañas, atajos, buscador u otra pestaña de proyecto).
useApp.subscribe((s) => {
  const on = s.screen === "editor" && s.workspace === "dibujo" && !!s.doc;
  const d = useDraw.getState();
  if (on === d.active) return;
  drawFlag.active = on;
  if (on) { useDraw.setState({ active: true }); useTouch.getState().setDrawer(null); return; }
  if (d.full) setImmersive(false);
  useMonitor.getState().stop();
  useDraw.setState({ active: false, full: false, from: null });
});
