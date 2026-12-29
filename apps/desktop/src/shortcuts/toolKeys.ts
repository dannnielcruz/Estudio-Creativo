import { create } from "zustand";

/** Teclas de herramienta personalizables: una letra por herramienta, por modo. Se guardan en este equipo. */
export type ToolSpace = "foto" | "vector" | "ui";

export const TOOL_DEFAULTS: Record<ToolSpace, Record<string, string>> = {
  foto: { move: "v", marquee: "m", brush: "b", eraser: "e", text: "t", shape: "u", crop: "c", zoom: "z", hand: "h", lasso: "l", wand: "w", gradient: "g", bucket: "k", eyedropper: "i", clone: "s", smudge: "r", dodge: "o", spot: "j", heal: "q", redeye: "y" },
  vector: { move: "v", direct: "a", pen: "p", pencil: "n", shape: "u", text: "t", artboard: "o", hand: "h", zoom: "z", livepaint: "k" },
  ui: { move: "v", frame: "f", rect: "r", ellipse: "o", line: "l", text: "t", hand: "h" },
};

const STORE_KEY = "estudio.toolkeys.v1";
type Overrides = Partial<Record<ToolSpace, Record<string, string>>>;
const load = (): Overrides => { try { const o = JSON.parse(localStorage.getItem(STORE_KEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; } };
const save = (o: Overrides) => { try { localStorage.setItem(STORE_KEY, JSON.stringify(o)); } catch { /* sin almacenamiento */ } };

interface ToolKeyState {
  overrides: Overrides;
  /** Asigna una letra a una herramienta; si otra del mismo modo la tenía, intercambian. */
  setKey(space: ToolSpace, tool: string, key: string): void;
  reset(space?: ToolSpace): void;
}

/** Mapa efectivo herramienta → letra de un modo (valores por omisión con los cambios encima). */
export const effectiveKeys = (space: ToolSpace, o: Overrides = useToolKeys.getState().overrides): Record<string, string> => ({ ...TOOL_DEFAULTS[space], ...(o[space] ?? {}) });

export const useToolKeys = create<ToolKeyState>((set, get) => ({
  overrides: load(),
  setKey(space, tool, key) {
    const k = key.toLowerCase();
    if (!/^[a-z]$/.test(k) || !(tool in TOOL_DEFAULTS[space])) return;
    const cur = effectiveKeys(space, get().overrides);
    const old = cur[tool];
    const other = Object.keys(cur).find((t) => t !== tool && cur[t] === k);
    const next = { ...cur, [tool]: k, ...(other ? { [other]: old } : {}) };
    const o = { ...get().overrides, [space]: next };
    save(o); set({ overrides: o });
  },
  reset(space) {
    const o = { ...get().overrides }; if (space) delete o[space]; else for (const s of Object.keys(o) as ToolSpace[]) delete o[s];
    save(o); set({ overrides: o });
  },
}));

/** Letra (mayúscula) de una herramienta, para etiquetas; vacío si no tiene letra. */
export const keyLabel = (space: ToolSpace, tool: string): string | null => { const k = effectiveKeys(space)[tool]; return k ? k.toUpperCase() : null; };
/** Herramienta que corresponde a una letra en un modo. */
export const toolForKey = (space: ToolSpace, key: string): string | null => { const m = effectiveKeys(space); return Object.keys(m).find((t) => m[t] === key.toLowerCase()) ?? null; };
/** Hook para que las barras de herramientas se redibujen al cambiar las teclas. */
export const useEffectiveKeys = (space: ToolSpace) => { const o = useToolKeys((s) => s.overrides); return effectiveKeys(space, o); };

export const TOOL_LABELS: Record<ToolSpace, Record<string, string>> = {
  foto: { move: "Mover", marquee: "Selección", brush: "Pincel", eraser: "Borrador", text: "Texto", shape: "Formas", crop: "Recortar", zoom: "Zoom", hand: "Mano", lasso: "Lazo", wand: "Varita mágica", gradient: "Degradado", bucket: "Bote de pintura", eyedropper: "Cuentagotas", clone: "Sello de clonar", smudge: "Dedo", dodge: "Esquivar y quemar", spot: "Curación puntual", heal: "Pincel corrector", redeye: "Ojos rojos" },
  vector: { move: "Selección", direct: "Selección directa", pen: "Pluma", pencil: "Lápiz", shape: "Formas", text: "Texto", artboard: "Mesas de trabajo", hand: "Mano", zoom: "Zoom" },
  ui: { move: "Mover", frame: "Frame", rect: "Rectángulo", ellipse: "Elipse", line: "Línea", text: "Texto", hand: "Mano" },
};
