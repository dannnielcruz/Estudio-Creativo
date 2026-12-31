import { addAsset, applyLiquify, puppetFunction, type PuppetPin, warpFunction, warpMesh, type EnvelopeWarp, isNoSkew, refineMask, scaleField, maskIsEmpty, selectSubject, skewQuad, trimMask, updateLayer, warpImage, rectifyImage, rectifySize, resizeCanvas, type Quad, type LiquifyField, type Mask, type RasterLayer, type RefineOptions, type SkewParams } from "@estudio/document";
import { useApp } from "./store";
import { commitFull } from "./raster";
import { createCanvas, getBitmap, renderLayers } from "./render";
import { activeRaster } from "./photoOps";
import { currentMask, setMask } from "./selectionOps";
import { addMask } from "./maskOps";

/** Píxeles RGBA de la capa a su tamaño. */
export function layerPixels(l: RasterLayer): ImageData | null {
  const bmp = getBitmap(l.assetId); if (!bmp) return null;
  const c = createCanvas(l.width, l.height); const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, l.width, l.height);
  return ctx.getImageData(0, 0, l.width, l.height);
}

function putPixels(data: Uint8ClampedArray, w: number, h: number): HTMLCanvasElement {
  const c = createCanvas(w, h); const img = c.getContext("2d")!.createImageData(w, h); img.data.set(data); c.getContext("2d")!.putImageData(img, 0, 0); return c;
}

/** Sesgar y perspectiva sobre la capa de pintura activa (mantiene su centro). */
export function skewActive(p: SkewParams) {
  const l = activeRaster(); if (!l || isNoSkew(p)) return;
  const px = layerPixels(l); if (!px) return;
  const q = skewQuad(l.width, l.height, p);
  const r = warpImage(px.data, l.width, l.height, q); if (!r) { useApp.getState().toast("Esa deformación no se puede aplicar.", "error"); return; }
  if (r.width > 16384 || r.height > 16384) { useApp.getState().toast("El resultado sería demasiado grande.", "error"); return; }
  const asset = commitFull(l.assetId, putPixels(r.data, r.width, r.height));
  const cx = l.x + l.width / 2, cy = l.y + l.height / 2;
  // el centro del rectángulo original cae en el centro de la caja del cuadrilátero solo sin perspectiva; se conserva el centro de la caja
  useApp.getState().commit("Sesgar y perspectiva", (d) => updateLayer(addAsset(d, asset), l.id, { assetId: asset.id, width: r.width, height: r.height, x: Math.round(cx - r.width / 2), y: Math.round(cy - r.height / 2) } as Partial<RasterLayer>));
}

/** Función píxel→píxel de una deformación de malla o preajuste sobre una imagen `w`×`h`. */
export function meshFunction(warp: EnvelopeWarp, w: number, h: number) {
  const f = warpFunction(warp, { x: 0, y: 0, width: w, height: h });
  return (x: number, y: number): [number, number] => { const q = f({ x, y }); return [q.x, q.y]; };
}

/** Cobertura de la máscara de una capa, recortada a la caja de la capa (en el canal alfa). */
function maskPixels(l: RasterLayer): ImageData | null {
  const m = l.mask; const mb = m && getBitmap(m.assetId); if (!m || !mb) return null;
  const c = createCanvas(l.width, l.height); const ctx = c.getContext("2d", { willReadFrequently: true })!;
  if (m.outside === 255) { ctx.fillRect(0, 0, l.width, l.height); ctx.clearRect(m.x, m.y, m.width, m.height); }
  ctx.drawImage(mb, m.x, m.y, m.width, m.height);
  return ctx.getImageData(0, 0, l.width, l.height);
}

/** Deforma la capa activa con una malla. La máscara se deforma con ella. */
export function meshWarpActive(warp: EnvelopeWarp): boolean {
  const l = activeRaster(); if (!l) return false;
  return warpActive(l, meshFunction(warp, l.width, l.height), "Deformar con malla");
}

/** Deforma la capa activa con chinchetas (en píxeles de la capa). */
export function puppetWarpActive(pins: PuppetPin[]): boolean {
  const l = activeRaster(); if (!l) return false;
  return warpActive(l, puppetFunction(pins), "Deformar con marioneta");
}

