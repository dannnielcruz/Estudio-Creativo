import type { RasterLayer, SmartLink } from "@estudio/document";
import { runningInTauri } from "./platform";
import { activeRasterWithImage, setSmartContent } from "./smartOps";
import { useApp } from "./store";
import { updateLayer } from "@estudio/document";

/**
 * Objetos inteligentes vinculados a un archivo externo (ADR 0027, solo escritorio). La imagen del proyecto sigue
 * incrustada (si el archivo falta, el proyecto abre igual); al enfocar la ventana o abrir el proyecto se
 * compara la firma del archivo (fecha y tamaño) y, si cambió, se recarga el contenido conservando la
 * transformación de la capa. Rust solo deja leer rutas que la persona eligió en el selector (`links.rs`).
 */
interface Stat { mtime: number; size: number }
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", bmp: "image/bmp", avif: "image/avif" };
const mimeOf = (p: string) => MIME[p.slice(p.lastIndexOf(".") + 1).toLowerCase()] ?? "image/png";
const baseName = (p: string) => p.slice(Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\")) + 1);

async function call<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args as never);
}

async function readAsDataUrl(path: string): Promise<string> {
  const raw = await call<ArrayBuffer | number[]>("link_read", { path });
  const bytes = raw instanceof ArrayBuffer ? new Uint8Array(raw) : new Uint8Array(raw);
  const blob = new Blob([bytes as BlobPart], { type: mimeOf(path) });
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
}

/** Vincula la capa activa (la convierte en objeto inteligente si hace falta) a una imagen del disco. */
export async function linkSmartToFile() {
  const st = useApp.getState();
  if (!runningInTauri()) { st.toast("Vincular a un archivo solo está en la app de escritorio. En el navegador usa «Reemplazar contenido».", "info"); return; }
  const l = activeRasterWithImage(); if (!l) return;
  try {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const picked = await open({ multiple: false, directory: false, filters: [{ name: "Imágenes", extensions: Object.keys(MIME) }] });
    const path = Array.isArray(picked) ? picked[0] : picked;
    if (!path) return;
    const stat = await call<Stat>("link_register", { path });
    const link: SmartLink = { path, mtime: stat.mtime, size: stat.size };
    const src = await readAsDataUrl(path);
    await setSmartContent(l, src, mimeOf(path), "Vincular objeto inteligente", link);
    useApp.getState().toast(`Vinculado a ${baseName(path)}: se actualizará cuando cambie el archivo.`);
  } catch (e) { st.toast(typeof e === "string" ? e : (e as Error).message || "No se pudo vincular el archivo.", "error"); }
}

/** Quita el vínculo y deja la imagen incrustada tal como está. */
export function unlinkSmart() {
  const st = useApp.getState();
  const l = st.doc?.layers.find((x) => x.id === st.activeLayerId);
  if (!l || l.kind !== "raster" || !l.link) { st.toast("La capa no está vinculada.", "info"); return; }
  st.commit("Desvincular objeto inteligente", (d) => updateLayer<RasterLayer>(d, l.id, { link: undefined }));
}

const warned = new Set<string>();

/** Revisa todos los vínculos del documento y recarga los que cambiaron. Devuelve cuántos se actualizaron. */
export async function syncLinks(manual = false): Promise<number> {
  if (!runningInTauri()) return 0;
  const st = useApp.getState();
  const doc = st.doc; if (!doc || st.readOnly) return 0;
  let n = 0;
  for (const l of doc.layers) {
    if (l.kind !== "raster" || !l.link || !l.smart) continue;
    const link = l.link;
    try {
      const stat = await call<Stat | null>("link_stat", { path: link.path });
      if (!stat) {
        if (manual || !warned.has(l.id)) st.toast(`No se encuentra ${baseName(link.path)}. Se conserva la copia incrustada.`, "error");
        warned.add(l.id); continue;
      }
      warned.delete(l.id);
      if (stat.mtime === link.mtime && stat.size === link.size) continue;
      const src = await readAsDataUrl(link.path);
      const current = useApp.getState().doc?.layers.find((x) => x.id === l.id);
      if (!current || current.kind !== "raster" || current.link?.path !== link.path) continue; // cambió mientras se leía
      await setSmartContent(current, src, mimeOf(link.path), "Actualizar vínculo", { path: link.path, mtime: stat.mtime, size: stat.size });
      n++;
    } catch (e) {
      // Ruta no autorizada en este equipo (el proyecto vino de otro): se conserva la copia incrustada.
      if (manual) st.toast(typeof e === "string" ? e : "No se pudo actualizar el vínculo.", "error");
    }
  }
  if (n) useApp.getState().toast(n === 1 ? "Objeto inteligente actualizado desde su archivo." : `${n} objetos inteligentes actualizados desde sus archivos.`);
  else if (manual) useApp.getState().toast("Los vínculos están al día.", "info");
  return n;
}

let started = false;
/** Revisa los vínculos al volver a la ventana y al abrir un proyecto. */
export function startLinkWatcher() {
  if (started || !runningInTauri()) return;
  started = true;
  let lastDoc: string | null = null;
  let busy = false;
  const run = async (manual = false) => { if (busy) return; busy = true; try { await syncLinks(manual); } finally { busy = false; } };
  window.addEventListener("focus", () => void run());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void run(); });
  useApp.subscribe((s) => { const id = s.doc?.id ?? null; if (id !== lastDoc) { lastDoc = id; if (id) setTimeout(() => void run(), 300); } });
}
