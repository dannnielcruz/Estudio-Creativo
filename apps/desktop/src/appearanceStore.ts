import { create } from "zustand";
import { setOwnReducedMotion } from "./anim/reduced";
import { watchSystemTransparency } from "./chrome/transparency";
import { appliedScale, applyUiScale, isUiScale, type UiScale } from "./uiScale";

/** Apariencia: tema de acento, tinte del modo y sonidos, movimiento, tamaño de la interfaz y alto contraste. Solo visual; se recuerda entre sesiones (no entra en el .estudio). */
export type AccentTheme = "clasico" | "pastel" | "neon";
export const ACCENT_THEMES: { id: AccentTheme; label: string; hint: string }[] = [
  { id: "clasico", label: "Clásico", hint: "Los colores de siempre" },
  { id: "pastel", label: "Pastel", hint: "Suaves y tranquilos" },
  { id: "neon", label: "Neón", hint: "Vivos y eléctricos" },
];

interface AppearanceState {
  accent: AccentTheme;
  /** Tinte tenue del modo en toda la interfaz. */
  tint: boolean;
  /** Sonidos sutiles: apagados por defecto. */
  sounds: boolean;
  /** Reducir movimiento en la app, además de lo que pida el sistema. */
  reduceMotion: boolean;
  /** Tamaño de toda la interfaz (1 = normal). */
  uiScale: UiScale;
  /** El que de verdad se aplicó: una ventana chica puede recortar el elegido. */
  shownScale: number;
  /** Alto contraste, además de lo que pida el sistema. */
  highContrast: boolean;
  set(p: Partial<Pick<AppearanceState, "accent" | "tint" | "sounds" | "reduceMotion" | "uiScale" | "highContrast">>): void;
}

const KEY = "estudio.appearance.v1";
const load = (): Partial<AppearanceState> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
const saved = load();
const okAccent = (v: unknown): v is AccentTheme => v === "clasico" || v === "pastel" || v === "neon";

const contrastQuery = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-contrast: more), (forced-colors: active)") : null);

function apply(s: Pick<AppearanceState, "accent" | "tint" | "reduceMotion" | "highContrast">) {
  setOwnReducedMotion(s.reduceMotion);
  if (typeof document === "undefined") return;
  const r = document.documentElement;
  r.dataset.accent = s.accent;
  r.dataset.tint = s.tint ? "on" : "off";
  if (s.highContrast || contrastQuery()?.matches) r.dataset.contrast = "high"; else delete r.dataset.contrast;
}

export const useAppearance = create<AppearanceState>((set, get) => ({
  accent: okAccent(saved.accent) ? saved.accent : "clasico",
  tint: saved.tint !== false,
  sounds: saved.sounds === true,
  reduceMotion: saved.reduceMotion === true,
  uiScale: isUiScale(saved.uiScale) ? saved.uiScale : 1,
  shownScale: 1,
  highContrast: saved.highContrast === true,
  set(p) {
    set(p);
    const s = get();
    apply(s);
    if (p.uiScale !== undefined) resize();
    try { localStorage.setItem(KEY, JSON.stringify({ accent: s.accent, tint: s.tint, sounds: s.sounds, reduceMotion: s.reduceMotion, uiScale: s.uiScale, highContrast: s.highContrast })); } catch { /* sin almacenamiento */ }
  },
}));
apply(useAppearance.getState());

/** Aplica el tamaño elegido; también al cambiar la ventana o girar la tablet (el recorte depende de ellas). */
function resize() {
  void applyUiScale(useAppearance.getState().uiScale).then((shownScale) => {
    if (useAppearance.getState().shownScale !== shownScale) useAppearance.setState({ shownScale });
  });
}
if (typeof window !== "undefined") {
  if (useAppearance.getState().uiScale !== 1) resize();
  window.addEventListener("resize", () => { if (useAppearance.getState().uiScale !== 1 || appliedScale() !== 1) resize(); });
  contrastQuery()?.addEventListener?.("change", () => apply(useAppearance.getState()));
}
/** «Reducir transparencia» del sistema deja opacas las superficies translúcidas. */
watchSystemTransparency((reduced) => {
  if (typeof document === "undefined") return;
  if (reduced) document.documentElement.dataset.transparency = "reduced"; else delete document.documentElement.dataset.transparency;
});
