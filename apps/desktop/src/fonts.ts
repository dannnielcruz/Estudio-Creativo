import { setFont } from "./canvasFont";
import { APP_INTER, SYSTEM_INTER } from "@estudio/document";
import { create } from "zustand";
import { runningInTauri } from "./platform";

/** Tipografías que se prueban en el equipo (macOS, Windows y las más comunes de diseño). */
const CANDIDATES = [
  "Arial", "Arial Black", "Arial Narrow", "Avenir", "Avenir Next", "Baskerville", "Bodoni 72", "Book Antiqua", "Bookman Old Style", "Calibri", "Cambria", "Candara", "Century Gothic", "Chalkboard SE", "Chalkduster",
  "Cochin", "Comic Sans MS", "Consolas", "Constantia", "Copperplate", "Corbel", "Courier", "Courier New", "Didot", "DIN Alternate", "Eurostile", "Futura", "Garamond", "Geneva", "Georgia", "Gill Sans", "Gill Sans MT",
  "Helvetica", "Helvetica Neue", "Hoefler Text", "Impact", "Lucida Console", "Lucida Grande", "Lucida Sans Unicode", "Marker Felt", "Menlo", "Monaco", "Montserrat", "Noteworthy", "Optima", "Palatino", "Palatino Linotype",
  "Papyrus", "Perpetua", "Phosphate", "Rockwell", "Segoe Print", "Segoe Script", "Segoe UI", "SignPainter", "Skia", "Snell Roundhand", "Tahoma", "Times", "Times New Roman", "Trebuchet MS", "Verdana", "Zapfino",
  "American Typewriter", "Andale Mono", "Apple Chancery", "Big Caslon", "Brush Script MT", "Charter", "Damascus", "Franklin Gothic Medium", "Gabriola", "Ink Free", "Javanese Text", "Malgun Gothic", "Microsoft Sans Serif",
  "MS Gothic", "Mongolian Baiti", "Myanmar Text", "Nirmala UI", "Sitka Text", "SF Pro Text", "SF Pro Display", "SF Mono", "New York", "Roboto", "Open Sans", "Lato", "Source Sans Pro", "Source Code Pro", "Fira Sans", "Fira Code",
  "Noto Sans", "Noto Serif", "Ubuntu", "DejaVu Sans", "DejaVu Serif", "Liberation Sans", "Liberation Serif", "Inter", "Poppins", "Playfair Display", "Oswald", "Raleway", "Merriweather", "PT Sans", "PT Serif", "Cooper Black",
  "Bradley Hand", "Herculanum", "Luminari", "Trattatello", "Party LET", "Academy Engraved LET", "Arial Rounded MT Bold", "Hiragino Sans", "PingFang SC", "STHeiti", "Yu Gothic", "Meiryo", "SimSun", "Microsoft YaHei",
];

/** Genéricas del navegador que siempre existen. */
export const BASE_FONTS = [APP_INTER, "Georgia, serif", "'Courier New', monospace", "Impact, sans-serif", "'Trebuchet MS', sans-serif"];

/** `true` si la tipografía está instalada: su ancho difiere del de una genérica de respaldo. */
export function fontInstalled(name: string, ctx: CanvasRenderingContext2D): boolean {
  const sample = "mmmmmmmmmmlliWWW@#0123456789áéíóñ";
  return ["monospace", "serif", "sans-serif"].some((fb) => {
    setFont(ctx, `72px ${fb}`); const w0 = ctx.measureText(sample).width;
    setFont(ctx, `72px "${name}", ${fb}`); return ctx.measureText(sample).width !== w0;
  });
}

interface FontState {
  /** Familias instaladas, ordenadas. */
  families: string[]; loaded: boolean; canQuery: boolean;
  load(): void;
  /** Añade a la lista una familia que llegó dentro de un proyecto. */
  add(family: string): void;
  remove(family: string): void;
  /** Pide permiso al sistema para leer todas las tipografías (Local Font Access, donde exista). */
  queryAll(): Promise<void>;
}

type QueryFn = () => Promise<{ family: string }[]>;
const queryFn = (): QueryFn | null => { const q = (globalThis as { queryLocalFonts?: QueryFn }).queryLocalFonts; return typeof q === "function" ? q.bind(globalThis) : null; };

export const useFonts = create<FontState>((set, get) => ({
  families: [], loaded: false, canQuery: !!queryFn() || runningInTauri(),
  load() {
    if (get().loaded || typeof document === "undefined") return;
    if (runningInTauri()) void get().queryAll();
    const ctx = document.createElement("canvas").getContext("2d");
    const found = ctx ? CANDIDATES.filter((f) => fontInstalled(f, ctx)) : [];
    set({ families: [...new Set(found)].sort((a, b) => a.localeCompare(b)), loaded: true });
  },
  add(family) {
    if (!get().families.includes(family)) set({ families: [...get().families, family].sort((a, b) => a.localeCompare(b)) });
  },
  remove(family) { set({ families: get().families.filter((f) => f !== family) }); },
  async queryAll() {
    try {
      // En la app de escritorio la lista sale de Rust (WKWebView y WebView2 no tienen queryLocalFonts).
      let names: string[];
      if (runningInTauri()) { const { invoke } = await import("@tauri-apps/api/core"); names = await invoke<string[]>("system_fonts"); }
      else { const q = queryFn(); if (!q) return; names = (await q()).map((f) => f.family); }
      set({ families: [...new Set([...get().families, ...names])].sort((a, b) => a.localeCompare(b)), loaded: true });
    } catch { /* permiso denegado: se queda la lista probada */ }
  },
}));

/** Valor CSS de una familia (con comillas y respaldo). */
export const cssFamily = (name: string) => (/[,]/.test(name) ? name : `'${name.replace(/'/g, "")}', sans-serif`);
/** Nombre corto para mostrar de un valor CSS. */
export const familyLabel = (css: string) => (css === SYSTEM_INTER ? "Inter (del equipo)" : css.split(",")[0].replace(/['"]/g, "").replace("Inter Variable", "Inter").trim());
