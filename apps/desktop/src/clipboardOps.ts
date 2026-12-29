import { addAsset, addLayer, newAsset, newRasterLayer, type RasterLayer } from "@estudio/document";
import { useApp } from "./store";
import { createCanvas, getBitmap, setBitmap } from "./render";
import { currentMask, maskInto } from "./selectionOps";
import { clearSelection } from "./components/OptionsBar";
import { typing } from "./shortcuts/keys";
import { LAYERS_MARK, clearLayerClip, hasLayerClip, pasteLayers } from "./commands/layerClipboard";
import { isRaster } from "./workspaces";

/** Portapapeles interno de Foto: conserva la posición para pegar en el mismo sitio. */
let clip: { canvas: HTMLCanvasElement; x: number; y: number } | null = null;
export const dropClip = () => { clip = null; };
export const hasClip = () => clip !== null;
export const clipSize = () => (clip ? { width: clip.canvas.width, height: clip.canvas.height } : null);

/** Copia (o corta) la selección de la capa de pintura activa; sin selección copia la capa entera. */
export function copySelection(cut = false): boolean {
  const st = useApp.getState();
  const l = st.doc?.layers.find((x) => x.id === st.activeLayerId);
  if (!l || l.kind !== "raster") { st.toast("Selecciona una capa de pintura.", "error"); return false; }
  const src = getBitmap((l as RasterLayer).assetId);
  if (!src) return false;
  const sel = st.selection ?? { x: l.x, y: l.y, width: l.width, height: l.height };
  const x0 = Math.max(sel.x, l.x), y0 = Math.max(sel.y, l.y);
  const x1 = Math.min(sel.x + sel.width, l.x + l.width), y1 = Math.min(sel.y + sel.height, l.y + l.height);
  const w = Math.round(x1 - x0), h = Math.round(y1 - y0);
  if (w < 1 || h < 1) { st.toast("La selección no toca la capa.", "error"); return false; }
  const c = createCanvas(w, h); const ctx = c.getContext("2d")!;
  ctx.drawImage(src, x0 - l.x, y0 - l.y, w, h, 0, 0, w, h);
  const m = st.selection ? currentMask() : null;
  if (m) maskInto(ctx, m, x0, y0);
  clip = { canvas: c, x: Math.round(x0), y: Math.round(y0) };
  clearLayerClip();
  try {
    c.toBlob((b) => { if (b && navigator.clipboard?.write && typeof ClipboardItem !== "undefined") void navigator.clipboard.write([new ClipboardItem({ "image/png": b })]).catch(() => {}); });
  } catch { /* el portapapeles del sistema es opcional */ }
  if (cut && st.selection && !l.locked) clearSelection(st.commit, st.selection, l.id);
  st.toast(cut ? "Selección cortada." : "Selección copiada.");
  return true;
}

/** Pega el portapapeles interno como capa nueva en su posición original. */
export function pasteClip(): boolean {
  const st = useApp.getState();
  if (!clip || !st.doc) return false;
  const { canvas, x, y } = clip;
  const asset = newAsset(canvas.toDataURL("image/png"), canvas.width, canvas.height, "image/png");
  const c2 = createCanvas(canvas.width, canvas.height); c2.getContext("2d")!.drawImage(canvas, 0, 0);
  setBitmap(asset.id, c2);
  const layer = { ...newRasterLayer(st.doc, "Pegado", asset.id, { width: canvas.width, height: canvas.height }), x, y };
  st.commit("Pegar", (d) => addLayer(addAsset(d, asset), layer, st.activeLayerId));
  useApp.setState({ activeLayerId: layer.id });
  return true;
}

/** Evento "paste": imagen del sistema si la hay (la propia copia se pega en su sitio), si no el portapapeles interno. */
export async function onPasteEvent(e: ClipboardEvent) {
  const st = useApp.getState();
  if (st.screen !== "editor" || !isRaster(st.workspace) || !st.doc) return;
  const t = e.target as HTMLElement | null;
  if (typing(t)) return;
  e.preventDefault();
  // Lo último copiado fueron capas enteras (la marca sigue ahí, o el sistema no nos dio nada mejor).
  if (hasLayerClip() && (e.clipboardData?.getData("text/plain") === LAYERS_MARK || !e.clipboardData?.items.length)) { await pasteLayers(); return; }
  const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith("image/"));
  const file = item?.getAsFile();
  if (file) {
    const own = clipSize();
    if (own) {
      const bmp = await createImageBitmap(file).catch(() => null);
      if (bmp && bmp.width === own.width && bmp.height === own.height) { pasteClip(); return; }
    }
    await st.importImage(file);
    return;
  }
  if (!(await pasteLayers()) && !pasteClip()) st.toast("No hay nada que pegar.", "error");
}
