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
  /** Superficies opacas, además de lo que pida el sistema. */
  reduceTransparency: boolean;
  set(p: Partial<Pick<AppearanceState, "accent" | "tint" | "sounds" | "reduceMotion" | "reduceTransparency">>): void;
}

const KEY = "estudio.appearance.v1";
const load = (): Partial<AppearanceState> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
const saved = load();
const okAccent = (v: unknown): v is AccentTheme => v === "clasico" || v === "pastel" || v === "neon";

/** Lo que pide el sistema (media query o, en Mac, la preferencia de Accesibilidad). */
let systemOpaque = false;
function applyTransparency(own: boolean) {
  if (typeof document === "undefined") return;
  const r = document.documentElement;
  if (own || systemOpaque) r.dataset.transparency = "reduced"; else delete r.dataset.transparency;
}

function apply(s: Pick<AppearanceState, "accent" | "tint" | "reduceMotion" | "reduceTransparency">) {
  applyTransparency(s.reduceTransparency);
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
  reduceTransparency: saved.reduceTransparency === true,
  set(p) {
    set(p);
    const s = get();
    apply(s);
    try { localStorage.setItem(KEY, JSON.stringify({ accent: s.accent, tint: s.tint, sounds: s.sounds, reduceMotion: s.reduceMotion, reduceTransparency: s.reduceTransparency })); } catch { /* sin almacenamiento */ }
  },
}));
apply(useAppearance.getState());
watchSystemTransparency((v) => { systemOpaque = v; applyTransparency(useAppearance.getState().reduceTransparency); });
