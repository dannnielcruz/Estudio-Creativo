import { create } from "zustand";

/** Preferencias de entrada táctil / lápiz. Solo interfaz: no forman parte del documento. Se recuerdan entre sesiones. */
export type FingerMode = "pan" | "tool";
/** Modo tablet: automático (según la pantalla), forzado o desactivado. `?tablet=1` en la dirección lo fuerza (pruebas). */
export type TabletMode = "auto" | "on" | "off";

/** ¿Pantalla principalmente táctil (tablet)? En Android siempre; en escritorio solo con puntero grueso y sin ratón. */
export function detectTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  if (/Android/i.test(navigator.userAgent)) return true;
  return window.matchMedia?.("(pointer: coarse) and (hover: none)").matches ?? false;
}

/** Tiempo sin ratón tras el que un toque o el lápiz devuelve la interfaz de tablet (DeX desconectado o ratón guardado). */
export const MOUSE_IDLE_MS = 90_000;

/** Interfaz efectiva: «tablet» solo si se fuerza, o en automático con pantalla táctil principal y sin ratón en uso (Samsung DeX = ratón → escritorio). */
export function layoutFor(mode: TabletMode, touchPrimary: boolean, mouseActive: boolean): "tablet" | "desktop" {
  if (mode === "on") return "tablet";
  if (mode === "off") return "desktop";
  return touchPrimary && !mouseActive ? "tablet" : "desktop";
}

/** Samsung DeX (o una tablet con la interfaz de escritorio): Android sin la interfaz de tablet. */
export const isDexLayout = (isTouch: boolean, userAgent: string) => !isTouch && /Android/i.test(userAgent);

/** ¿El equipo tiene pantalla táctil o lápiz (aunque ahora use ratón)? Muestra los controles de dedo y lápiz en el escritorio de DeX. */
export function detectTouchCapable(): boolean {
  if (typeof window === "undefined") return false;
  return detectTouchDevice() || (window.matchMedia?.("(any-pointer: coarse)").matches ?? false);
}

interface TouchState {
  /** Valor efectivo de «interfaz de tablet» (según `tabletMode`). */
  isTouch: boolean;
  tabletMode: TabletMode;
  /** Hay (o hubo hace poco) un ratón en uso: típico de Samsung DeX. */
  mouseActive: boolean;
  /** Pantalla táctil o lápiz presentes, con o sin interfaz de tablet. */
  touchCapable: boolean;
  /** Panel lateral desplegado como cajón (solo en tablet). */
  drawer: "left" | "right" | null;
  setTabletMode(m: TabletMode): void;
  setMouseActive(v: boolean): void;
  setDrawer(d: "left" | "right" | null): void;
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
function initialMode(): TabletMode {
  if (typeof location !== "undefined" && new URLSearchParams(location.search).get("tablet") === "1") return "on";
  return saved.tabletMode === "on" || saved.tabletMode === "off" ? saved.tabletMode : "auto";
}

export const useTouch = create<TouchState>((set, get) => ({
  isTouch: layoutFor(initialMode(), detectTouchDevice(), false) === "tablet",
  mouseActive: false,
  touchCapable: detectTouchCapable(),
  tabletMode: initialMode(),
  drawer: null,
  setTabletMode: (tabletMode) => { set({ tabletMode, isTouch: layoutFor(tabletMode, detectTouchDevice(), get().mouseActive) === "tablet", drawer: null }); persist(get()); },
  setMouseActive: (mouseActive) => { if (mouseActive === get().mouseActive) return; set({ mouseActive, isTouch: layoutFor(get().tabletMode, detectTouchDevice(), mouseActive) === "tablet", drawer: null }); },
  setDrawer: (drawer) => set({ drawer }),
  fingerMode: saved.fingerMode === "tool" ? "tool" : "pan",
  tiltShading: !!saved.tiltShading,
  setFingerMode: (fingerMode) => { set({ fingerMode }); persist(get()); },
  setTiltShading: (tiltShading) => { set({ tiltShading }); persist(get()); },
}));

function persist(s: TouchState) {
  try { localStorage.setItem(KEY, JSON.stringify({ fingerMode: s.fingerMode, tiltShading: s.tiltShading, tabletMode: s.tabletMode })); } catch { /* sin almacenamiento */ }
}

/** Detecta el ratón (DeX, tablet con ratón Bluetooth) y su ausencia: el ratón pasa a escritorio; un toque o el lápiz tras un rato sin ratón, a tablet. */
if (typeof window !== "undefined" && detectTouchDevice()) {
  let lastMouse = 0;
  window.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { lastMouse = performance.now(); useTouch.getState().setMouseActive(true); } }, { capture: true, passive: true });
  window.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") { lastMouse = performance.now(); return; }
    if (useTouch.getState().mouseActive && performance.now() - lastMouse > MOUSE_IDLE_MS) useTouch.getState().setMouseActive(false);
  }, { capture: true, passive: true });
}
