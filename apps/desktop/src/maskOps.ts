import { addAsset, addLayer, newAdjustLayer, updateLayer, type Layer, type LayerMask, type RasterLayer } from "@estudio/document";
import { useApp } from "./store";
import { commitFull } from "./raster";
import { createCanvas, getBitmap } from "./render";

const lum = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex); const n = m ? parseInt(m[1], 16) : 0;
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};
/** Visibilidad (0..255) que representa un color al pintar en la máscara: blanco muestra, negro oculta. */
export const maskValueOf = (hex: string) => Math.round(lum(hex) * 255);

export const activeLayer = (): Layer | undefined => { const st = useApp.getState(); return st.doc?.layers.find((l) => l.id === st.activeLayerId); };

function needLayer(): Layer | null {
  const st = useApp.getState(); const l = activeLayer();
  if (!l) { st.toast("Selecciona una capa.", "info"); return null; }
  if (l.locked) { st.toast("La capa está bloqueada.", "error"); return null; }
  return l;
}

/** Máscara nueva: cubre todo el documento (relativa a la capa) y no se mueve de la capa. */
export function addMask(kind: "reveal" | "hide" | "selection") {
  const st = useApp.getState(); const doc = st.doc; const l = needLayer(); if (!doc || !l) return;
  if (l.mask) { st.toast("La capa ya tiene máscara.", "info"); return; }
  if (kind === "selection" && !st.selection) { st.toast("Primero haz una selección.", "info"); return; }
  const c = createCanvas(doc.width, doc.height); const ctx = c.getContext("2d")!;
  if (kind === "reveal") { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, c.width, c.height); }
  else if (kind === "selection") {
    if (st.selMask) {
      const m = st.selMask; const img = ctx.createImageData(m.width, m.height);
      for (let i = 0; i < m.data.length; i++) img.data[i * 4 + 3] = m.data[i];
      ctx.putImageData(img, m.x, m.y);
    } else { const r = st.selection!; ctx.fillStyle = "#000"; ctx.fillRect(r.x, r.y, r.width, r.height); }
  }
  const asset = commitFull(null, c);
  const mask: LayerMask = { assetId: asset.id, x: -l.x, y: -l.y, width: doc.width, height: doc.height, outside: kind === "reveal" ? 255 : 0, enabled: true };
  st.commit("Añadir máscara", (d) => updateLayer(addAsset(d, asset), l.id, { mask }));
  useApp.setState({ editTarget: "mask" });
}

export function toggleMask() {
  const l = needLayer(); if (!l?.mask) return;
  useApp.getState().commit(l.mask.enabled ? "Desactivar máscara" : "Activar máscara", (d) => updateLayer(d, l.id, { mask: { ...l.mask!, enabled: !l.mask!.enabled } }));
}

export function deleteMask() {
  const l = needLayer(); if (!l?.mask) return;
  useApp.setState({ editTarget: "layer" });
  useApp.getState().commit("Eliminar máscara", (d) => updateLayer(d, l.id, { mask: undefined }));
}

/** Invierte la visibilidad de la máscara (muestra lo oculto y viceversa). */
export function invertLayerMask() {
  const l = needLayer(); if (!l?.mask) return;
  const m = l.mask; const src = getBitmap(m.assetId);
  const c = createCanvas(m.width, m.height); const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, c.width, c.height);
  if (src) { ctx.globalCompositeOperation = "destination-out"; ctx.drawImage(src, 0, 0, c.width, c.height); }
  const asset = commitFull(m.assetId, c);
  useApp.getState().commit("Invertir máscara", (d) => updateLayer(addAsset(d, asset), l.id, { mask: { ...m, assetId: asset.id, outside: m.outside === 255 ? 0 : 255 } }));
}

