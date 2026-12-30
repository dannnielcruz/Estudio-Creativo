import { addAsset, contentFill, contentMove, maskAt, patchHeal, updateLayer, type RasterLayer } from "@estudio/document";
import { commitFull } from "./raster";
import { createCanvas, getBitmap } from "./render";
import { blockSmart } from "./smartOps";
import { useApp } from "./store";
import { setMask } from "./selectionOps";

/** La capa de pintura que se puede parchear, o null (con aviso). */
export function patchTarget(): RasterLayer | null {
  const st = useApp.getState();
  if (!st.selection) { st.toast("Primero selecciona lo que quieres quitar (lazo o marco).", "info"); return null; }
  const l = st.doc?.layers.find((x) => x.id === st.activeLayerId);
  if (l?.kind !== "raster" || !l.assetId) { st.toast("Elige una capa de pintura con imagen.", "info"); return null; }
  if (l.locked) { st.toast("La capa está bloqueada.", "error"); return null; }
  return blockSmart(l) ? null : l;
}

/** Aplica `edit` a los píxeles de la capa activa, con la selección en coordenadas de la capa. */
function editSelected(label: string, edit: (img: ImageData, box: { x: number; y: number; width: number; height: number }, cover: (x: number, y: number) => number) => boolean): boolean {
  const st = useApp.getState(); const layer = patchTarget(); const sel = st.selection;
  const base = layer && getBitmap(layer.assetId);
  if (!layer || !sel || !base) return false;
  const work = createCanvas(layer.width, layer.height); const ctx = work.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(base, 0, 0, layer.width, layer.height);
  const img = ctx.getImageData(0, 0, work.width, work.height);
  const sm = st.selMask;
  const cover = (x: number, y: number) => {
    const px = x + layer.x, py = y + layer.y;
    if (sm) return maskAt(sm, px, py) / 255;
    return px >= sel.x && py >= sel.y && px < sel.x + sel.width && py < sel.y + sel.height ? 1 : 0;
  };
  if (!edit(img, { x: sel.x - layer.x, y: sel.y - layer.y, width: sel.width, height: sel.height }, cover)) {
    st.toast("No hay alrededor una zona de donde copiar: selecciona algo más pequeño.", "info");
    return false;
  }
  ctx.putImageData(img, 0, 0);
  const asset = commitFull(layer.assetId, work);
  st.commit(label, (d) => updateLayer(addAsset(d, asset), layer.id, { assetId: asset.id } as Partial<RasterLayer>));
  return true;
}

/** Sustituye la selección por la textura que hay a `dx, dy` de ella. */
export function applyPatch(dx: number, dy: number) {
  editSelected("Parche", (img, box, cover) => { patchHeal(img.data, img.width, img.height, box, cover, dx, dy); return true; });
}

/** Quita lo seleccionado rellenándolo con lo que lo rodea (sin IA). */
export function fillFromSurroundings() {
  editSelected("Rellenar según el entorno", (img, box, cover) => contentFill(img.data, img.width, img.height, box, cover));
}

/** Mueve lo seleccionado `dx, dy` y rellena el hueco. La selección se va con él. */
export function moveWithContent(dx: number, dy: number) {
  const { selection: sel, selMask: mask } = useApp.getState();
  const ox = Math.round(dx), oy = Math.round(dy);
  const ok = editSelected("Mover según contenido", (img, box, cover) => contentMove(img.data, img.width, img.height, box, cover, ox, oy));
  if (!ok || !sel) return;
  if (mask) setMask({ ...mask, x: mask.x + ox, y: mask.y + oy });
  else useApp.getState().setSelection({ ...sel, x: sel.x + ox, y: sel.y + oy });
}
