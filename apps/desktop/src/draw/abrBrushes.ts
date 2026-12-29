/**
 * Pinceles importados de Photoshop: se guardan en este equipo (IndexedDB), no en el proyecto, porque el trazo queda
 * pintado en la capa. Cada uno aporta su imagen de punta al motor y un preajuste a la biblioteca.
 */
import { create } from "zustand";
import { BRUSH_BASE, type BrushPreset } from "../brushPresets";
import { useApp } from "../store";
import { AbrError, parseAbr, type AbrBrush } from "./abr";
import { setCustomTip } from "./brushEngine";

/** La punta se guarda como mucho a este lado, que es el máximo con el que se dibuja. */
export const TIP_SIDE = 256;
const MAX_SIZE = 400;

export interface ImportedBrush { id: string; name: string; file: string; side: number; alpha: Uint8Array; opts: BrushPreset["opts"]; lost: string[] }

/** Imagen cuadrada de la punta: centrada, reducida promediando y con redondez y volteos ya aplicados. */
export function tipPixels(b: AbrBrush): { side: number; alpha: Uint8Array } {
  const squash = Math.min(1, Math.max(0.01, (b.roundness ?? 100) / 100));
  if (!b.image) {
    // Pincel redondo calculado: se dibuja con su dureza.
    const side = Math.min(TIP_SIDE, Math.max(32, Math.round(b.diameter ?? 64))), r = side / 2;
    const hard = Math.min(0.999, Math.max(0, (b.hardness ?? 100) / 100));
    const alpha = new Uint8Array(side * side);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const d = Math.hypot(x + 0.5 - r, (y + 0.5 - r) / squash) / r;
      // Con dureza total queda un píxel de suavizado en el borde.
      const soft = hard >= 0.99 ? (1 - d) * r : (1 - d) / (1 - hard);
      alpha[y * side + x] = Math.round(255 * Math.min(1, Math.max(0, soft)));
    }
    return { side, alpha };
  }
  const { width: w, height: h, alpha: src } = b.image;
  const side = Math.min(TIP_SIDE, Math.max(w, h)), k = side / Math.max(w, h);
  const dw = Math.max(1, Math.round(w * k)), dh = Math.max(1, Math.round(h * k * squash));
  const ox = Math.floor((side - dw) / 2), oy = Math.floor((side - dh) / 2);
  const alpha = new Uint8Array(side * side);
  for (let y = 0; y < dh; y++) {
    const y0 = Math.floor((y * h) / dh), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / dh));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.floor((x * w) / dw), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / dw));
      let sum = 0;
      for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) sum += src[v * w + u];
      const X = b.flipX ? dw - 1 - x : x, Y = b.flipY ? dh - 1 - y : y;
      alpha[(oy + Y) * side + ox + X] = Math.round(sum / ((x1 - x0) * (y1 - y0)));
    }
  }
  return { side, alpha };
}

export function toImported(b: AbrBrush, id: string, file: string): ImportedBrush {
  const size = Math.round(b.diameter ?? (b.image ? Math.max(b.image.width, b.image.height) : 24));
  const spacing = Math.round(b.spacing ?? 25);
  const lost = [...b.lost];
  if (size > MAX_SIZE) lost.push(`tamaño de ${size} px (queda en ${MAX_SIZE} px)`);
  if (spacing > 100) lost.push(`espaciado de ${spacing} % (queda en 100 %)`);
  if (b.image && Math.max(b.image.width, b.image.height) > TIP_SIDE) lost.push("detalle fino de la punta (se reduce a 256 px)");
  // Photoshop gira contra el reloj y el lienzo a favor; la barra llega de -90 a 90.
  let angle = -Math.round(b.angle ?? 0);
  angle = ((((angle + 180) % 360) + 360) % 360) - 180;
  if (Math.abs(angle) > 90 && !b.image) angle -= Math.sign(angle) * 180; // una elipse girada 180° es la misma
  return {
    id, name: b.name, file, ...tipPixels(b), lost,
    opts: {
      ...BRUSH_BASE, brushTip: `abr:${id}`, brushSize: Math.min(MAX_SIZE, Math.max(1, size)), brushSpacing: Math.min(100, Math.max(1, spacing)),
      brushAngle: angle, brushHardness: 100, brushScatter: b.scatter ?? 0, brushPressure: b.pressureSize ?? true, brushPressureOpacity: b.pressureOpacity ?? false,
    },
  };
}