/** Lleva cada píxel de la capa a donde diga `f` y deja el cambio como un paso del historial. */
function warpActive(l: RasterLayer, f: (x: number, y: number) => [number, number], label: string): boolean {
  const px = layerPixels(l); if (!px) return false;
  const div = 96;
  const r = warpMesh(px.data, l.width, l.height, f, div);
  if (!r) { useApp.getState().toast("El resultado sería demasiado grande.", "error"); return false; }
  const asset = commitFull(l.assetId, putPixels(r.data, r.width, r.height));
  // La caja cambia: su centro se mueve lo mismo que se movió el contenido, también si la capa está girada.
  const dx = r.offsetX + r.width / 2 - l.width / 2, dy = r.offsetY + r.height / 2 - l.height / 2;
  const a = ((l.rotation ?? 0) * Math.PI) / 180;
  const cx = l.x + l.width / 2 + dx * Math.cos(a) - dy * Math.sin(a), cy = l.y + l.height / 2 + dx * Math.sin(a) + dy * Math.cos(a);
  const x = Math.round(cx - r.width / 2), y = Math.round(cy - r.height / 2);
  const mp = maskPixels(l);
  let maskAsset: ReturnType<typeof commitFull> | null = null;
  const m = mp && warpMesh(mp.data, l.width, l.height, f, div, false);
  if (m) {
    // Fuera de la zona deformada la máscara conserva su valor exterior.
    const c = createCanvas(r.width, r.height); const ctx = c.getContext("2d")!;
    if (l.mask!.outside === 255) { ctx.fillRect(0, 0, r.width, r.height); ctx.clearRect(m.offsetX - r.offsetX, m.offsetY - r.offsetY, m.width, m.height); }
    const t = putPixels(m.data, m.width, m.height);
    ctx.drawImage(t, m.offsetX - r.offsetX, m.offsetY - r.offsetY);
    maskAsset = commitFull(null, c);
  }
  useApp.getState().commit(label, (d) => {
    let next = addAsset(d, asset);
    if (maskAsset) next = addAsset(next, maskAsset);
    return updateLayer(next, l.id, {
      assetId: asset.id, width: r.width, height: r.height, x, y,
      ...(maskAsset ? { mask: { ...l.mask!, assetId: maskAsset.id, x: 0, y: 0, width: r.width, height: r.height } } : {}),
    } as Partial<RasterLayer>);
  });
  return true;
}

/**
 * Recortar en perspectiva la capa activa: las cuatro esquinas (en píxeles de la capa) pasan a ser un rectángulo.
 * Si es la única capa, el lienzo toma también ese tamaño.
 */
export function perspectiveCropActive(q: Quad): boolean {
  const l = activeRaster(); if (!l) return false;
  const px = layerPixels(l); if (!px) return false;
  const { width, height } = rectifySize(q);
  if (width > 16384 || height > 16384) { useApp.getState().toast("El resultado sería demasiado grande.", "error"); return false; }
  const r = rectifyImage(px.data, l.width, l.height, q, width, height);
  if (!r) { useApp.getState().toast("Esas esquinas no forman un recorte válido.", "error"); return false; }
  const asset = commitFull(l.assetId, putPixels(r.data, width, height));
  const mp = maskPixels(l);
  const m = mp && rectifyImage(mp.data, l.width, l.height, q, width, height);
  const maskAsset = m ? commitFull(null, putPixels(m.data, width, height)) : null;
  useApp.getState().commit("Recortar en perspectiva", (d) => {
    let next = addAsset(d, asset);
    if (maskAsset) next = addAsset(next, maskAsset);
    const only = d.layers.length === 1;
    if (only) next = resizeCanvas(next, width, height, { col: 0, row: 0 });
    return updateLayer(next, l.id, {
      assetId: asset.id, width, height,
      x: only ? 0 : Math.round(l.x + (l.width - width) / 2), y: only ? 0 : Math.round(l.y + (l.height - height) / 2),
      ...(only ? { rotation: 0 } : {}),
      ...(maskAsset ? { mask: { ...l.mask!, assetId: maskAsset.id, x: 0, y: 0, width, height } } : {}),
    } as Partial<RasterLayer>);
  });
  return true;
}

