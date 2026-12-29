import { create } from "zustand";
import { setOwnReducedMotion } from "./anim/reduced";
import { watchSystemTransparency } from "./chrome/transparency";

/** Apariencia: tema de acento, tinte del modo y sonidos y movimiento. Solo visual; se recuerda entre sesiones (no entra en el .estudio). */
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
  set(p: Partial<Pick<AppearanceState, "accent" | "tint" | "sounds" | "reduceMotion">>): void;
}

const KEY = "estudio.appearance.v1";
const load = (): Partial<AppearanceState> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
const saved = load();
const okAccent = (v: unknown): v is AccentTheme => v === "clasico" || v === "pastel" || v === "neon";

function apply(s: Pick<AppearanceState, "accent" | "tint" | "reduceMotion">) {
  setOwnReducedMotion(s.reduceMotion);
  if (typeof document === "undefined") return;
  const r = document.documentElement;
  r.dataset.accent = s.accent;
  r.dataset.tint = s.tint ? "on" : "off";
}

export const useAppearance = create<AppearanceState>((set, get) => ({
  accent: okAccent(saved.accent) ? saved.accent : "clasico",
  tint: saved.tint !== false,
  sounds: saved.sounds === true,
  reduceMotion: saved.reduceMotion === true,
  set(p) {
    set(p);
    const s = get();
    apply(s);
    try { localStorage.setItem(KEY, JSON.stringify({ accent: s.accent, tint: s.tint, sounds: s.sounds, reduceMotion: s.reduceMotion })); } catch { /* sin almacenamiento */ }
  },
}));
apply(useAppearance.getState());
/** «Reducir transparencia» del sistema deja opacas las superficies translúcidas. */
watchSystemTransparency((reduced) => {
  if (typeof document === "undefined") return;
  if (reduced) document.documentElement.dataset.transparency = "reduced"; else delete document.documentElement.dataset.transparency;
});
