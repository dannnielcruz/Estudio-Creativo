import { addAsset, maskAt, patchHeal, updateLayer, type RasterLayer } from "@estudio/document";
import { commitFull } from "./raster";
import { createCanvas, getBitmap } from "./render";
import { blockSmart } from "./smartOps";
import { useApp } from "./store";

/** La capa de pintura que se puede parchear, o null (con aviso). */
export function patchTarget(): RasterLayer | null {
  const st = useApp.getState();
  if (!st.selection) { st.toast("Primero selecciona lo que quieres quitar (lazo o marco).", "info"); return null; }
  const l = st.doc?.layers.find((x) => x.id === st.activeLayerId);
  if (l?.kind !== "raster" || !l.assetId) { st.toast("Elige una capa de pintura con imagen.", "info"); return null; }
  if (l.locked) { st.toast("La capa está bloqueada.", "error"); return null; }
  return blockSmart(l) ? null : l;
}

/** Sustituye la selección por la textura que hay a `dx, dy` de ella. */
export function applyPatch(dx: number, dy: number) {
  const st = useApp.getState(); const layer = patchTarget(); const sel = st.selection;
  const base = layer && getBitmap(layer.assetId);
  if (!layer || !sel || !base) return;
  const work = createCanvas(layer.width, layer.height); const ctx = work.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(base, 0, 0, layer.width, layer.height);
  const img = ctx.getImageData(0, 0, work.width, work.height);
  const sm = st.selMask;
  const cover = (x: number, y: number) => {
    const px = x + layer.x, py = y + layer.y;
    if (sm) return maskAt(sm, px, py) / 255;
    return px >= sel.x && py >= sel.y && px < sel.x + sel.width && py < sel.y + sel.height ? 1 : 0;
  };
  patchHeal(img.data, work.width, work.height, { x: sel.x - layer.x, y: sel.y - layer.y, width: sel.width, height: sel.height }, cover, dx, dy);
  ctx.putImageData(img, 0, 0);
  const asset = commitFull(layer.assetId, work);
  st.commit("Parche", (d) => updateLayer(addAsset(d, asset), layer.id, { assetId: asset.id } as Partial<RasterLayer>));
}
