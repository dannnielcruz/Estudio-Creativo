import { addChannel, channelsOf, combineMasks, removeChannel, renameChannel, trimMask, maskIsEmpty, type Mask, type MaskMode } from "@estudio/document";
import { useApp } from "./store";
import { commitFull } from "./raster";
import { createCanvas, getBitmap, renderLayers } from "./render";
import { currentMask, setMask } from "./selectionOps";

/** Guarda la selección actual como canal con nombre (selección guardada). */
export function saveSelectionAsChannel(name = ""): string | null {
  const st = useApp.getState(); const doc = st.doc; if (!doc) return null;
  const m = currentMask();
  if (!m || maskIsEmpty(m)) { st.toast("Primero haz una selección.", "info"); return null; }
  const c = createCanvas(m.width, m.height); const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(m.width, m.height);
  for (let i = 0; i < m.data.length; i++) img.data[i * 4 + 3] = m.data[i];
  ctx.putImageData(img, 0, 0);
  const asset = commitFull(null, c);
  let id: string | null = null;
  st.commit("Guardar selección", (d) => { const r = addChannel(d, name, asset, m); id = r.id; return r.doc; });
  st.toast("Selección guardada en Canales.");
  return id;
}

/** Máscara de un canal guardado, ajustada si el documento cambió de tamaño. */
export function channelMask(id: string): Mask | null {
  const doc = useApp.getState().doc; const ch = doc && channelsOf(doc).find((c) => c.id === id); if (!doc || !ch) return null;
  const bmp = getBitmap(ch.assetId); if (!bmp) return null;
  const c = createCanvas(bmp.width, bmp.height); const ctx = c.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(bmp, 0, 0);
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  const data = new Uint8ClampedArray(c.width * c.height); for (let i = 0; i < data.length; i++) data[i] = px[i * 4 + 3];
  let m: Mask = { x: ch.x, y: ch.y, width: c.width, height: c.height, data };
  if (ch.docWidth !== doc.width || ch.docHeight !== doc.height) {
    // El documento cambió de tamaño: se estira la selección al nuevo lienzo.
    const sx = doc.width / ch.docWidth, sy = doc.height / ch.docHeight;
    const nx = Math.round(m.x * sx), ny = Math.round(m.y * sy), nw = Math.max(1, Math.round(m.width * sx)), nh = Math.max(1, Math.round(m.height * sy));
    const out = createCanvas(nw, nh); const o = out.getContext("2d", { willReadFrequently: true })!; o.imageSmoothingQuality = "high"; o.drawImage(bmp, 0, 0, nw, nh);
    const p2 = o.getImageData(0, 0, nw, nh).data; const d2 = new Uint8ClampedArray(nw * nh); for (let i = 0; i < d2.length; i++) d2[i] = p2[i * 4 + 3];
    m = { x: nx, y: ny, width: nw, height: nh, data: d2 };
  }
  return trimMask(m);
}

/** Carga un canal como selección: reemplaza, suma, resta o intersecta con la selección actual. */
export function loadChannel(id: string, mode: MaskMode = "replace") {
  const st = useApp.getState(); const m = channelMask(id);
  if (!m || maskIsEmpty(m)) { st.toast("Esa selección guardada está vacía.", "info"); return; }
  setMask(combineMasks(currentMask(), m, mode));
}

export function deleteChannel(id: string) { useApp.getState().commit("Eliminar selección guardada", (d) => removeChannel(d, id)); }
export function renameSavedChannel(id: string, name: string) { useApp.getState().commit("Renombrar selección guardada", (d) => renameChannel(d, id, name)); }

export type ColorChannel = "r" | "g" | "b" | "lum";
/** Selección a partir de un canal de color de la imagen visible: el brillo del canal es la cobertura. */
export function selectColorChannel(ch: ColorChannel) {
  const st = useApp.getState(); const doc = st.doc; if (!doc) return;
  const c = createCanvas(doc.width, doc.height); const ctx = c.getContext("2d", { willReadFrequently: true })!;
  if (doc.background) { ctx.fillStyle = doc.background; ctx.fillRect(0, 0, doc.width, doc.height); }
  renderLayers(ctx, doc);
  const px = ctx.getImageData(0, 0, doc.width, doc.height).data; const data = new Uint8ClampedArray(doc.width * doc.height);
  for (let i = 0; i < data.length; i++) {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], a = px[i * 4 + 3] / 255;
    const v = ch === "r" ? r : ch === "g" ? g : ch === "b" ? b : 0.2126 * r + 0.7152 * g + 0.0722 * b;
    data[i] = Math.round(v * a);
  }
  const m = trimMask({ x: 0, y: 0, width: doc.width, height: doc.height, data });
  if (maskIsEmpty(m)) { st.toast("Ese canal está vacío (todo negro).", "info"); return; }
  setMask(m);
}
