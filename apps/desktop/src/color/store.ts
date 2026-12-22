import { create } from "zustand";

const KEY = "estudio.color.v1";
const MAX_RECENT = 14;

interface Saved {
  recent: string[];
  harmony: string;
  format: string;
  compact: boolean;
}

function load(): Saved {
  const base: Saved = { recent: [], harmony: "analogous", format: "hex", compact: false };
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return base;
  }
}

/** Selector abierto desde un menú, sin botón propio. */
export interface ColorRequest {
  label: string;
  value: string;
  onChange(color: string): void;
  onCommit?(color: string): void;
}

interface ColorState extends Saved {
  request: ColorRequest | null;
  /** Solo hay un selector abierto a la vez. */
  openId: string | null;
  set(patch: Partial<Saved> & { openId?: string | null }): void;
  remember(color: string): void;
}

/** Preferencias y recientes del selector (del equipo, no del proyecto). */
export const useColor = create<ColorState>((set, get) => ({
  ...load(),
  openId: null,
  request: null,
  set(patch) {
    set(patch);
    const { recent, harmony, format, compact } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ recent, harmony, format, compact }));
    } catch {
      /* sin almacenamiento: solo dura la sesión */
    }
  },
  remember(color) {
    const c = color.toLowerCase();
    get().set({ recent: [c, ...get().recent.filter((x) => x !== c)].slice(0, MAX_RECENT) });
  },
}));

export const askColor = (request: ColorRequest) => useColor.setState({ request, openId: "request" });
