import { addAsset, newAsset, updateLayer, type Layer, type RasterLayer, type SmartLink } from "@estudio/document";
import { useApp } from "./store";
import { createCanvas, loadImage, setBitmap } from "./render";
import { pickFiles, readFileAsDataURL } from "./platform";

export const isSmart = (l: Layer | undefined): l is RasterLayer => !!l && l.kind === "raster" && !!l.smart;

/** Avisa y devuelve true si la capa es un objeto inteligente (sus píxeles no se editan directamente). */
export function blockSmart(l: Layer | undefined): boolean {
  if (!isSmart(l)) return false;
  useApp.getState().toast("Es un objeto inteligente: conserva la imagen original. Usa Capa › Rasterizar objeto inteligente para editar píxeles.", "info");
  return true;
}

export const activeRasterWithImage = (): RasterLayer | null => {
  const st = useApp.getState();
  const l = st.doc?.layers.find((x) => x.id === st.activeLayerId);
  if (!l || l.kind !== "raster" || !l.assetId || l.adjustsBelow) { st.toast("Selecciona una capa de pintura con imagen.", "error"); return null; }
  if (l.locked) { st.toast("La capa está bloqueada.", "error"); return null; }
  return l;
};

/** Marca la capa como objeto inteligente: la imagen queda incrustada como original. */
export function convertToSmart() {
  const l = activeRasterWithImage(); if (!l) return;
  if (l.smart) { useApp.getState().toast("La capa ya es un objeto inteligente.", "info"); return; }
  useApp.getState().commit("Convertir en objeto inteligente", (d) => updateLayer<RasterLayer>(d, l.id, { smart: true }));
}

/** Vuelve a capa de pintura normal (se puede pintar, filtrar y retocar de nuevo). */
export function releaseSmart() {
  const l = activeRasterWithImage(); if (!l) return;
  if (!l.smart) { useApp.getState().toast("La capa no es un objeto inteligente.", "info"); return; }
  useApp.getState().commit("Rasterizar objeto inteligente", (d) => updateLayer<RasterLayer>(d, l.id, { smart: undefined, link: undefined }));
}

/** Pone una imagen nueva en el objeto inteligente conservando posición, giro, ajustes, estilos y máscara; se ajusta al tamaño actual sin deformar. */
export async function setSmartContent(l: RasterLayer, src: string, mime: string, label: string, link?: SmartLink) {
  const st = useApp.getState();
  const img = await loadImage(src);
  const w = img.naturalWidth, h = img.naturalHeight;
  const asset = newAsset(src, w, h, mime || "image/png");
  const c = createCanvas(w, h); c.getContext("2d")!.drawImage(img, 0, 0);
  setBitmap(asset.id, c);
  const k = Math.min(l.width / w, l.height / h);
  const nw = Math.max(1, Math.round(w * k)), nh = Math.max(1, Math.round(h * k));
  const cx = l.x + l.width / 2, cy = l.y + l.height / 2;
  st.commit(label, (d) => updateLayer<RasterLayer>(addAsset(d, asset), l.id, {
    assetId: asset.id, width: nw, height: nh, x: Math.round(cx - nw / 2), y: Math.round(cy - nh / 2),
    // Reemplazar a mano rompe el vínculo; un vínculo nuevo o actualizado lo fija.
    link: link ?? undefined, ...(link ? { smart: true } : {}),
  }));
}

/** Cambia la imagen del objeto inteligente por otra elegida a mano (el vínculo, si lo había, se quita). */
export async function replaceSmartContent(file?: File) {
  const st = useApp.getState();
  const l = activeRasterWithImage(); if (!l) return;
  if (!l.smart) { st.toast("Convierte la capa en objeto inteligente primero.", "info"); return; }
  const f = file ?? (await pickFiles("image/*"))[0]; if (!f) return;
  try { await setSmartContent(l, await readFileAsDataURL(f), f.type, "Reemplazar contenido"); }
  catch { st.toast("No se pudo reemplazar el contenido.", "error"); }
}
