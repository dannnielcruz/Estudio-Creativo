/** Exportación en lote: nombres de salida y colocación de la marca de agua. */

/** Caracteres que Windows, Mac o Android no admiten en un nombre de archivo. */
export function safeName(name: string): string {
  // eslint-disable-next-line no-control-regex
  let n = name.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim().replace(/^\.+|[. ]+$/g, "").slice(0, 120);
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n)) n += "-1";
  return n || "foto";
}

export interface NameInput { name: string; index: number; total: number; date: string | null }
/** `{nombre}`, `{n}` (número con ceros) y `{fecha}` (AAAA-MM-DD de la toma). */
export function outputName(template: string, i: NameInput): string {
  const n = String(i.index + 1).padStart(Math.max(2, String(i.total).length), "0");
  const t = template.trim() || "{nombre}";
  return safeName(t.replace(/\{nombre\}/gi, i.name).replace(/\{n\}/gi, n).replace(/\{fecha\}/gi, i.date ?? "sin-fecha"));
}

/** Nombre libre dentro del lote: `foto.jpg`, `foto-2.jpg`… (sin distinguir mayúsculas). */
export function uniqueName(taken: Set<string>, base: string, ext: string): string {
  let name = `${base}.${ext}`;
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base}-${i}.${ext}`;
  taken.add(name.toLowerCase());
  return name;
}

export type WatermarkPosition = "nw" | "n" | "ne" | "w" | "c" | "e" | "sw" | "s" | "se" | "tile";
export const WATERMARK_POSITIONS: { id: WatermarkPosition; label: string }[] = [
  { id: "se", label: "Abajo a la derecha" }, { id: "sw", label: "Abajo a la izquierda" }, { id: "s", label: "Abajo al centro" },
  { id: "ne", label: "Arriba a la derecha" }, { id: "nw", label: "Arriba a la izquierda" }, { id: "n", label: "Arriba al centro" },
  { id: "w", label: "Centro izquierda" }, { id: "e", label: "Centro derecha" }, { id: "c", label: "Centro" }, { id: "tile", label: "Repetida en toda la foto" },
];

export interface Placed { x: number; y: number; width: number; height: number }
/**
 * Dónde va la marca (tamaño natural `mw`×`mh`) en una foto de `w`×`h`. `size` es su ancho en % del ancho de la
 * foto y `margin` la separación en % del lado menor. Nunca se sale de la foto.
 */
export function placeWatermark(w: number, h: number, mw: number, mh: number, size: number, margin: number, position: WatermarkPosition): Placed[] {
  const m = (Math.min(w, h) * margin) / 100;
  let width = (w * size) / 100, height = (width * mh) / mw;
  const fit = Math.min(1, (w - 2 * m) / width, (h - 2 * m) / height);
  width *= fit; height *= fit;
  if (!(width > 0 && height > 0)) return [];
  if (position === "tile") {
    const out: Placed[] = [], stepX = width * 1.6 + m, stepY = Math.max(height * 3, width * 0.6);
    for (let row = 0, y = m; y < h; row++, y += stepY) for (let x = (row % 2 ? -stepX / 2 : 0) + m; x < w; x += stepX) out.push({ x, y, width, height });
    return out;
  }
  const x = position.endsWith("w") ? m : position.endsWith("e") ? w - m - width : (w - width) / 2;
  const y = position.startsWith("n") ? m : position.startsWith("s") ? h - m - height : (h - height) / 2;
  return [{ x, y, width, height }];
}

const EXISTS = /os error (17|80|183)\b|already exists|file exists/i;
/**
 * Escribe en la carpeta sin pisar nada: `write` debe fallar si el archivo ya existe, y entonces se prueba con
 * `-2`, `-3`… Devuelve el nombre con el que quedó.
 */
export async function writeWithoutOverwrite(name: string, bytes: Uint8Array, write: (name: string, bytes: Uint8Array) => Promise<void>): Promise<string> {
  const dot = name.lastIndexOf("."), base = name.slice(0, dot), ext = name.slice(dot);
  for (let i = 1; i < 1000; i++) {
    const candidate = i === 1 ? name : `${base}-${i}${ext}`;
    try { await write(candidate, bytes); return candidate; }
    catch (e) { if (!EXISTS.test(String((e as Error)?.message ?? e))) throw e; }
  }
  throw new Error(`Ya hay demasiados archivos llamados «${base}» en esa carpeta.`);
}
