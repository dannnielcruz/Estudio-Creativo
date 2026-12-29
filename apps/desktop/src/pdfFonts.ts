import { setFont } from "./canvasFont";
import { parseTrueType, primaryFamily, type TextLayer, type TTFont } from "@estudio/document";
import { storedFont } from "./projectFonts";
import { runningInTauri } from "./platform";
import { fontString, textMetrics } from "./render";

/**
 * Tipografías para el PDF vectorial: se busca el archivo de la familia (y de su negrita o cursiva) para incrustarlo y dejar
 * el texto como texto real. Escritorio: lo lee Rust de las carpetas de fuentes. Navegador: `queryLocalFonts` (Chromium).
 * Solo TrueType; si no se encuentra, no se puede incrustar o la licencia lo prohíbe, el texto se rasteriza como antes.
 */
const resolved = new Map<string, TTFont | null>();
const pending = new Map<string, Promise<TTFont | null>>();

export { primaryFamily };
const keyOf = (l: TextLayer) => `${(primaryFamily(l.fontFamily) ?? "").toLowerCase()}|${l.bold ? 1 : 0}|${l.italic ? 1 : 0}`;

async function load(family: string, bold: boolean, italic: boolean): Promise<TTFont | null> {
  // Si el equipo no la tiene, sirve la que viajó dentro del proyecto.
  return (await loadInstalled(family, bold, italic)) ?? (await loadStored(family, bold, italic));
}

async function loadStored(family: string, bold: boolean, italic: boolean): Promise<TTFont | null> {
  try { const f = await storedFont({ family, bold, italic }); return f ? parseTrueType(f.bytes, 0) : null; }
  catch { return null; }
}

async function loadInstalled(name: string, bold: boolean, italic: boolean): Promise<TTFont | null> {
  // La Inter de la app no se puede incrustar desde su archivo web: sirve la del equipo, si la tiene.
  const family = name === "Inter Variable" ? "Inter" : name;
  try {
    if (runningInTauri()) {
      const { invoke } = await import("@tauri-apps/api/core");
      const buf = await invoke<ArrayBuffer>("font_file", { family, bold, italic });
      const all = new Uint8Array(buf); if (all.length < 16) return null;
      const idx = new DataView(all.buffer, all.byteOffset, 4).getUint32(0, true);
      return parseTrueType(all.subarray(4), idx);
    }
    const q = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string; style: string; blob(): Promise<Blob> }[]> }).queryLocalFonts;
    if (!q) return null;
    const list = await q.call(window);
    const hit = list.find((f) => f.family.toLowerCase() === family.toLowerCase() && /bold|negrita/i.test(f.style) === bold && /italic|oblique|cursiva/i.test(f.style) === italic);
    return hit ? parseTrueType(new Uint8Array(await (await hit.blob()).arrayBuffer()), 0) : null;
  } catch { return null; }
}

/** Tipografía incrustable de una capa de texto, o null. */
export function fontForLayer(l: TextLayer): Promise<TTFont | null> {
  const fam = primaryFamily(l.fontFamily); if (!fam) return Promise.resolve(null);
  const k = keyOf(l);
  let p = pending.get(k);
  if (!p) { p = load(fam, l.bold, l.italic).then((f) => { resolved.set(k, f); return f; }); pending.set(k, p); }
  return p;
}

let ctx: CanvasRenderingContext2D | null = null;
/** Líneas, anchos y línea base del texto tal como lo dibuja la app (la tipografía ya debe estar resuelta con `fontForLayer`). */
export function pdfTextLayout(l: TextLayer) {
  const m = textMetrics(l);
  ctx ??= document.createElement("canvas").getContext("2d")!;
  setFont(ctx, fontString(l)); ctx.textBaseline = "top";
  const tm = ctx.measureText("x"); let baseline = -tm.alphabeticBaseline;
  if (!Number.isFinite(baseline) || baseline <= 0) { const f = resolved.get(keyOf(l)); baseline = f ? (f.ascender / f.unitsPerEm) * l.fontSize : l.fontSize * 0.9; }
  return { lines: m.lines, widths: m.widths, lh: m.lh, sp: m.sp, width: m.width, baseline };
}
