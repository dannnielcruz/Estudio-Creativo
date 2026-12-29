import { addAsset, groupOf, updateLayer, type Layer, type RasterLayer, type StudioDocument } from "@estudio/document";
import { useApp } from "./store";
import { commitFull } from "./raster";
import { createCanvas, ensureAssets, getBitmap, renderLayers } from "./render";

/** Operaciones que juntan, limpian o rellenan capas (Dibujo y Foto). */

const active = () => { const st = useApp.getState(); return st.doc?.layers.find((l) => l.id === st.activeLayerId); };
const hidden = (d: StudioDocument, l: Layer) => !l.visible || (!!l.groupId && !!d.groups?.length && !groupOf(d, l.groupId).visible);

/** Capa de pintura nueva con el resultado de componer `layers` al tamaño del lienzo. */
function flattenTo(doc: StudioDocument, layers: Layer[], base: Layer, patch: Partial<RasterLayer>, background: string | null = null) {
  const c = createCanvas(doc.width, doc.height); const ctx = c.getContext("2d")!;
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, c.width, c.height); }
  renderLayers(ctx, { ...doc, layers }, { allLayers: doc.layers });
  const asset = commitFull(null, c);
  const layer: RasterLayer = {
    id: base.id, kind: "raster", name: base.name, visible: true, locked: false, opacity: 1, blendMode: "normal",
    x: 0, y: 0, width: doc.width, height: doc.height, assetId: asset.id, ...patch,
  };
  return { asset, layer };
}

/** Por qué no se puede combinar la capa activa con la de abajo; `null` si se puede. */
export function mergeDownBlocker(doc: StudioDocument, id: string | null): string | null {
  const i = doc.layers.findIndex((l) => l.id === id);
  if (i < 0) return "Selecciona una capa.";
  if (i === 0) return "No hay una capa debajo.";
  const upper = doc.layers[i], lower = doc.layers[i - 1];
  if (hidden(doc, upper) || hidden(doc, lower)) return "Las dos capas tienen que estar visibles.";
  if (upper.locked || lower.locked) return "Desbloquea las dos capas para combinarlas.";
  if (lower.kind === "raster" && lower.adjustsBelow) return "No se puede combinar sobre una capa de ajuste.";
  return null;
}

export async function mergeDown() {
  const st = useApp.getState(); const doc = st.doc; if (!doc) return;
  const why = mergeDownBlocker(doc, st.activeLayerId);
  if (why) return st.toast(why, "info");
  await ensureAssets(doc);
  const i = doc.layers.findIndex((l) => l.id === st.activeLayerId);
  const upper = doc.layers[i], lower = doc.layers[i - 1];
  // La opacidad de cada una queda en los píxeles; el modo de mezcla y el recorte de la de abajo se conservan.
  const bottom = { ...lower, blendMode: "normal", clip: undefined, groupId: undefined } as Layer;
  const top = { ...upper, groupId: undefined, ...(lower.clip && upper.clip ? { clip: undefined } : {}) } as Layer;
  const { asset, layer } = flattenTo(doc, [bottom, top], lower, {
    blendMode: lower.blendMode, clip: lower.clip, groupId: lower.groupId,
    ...(lower.kind === "raster" ? { alphaLock: lower.alphaLock, reference: lower.reference } : {}),
  });
  st.commit("Combinar hacia abajo", (d) => ({ ...addAsset(d, asset), layers: d.layers.flatMap((l) => (l.id === upper.id ? [] : l.id === lower.id ? [layer] : [l])) }));
  useApp.getState().setActive(layer.id);
}

/** Junta todo lo visible en una capa; las ocultas se quedan como estaban. */
export async function mergeVisible() {
  const st = useApp.getState(); const doc = st.doc; if (!doc) return;
  const shown = doc.layers.filter((l) => !hidden(doc, l));
  if (shown.length < 2) return st.toast("Hacen falta al menos dos capas visibles.", "info");
  if (shown.some((l) => l.locked)) return st.toast("Desbloquea las capas visibles para combinarlas.", "info");
  await ensureAssets(doc);
  const top = shown[shown.length - 1];
  const { asset, layer } = flattenTo(doc, doc.layers.filter((l) => !hidden(doc, l)), top, { name: "Combinada" });
  const gone = new Set(shown.map((l) => l.id));
  st.commit("Combinar capas visibles", (d) => ({ ...addAsset(d, asset), layers: d.layers.flatMap((l) => (l.id === top.id ? [layer] : gone.has(l.id) ? [] : [l])) }));
  useApp.getState().setActive(layer.id);
}

/** Deja una sola capa con el fondo incluido; las capas ocultas se descartan (se puede deshacer). */
export async function flattenImage() {
  const st = useApp.getState(); const doc = st.doc; if (!doc || !doc.layers.length) return;
  await ensureAssets(doc);
  const { asset, layer } = flattenTo(doc, doc.layers, doc.layers[0], { name: "Fondo", id: doc.layers[0].id }, doc.background);
  st.commit("Aplanar imagen", (d) => ({ ...addAsset(d, asset), layers: [layer] }));
  useApp.getState().setActive(layer.id);
}

/** Capa de pintura activa y sin bloquear, o un aviso. */
function paintable(): RasterLayer | null {
  const l = active(); const st = useApp.getState();
  if (!l) { st.toast("Selecciona una capa.", "info"); return null; }
  if (l.kind !== "raster" || l.adjustsBelow || l.smart) { st.toast("Solo en capas de pintura.", "info"); return null; }
  if (l.locked) { st.toast("La capa está bloqueada.", "info"); return null; }
  return l;
}

/** Rellena con el color principal la selección (o toda la capa). Respeta «pintar solo sobre lo pintado». */
export function fillActive() {
  const st = useApp.getState(); const l = paintable(); if (!l || !st.doc) return;
  const c = createCanvas(l.width, l.height); const ctx = c.getContext("2d")!;
  const src = getBitmap(l.assetId); if (src) ctx.drawImage(src, 0, 0, l.width, l.height);
  const paint = createCanvas(l.width, l.height); const p = paint.getContext("2d")!;
  p.fillStyle = st.fg;
  if (st.selMask) {
    const m = st.selMask; const img = createCanvas(m.width, m.height); const ix = img.getContext("2d")!;
    const data = ix.createImageData(m.width, m.height);
    for (let i = 0; i < m.data.length; i++) data.data[i * 4 + 3] = m.data[i];
    ix.putImageData(data, 0, 0);
    p.drawImage(img, m.x - l.x, m.y - l.y);
    p.globalCompositeOperation = "source-in"; p.fillRect(0, 0, l.width, l.height);
  } else if (st.selection) p.fillRect(st.selection.x - l.x, st.selection.y - l.y, st.selection.width, st.selection.height);
  else p.fillRect(0, 0, l.width, l.height);
  if (l.alphaLock) ctx.globalCompositeOperation = "source-atop";
  ctx.drawImage(paint, 0, 0);
  const asset = commitFull(l.assetId, c);
  st.commit("Rellenar capa", (d) => updateLayer(addAsset(d, asset), l.id, { assetId: asset.id } as Partial<RasterLayer>));
}

export function clearActive() {
  const l = paintable(); if (!l) return;
  useApp.getState().commit("Limpiar capa", (d) => updateLayer(d, l.id, { assetId: null } as Partial<RasterLayer>));
}
