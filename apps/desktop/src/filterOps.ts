import { create } from "zustand";
import { addAsset, applyFilter, updateLayer, type FilterId, type Layer, type RasterLayer, widthReach } from "@estudio/document";
import { useApp } from "./store";
import { blockSmart } from "./smartOps";
import { commitFull } from "./raster";
import { createCanvas, getBitmap, layerBounds, renderLayers, setPreview } from "./render";
import { maskInto } from "./selectionOps";

export const useFilterDialog = create<{ id: FilterId | null; open(id: FilterId | null): void }>((set) => ({ id: null, open: (id) => set({ id }) }));

/** Capa de pintura con contenido sobre la que se puede filtrar, o null (con aviso). */
export function filterTarget(): RasterLayer | null {
  const st = useApp.getState();
  const l = st.doc?.layers.find((x) => x.id === st.activeLayerId);
  if (!l) { st.toast("Selecciona una capa.", "info"); return null; }
  if (l.kind !== "raster") { st.toast("Los filtros trabajan sobre píxeles: usa Capa › Rasterizar capa.", "info"); return null; }
  if (l.locked) { st.toast("La capa está bloqueada.", "error"); return null; }
  if (blockSmart(l)) return null;
  if (!l.assetId) { st.toast("La capa está vacía.", "info"); return null; }
  return l;
}

/** Resultado de aplicar el filtro a la capa (solo dentro de la selección, con sus bordes suaves). */
export function computeFilter(layer: RasterLayer, id: FilterId, params: Record<string, number>): HTMLCanvasElement | null {
  const base = getBitmap(layer.assetId); if (!base) return null;
  const W = layer.width, H = layer.height; const st = useApp.getState();
  const out = createCanvas(W, H); const ctx = out.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(base, 0, 0, W, H);
  const sel = st.selection;
  const rx = sel ? Math.max(0, Math.floor(sel.x - layer.x)) : 0, ry = sel ? Math.max(0, Math.floor(sel.y - layer.y)) : 0;
  const rx1 = sel ? Math.min(W, Math.ceil(sel.x + sel.width - layer.x)) : W, ry1 = sel ? Math.min(H, Math.ceil(sel.y + sel.height - layer.y)) : H;
  if (rx1 <= rx || ry1 <= ry) return out;
  const img = ctx.getImageData(rx, ry, rx1 - rx, ry1 - ry);
  applyFilter(id, img.data, img.width, img.height, params);
  if (!st.selMask) { ctx.putImageData(img, rx, ry); return out; }
  // Selección con forma: lo filtrado se mezcla con el original según la cobertura de la máscara.
  const filtered = createCanvas(W, H); filtered.getContext("2d")!.putImageData(img, rx, ry);
  maskInto(filtered.getContext("2d")!, st.selMask, layer.x, layer.y);
  ctx.drawImage(filtered, 0, 0); filtered.width = 0;
  return out;
}

export function applyFilterToLayer(layerId: string, id: FilterId, params: Record<string, number>, label: string) {
  const st = useApp.getState();
  const layer = st.doc?.layers.find((x) => x.id === layerId) as RasterLayer | undefined;
  setPreview(layerId, null);
  if (!layer || layer.kind !== "raster") return;
  const out = computeFilter(layer, id, params); if (!out) return;
  const asset = commitFull(layer.assetId, out);
  st.commit(label, (d) => updateLayer(addAsset(d, asset), layerId, { assetId: asset.id } as Partial<RasterLayer>));
}

/** Convierte texto, formas y trazados en una capa de pintura (se conserva el id, la máscara y las propiedades). */
export function rasterizeActive() {
  const st = useApp.getState(); const doc = st.doc;
  const l = doc?.layers.find((x) => x.id === st.activeLayerId);
  if (!doc || !l) { st.toast("Selecciona una capa.", "info"); return; }
  if (l.kind === "raster" && !l.rotation) { st.toast("La capa ya es de pintura.", "info"); return; }
  if (l.locked) { st.toast("La capa está bloqueada.", "error"); return; }
  let b = layerBounds(l);
  if (l.kind === "raster" && l.rotation) {
    // Caja del rectángulo girado.
    const a = (l.rotation * Math.PI) / 180, cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const ex = (Math.abs(Math.cos(a)) * b.width + Math.abs(Math.sin(a)) * b.height) / 2, ey = (Math.abs(Math.sin(a)) * b.width + Math.abs(Math.cos(a)) * b.height) / 2;
    b = { x: cx - ex, y: cy - ey, width: ex * 2, height: ey * 2 };
  }
  const pad = l.kind === "path" || l.kind === "shape" ? Math.ceil(l.strokeWidth * (l.kind === "path" ? widthReach(l) : 1)) : 0;
  const bx = Math.floor(b.x - pad), by = Math.floor(b.y - pad);
  const w = Math.max(1, Math.ceil(b.x + b.width + pad) - bx), h = Math.max(1, Math.ceil(b.y + b.height + pad) - by);
  if (w > 16384 || h > 16384) { st.toast("La capa es demasiado grande para rasterizar.", "error"); return; }
  const c = createCanvas(w, h);
  const solo: Layer = { ...l, x: l.x - bx, y: l.y - by, mask: undefined, clip: undefined, fx: undefined, opacity: 1, blendMode: "normal", visible: true } as Layer;
  renderLayers(c.getContext("2d")!, { ...doc, width: w, height: h, layers: [solo] });
  const asset = commitFull(null, c);
  const base = { id: l.id, name: l.name, visible: l.visible, locked: l.locked, opacity: l.opacity, blendMode: l.blendMode, x: bx, y: by,
    ...(l.groupId !== undefined ? { groupId: l.groupId } : {}), ...(l.clip ? { clip: true } : {}),
    ...(l.mask ? { mask: { ...l.mask, x: l.mask.x + (l.x - bx), y: l.mask.y + (l.y - by) } } : {}) };
  const raster: RasterLayer = { ...base, kind: "raster", assetId: asset.id, width: w, height: h, ...(l.fx ? { fx: l.fx } : {}) };
  st.commit("Rasterizar capa", (d) => ({ ...addAsset(d, asset), layers: d.layers.map((x) => (x.id === l.id ? raster : x)) }));
}