/** Aplica un campo de licuado (a la resolución de la vista previa) a la capa activa. */
export function liquifyActive(layerId: string, field: LiquifyField) {
  const st = useApp.getState();
  const l = st.doc?.layers.find((x) => x.id === layerId) as RasterLayer | undefined; if (!l || l.kind !== "raster") return;
  const px = layerPixels(l); if (!px) return;
  const full = field.width === l.width && field.height === l.height ? field : scaleField(field, l.width, l.height);
  const out = applyLiquify(px.data, full);
  const asset = commitFull(l.assetId, putPixels(out, l.width, l.height));
  st.commit("Licuar", (d) => updateLayer(addAsset(d, asset), l.id, { assetId: asset.id } as Partial<RasterLayer>));
}

/** Selecciona el sujeto de la imagen visible (sin IA: parte del color del fondo en los bordes). */
export function selectSubjectAuto(sensitivity = 1): boolean {
  const st = useApp.getState(); const d = st.doc; if (!d) return false;
  const c = createCanvas(d.width, d.height); const ctx = c.getContext("2d", { willReadFrequently: true })!;
  renderLayers(ctx, d);
  const img = ctx.getImageData(0, 0, d.width, d.height);
  const m = selectSubject(img.data, d.width, d.height, { sensitivity });
  if (!m) { st.toast("No encontré un sujeto claro. Prueba con la varita mágica o un fondo más liso.", "info"); return false; }
  setMask(m);
  st.toast("Sujeto seleccionado. Afina el borde en Seleccionar › Refinar borde…");
  return true;
}

/**
 * Quitar fondo (sin IA): busca el sujeto en la capa activa y lo deja como máscara, así que no se borra nada y se
 * puede retocar con el pincel o quitar. Va mejor con fondos lisos o desenfocados.
 */
export function removeBackground(): boolean {
  const st = useApp.getState(); const d = st.doc; const l = activeRaster(); if (!d || !l) return false;
  if (l.mask) { st.toast("La capa ya tiene máscara: elimínala antes de quitar el fondo.", "info"); return false; }
  const c = createCanvas(d.width, d.height); const ctx = c.getContext("2d", { willReadFrequently: true })!;
  renderLayers(ctx, { ...d, layers: [{ ...l, visible: true, opacity: 1, blendMode: "normal", clip: false, fx: undefined, groupId: null }] });
  const m = selectSubject(ctx.getImageData(0, 0, d.width, d.height).data, d.width, d.height, { sensitivity: 1 });
  if (!m) { st.toast("No encontré un sujeto claro. Prueba con la varita mágica, o con «Quitar fondo con IA».", "info"); return false; }
  setMask(refineMask(m, { smooth: 2, feather: 1, contrast: 0, shift: 0 }, d.width, d.height));
  addMask("selection");
  setMask(null);
  st.toast("Fondo quitado con una máscara: retócala con el pincel o elimínala.");
  return true;
}

/** La forma de la capa activa (trazado, texto, forma o imagen recortada) pasa a ser la selección. */
export function selectionFromLayer(): boolean {
  const st = useApp.getState(); const d = st.doc; const l = d?.layers.find((x) => x.id === st.activeLayerId);
  if (!d || !l) { st.toast("Elige primero una capa.", "info"); return false; }
  const c = createCanvas(d.width, d.height); const ctx = c.getContext("2d", { willReadFrequently: true })!;
  // Un trazado sin relleno se cierra y se rellena: la selección es lo que encierra.
  const shape = l.kind === "path" ? { ...l, fill: "#000000" } : l;
  renderLayers(ctx, { ...d, layers: [{ ...shape, visible: true, opacity: 1, blendMode: "normal", clip: false, fx: undefined, groupId: null }] });
  const rgba = ctx.getImageData(0, 0, d.width, d.height).data;
  const data = new Uint8ClampedArray(d.width * d.height);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
  const m = trimMask({ x: 0, y: 0, width: d.width, height: d.height, data });
  if (maskIsEmpty(m)) { st.toast("La capa no tiene nada visible dentro del lienzo.", "info"); return false; }
  setMask(m);
  return true;
}

/** Aplica el refinado de borde a una máscara base y la deja como selección. */
export function applyRefine(base: Mask, o: RefineOptions) {
  const d = useApp.getState().doc; if (!d) return;
  setMask(refineMask(base, o, d.width, d.height));
}
export { currentMask };