function register(b: ImportedBrush) {
  const c = document.createElement("canvas"); c.width = c.height = b.side;
  const img = c.getContext("2d")!.createImageData(b.side, b.side);
  for (let i = 0; i < b.alpha.length; i++) img.data[i * 4 + 3] = b.alpha[i];
  c.getContext("2d")!.putImageData(img, 0, 0);
  setCustomTip(`abr:${b.id}`, c);
}

// El mismo objeto para el mismo pincel: la barra de Foto lo lee como selector y uno nuevo cada vez la haría repintarse sin fin.
const presets = new WeakMap<ImportedBrush, BrushPreset>();
export function presetOf(b: ImportedBrush): BrushPreset {
  let p = presets.get(b);
  if (!p) presets.set(b, (p = { id: `abr-${b.id}`, name: b.name, hint: b.lost.length ? `${b.file}. No se reproduce: ${b.lost.join(", ")}.` : b.file, group: "Importados", opts: b.opts }));
  return p;
}

/** Resumen de la importación: cuántos entraron y qué no quedó igual. */
export function report(brushes: ImportedBrush[], skipped: number): string[] {
  const lines = [brushes.length === 1 ? "Se importó 1 pincel." : `Se importaron ${brushes.length} pinceles.`];
  if (skipped) lines.push(skipped === 1 ? "1 pincel no se pudo leer y quedó fuera." : `${skipped} pinceles no se pudieron leer y quedaron fuera.`);
  const counts = new Map<string, number>();
  for (const b of brushes) for (const l of b.lost) counts.set(l, (counts.get(l) ?? 0) + 1);
  if (counts.size) lines.push("No quedan igual que en Photoshop: " + [...counts].map(([l, n]) => `${l} (${n})`).join(", ") + ".");
  return lines;
}

const DB = "estudio-pinceles", STORE = "p";
const open = (): Promise<IDBDatabase> => new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
async function write(fn: (s: IDBObjectStore) => void) {
  const db = await open();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(STORE, "readwrite"); fn(tx.objectStore(STORE));
    tx.oncomplete = () => res(); tx.onerror = tx.onabort = () => rej(tx.error);
  });
  db.close();
}

interface State {
  brushes: ImportedBrush[];
  /** Resumen de la última importación, hasta que se cierre. */
  report: string[] | null;
  busy: boolean;
  load(): Promise<void>;
  importFile(file: File): Promise<void>;
  remove(id: string): Promise<void>;
}

let loading: Promise<void> | null = null;

export const useImportedBrushes = create<State>((set, get) => ({
  brushes: [], report: null, busy: false,
  load() {
    return (loading ??= (async () => {
      try {
        const db = await open();
        const all = await new Promise<ImportedBrush[]>((res, rej) => { const r = db.transaction(STORE).objectStore(STORE).getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
        db.close();
        all.forEach(register);
        set({ brushes: all.sort((a, b) => a.id.localeCompare(b.id)) });
      } catch { /* sin almacenamiento: solo valen los de esta sesión */ }
    })());
  },
  async importFile(file) {
    await get().load();
    set({ busy: true, report: null });
    try {
      if (file.size > 200 * 1024 * 1024) throw new AbrError("El archivo pesa demasiado.");
      const parsed = parseAbr(new Uint8Array(await file.arrayBuffer()));
      const stamp = Date.now().toString(36);
      const made = parsed.brushes.map((b, i) => toImported(b, `${stamp}-${String(i).padStart(3, "0")}`, file.name));
      made.forEach(register);
      set({ brushes: [...get().brushes, ...made], report: report(made, parsed.skipped) });
      try { await write((s) => made.forEach((b) => s.put(b))); }
      catch { useApp.getState().toast("No se pudieron guardar en este equipo: solo estarán hasta que cierres la app.", "error"); }
    } catch (e) {
      useApp.getState().toast(e instanceof AbrError ? e.message : "No se pudo leer el archivo de pinceles.", "error");
    } finally { set({ busy: false }); }
  },
  async remove(id) {
    set({ brushes: get().brushes.filter((b) => b.id !== id) });
    if (useApp.getState().options.brushTip === `abr:${id}`) useApp.getState().setOptions({ brushTip: "round", brushAngle: 0 });
    setCustomTip(`abr:${id}`, null);
    try { await write((s) => s.delete(id)); } catch { /* sin almacenamiento */ }
  },
}));