/** Aplica la máscara a los píxeles de una capa de pintura y la elimina. */
export function applyLayerMask() {
  const l = needLayer(); if (!l?.mask) return;
  if (l.kind !== "raster" || !l.assetId) { useApp.getState().toast("Solo se puede aplicar la máscara en capas de pintura. Desactívala o elimínala.", "info"); return; }
  const r = l as RasterLayer; const m = l.mask; const src = getBitmap(r.assetId); const mb = getBitmap(m.assetId);
  if (!src) return;
  const out = createCanvas(r.width, r.height); const ctx = out.getContext("2d")!;
  ctx.drawImage(src, 0, 0, r.width, r.height);
  if (m.enabled) {
    const mc = createCanvas(r.width, r.height); const mx = mc.getContext("2d")!;
    if (m.outside === 255) mx.fillRect(0, 0, mc.width, mc.height);
    if (m.outside === 255) mx.clearRect(m.x, m.y, m.width, m.height);
    if (mb) mx.drawImage(mb, m.x, m.y, m.width, m.height);
    ctx.globalCompositeOperation = "destination-in"; ctx.drawImage(mc, 0, 0);
  }
  const asset = commitFull(r.assetId, out);
  useApp.setState({ editTarget: "layer" });
  useApp.getState().commit("Aplicar máscara", (d) => updateLayer(addAsset(d, asset), l.id, { assetId: asset.id, mask: undefined } as Partial<RasterLayer>));
}

export function toggleClip() {
  const st = useApp.getState(); const doc = st.doc; const l = needLayer(); if (!doc || !l) return;
  const i = doc.layers.findIndex((x) => x.id === l.id);
  if (i === 0) { st.toast("No hay capa inferior a la que recortar.", "info"); return; }
  st.commit(l.clip ? "Liberar recorte" : "Recortar a la capa inferior", (d) => updateLayer(d, l.id, { clip: l.clip ? undefined : true }));
}

export function toggleAlphaLock() {
  const st = useApp.getState(); const l = needLayer(); if (!l) return;
  if (l.kind !== "raster") { st.toast("Solo en capas de pintura.", "info"); return; }
  st.commit(l.alphaLock ? "Desbloquear transparencia" : "Bloquear transparencia", (d) => updateLayer(d, l.id, { alphaLock: l.alphaLock ? undefined : true }));
}

/** Solo una capa es la de referencia; marcar otra desmarca la anterior. */
export function toggleReference() {
  const st = useApp.getState(); const l = activeLayer();
  if (!l) { st.toast("Selecciona una capa.", "info"); return; }
  if (l.kind !== "raster") { st.toast("Solo en capas de pintura.", "info"); return; }
  st.commit(l.reference ? "Quitar referencia" : "Usar como referencia", (d) => ({ ...d, layers: d.layers.map((x) => (x.id === l.id ? { ...x, reference: l.reference ? undefined : true } : x.reference ? { ...x, reference: undefined } : x)) }));
}

/** Cobertura de la máscara de una capa en un punto del documento (para pruebas y para pintar). */
export function layerMaskAt(l: Layer, x: number, y: number): number {
  const m = l.mask; if (!m) return 255;
  const rx = x - l.x - m.x, ry = y - l.y - m.y;
  if (rx < 0 || ry < 0 || rx >= m.width || ry >= m.height) return m.outside;
  const bmp = getBitmap(m.assetId); if (!bmp) return m.outside === 255 ? 255 : 0;
  return bmp.getContext("2d")!.getImageData(Math.floor((rx / m.width) * bmp.width), Math.floor((ry / m.height) * bmp.height), 1, 1).data[3];
}

/** Capa de ajuste nueva sobre la capa activa (arriba del todo si no hay): lista para editar sus valores en el panel. */
export function addAdjustLayer() {
  const st = useApp.getState(); const doc = st.doc; if (!doc) return;
  const layer = newAdjustLayer(doc);
  st.commit("Nueva capa de ajuste", (d) => addLayer(d, layer, st.activeLayerId));
  useApp.setState({ activeLayerId: layer.id });
}

/** Imagen → Niveles: si la capa activa no es de ajuste, crea una; sus deslizadores están en el panel. */
export function openLevels(panel: "levels" | "selective" | "replace" = "levels") {
  const st = useApp.getState(); const doc = st.doc; if (!doc) return;
  const active = doc.layers.find((l) => l.id === st.activeLayerId);
  if (!(active?.kind === "raster" && active.adjustsBelow)) addAdjustLayer();
  requestAnimationFrame(() => document.querySelector(`[data-testid="${panel}-panel"]`)?.scrollIntoView({ block: "nearest" }));
}
