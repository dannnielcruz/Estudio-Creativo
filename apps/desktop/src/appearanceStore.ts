import { create } from "zustand";
import { setOwnReducedMotion } from "./anim/reduced";
import { watchSystemTransparency } from "./chrome/transparency";
import { AUTO_KEY, watchGlassFluency } from "./chrome/glassPerf";

/** Apariencia: tema de acento, tinte del modo y sonidos y movimiento. Solo visual; se recuerda entre sesiones (no entra en el .estudio). */
export type AccentTheme = "clasico" | "pastel" | "neon";
export const ACCENT_THEMES: { id: AccentTheme; label: string; hint: string }[] = [
  { id: "clasico", label: "Clásico", hint: "Los colores de siempre" },
  { id: "pastel", label: "Pastel", hint: "Suaves y tranquilos" },
  { id: "neon", label: "Neón", hint: "Vivos y eléctricos" },
];

export type GlassChoice = "auto" | "always" | "opaque";

interface AppearanceState {
  accent: AccentTheme;
  /** Tinte tenue del modo en toda la interfaz. */
  tint: boolean;
  /** Sonidos sutiles: apagados por defecto. */
  sounds: boolean;
  /** Reducir movimiento en la app, además de lo que pida el sistema. */
  reduceMotion: boolean;
  /** Cristal sobre el lienzo. «auto» pasa a opaco si este equipo no lo mueve con fluidez. El sistema manda siempre. */
  glass: GlassChoice;
  set(p: Partial<Pick<AppearanceState, "accent" | "tint" | "sounds" | "reduceMotion" | "glass">>): void;
}

const KEY = "estudio.appearance.v1";
const load = (): Partial<AppearanceState> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
const saved = load();
const okAccent = (v: unknown): v is AccentTheme => v === "clasico" || v === "pastel" || v === "neon";

/** Lo que pide el sistema (media query o, en Mac, la preferencia de Accesibilidad). */
let systemOpaque = false;
const readVerdict = () => { try { return localStorage.getItem(AUTO_KEY) === "opaque"; } catch { return false; } };
/** La app midió que en este equipo el cristal no se mueve con fluidez. */
let slowDevice = readVerdict();
function applyTransparency(glass: GlassChoice) {
  if (typeof document === "undefined") return;
  const r = document.documentElement;
  if (systemOpaque || glass === "opaque" || (glass === "auto" && slowDevice)) r.dataset.transparency = "reduced"; else delete r.dataset.transparency;
}

function apply(s: Pick<AppearanceState, "accent" | "tint" | "reduceMotion" | "glass">) {
  applyTransparency(s.glass);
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
  glass: saved.glass === "always" || saved.glass === "opaque" ? saved.glass : "auto",
  set(p) {
    // Volver a elegir «Automático» descarta lo medido y vuelve a medir.
    if (p.glass === "auto") { slowDevice = false; try { localStorage.removeItem(AUTO_KEY); } catch { /* sin almacenamiento */ } }
    set(p);
    const s = get();
    apply(s);
    try { localStorage.setItem(KEY, JSON.stringify({ accent: s.accent, tint: s.tint, sounds: s.sounds, reduceMotion: s.reduceMotion, glass: s.glass })); } catch { /* sin almacenamiento */ }
  },
}));
apply(useAppearance.getState());
watchSystemTransparency((v) => { systemOpaque = v; applyTransparency(useAppearance.getState().glass); });
watchGlassFluency({
  active: () => useAppearance.getState().glass === "auto" && !systemOpaque && !slowDevice,
  onSlow() {
    slowDevice = true;
    try { localStorage.setItem(AUTO_KEY, "opaque"); } catch { /* sin almacenamiento */ }
    applyTransparency(useAppearance.getState().glass);
  },
});
