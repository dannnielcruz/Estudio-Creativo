/** Puente canvas ↔ bytes para las operaciones de IA, y colocación de resultados como capas. */
import { addAsset, addLayer, cropDocument, newAsset, newRasterLayer, updateLayer, type RasterLayer, type StudioDocument } from "@estudio/document";
import { createCanvas, ensureAssets, getBitmap, renderDocument, setBitmap } from "../render";
import { useApp } from "../store";
import { toWork, type Rect } from "./geometry";
import { AiError, type ImageBytes, type Size } from "./types";

export function canvasToBytes(c: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((res, rej) => c.toBlob(async (b) => (b ? res(new Uint8Array(await b.arrayBuffer())) : rej(new AiError("No se pudo preparar la imagen.", "format"))), "image/png"));
}

export async function bytesToCanvas(img: ImageBytes): Promise<HTMLCanvasElement> {
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(new Blob([img.data as BlobPart], { type: img.mime })); } catch { throw new AiError("La imagen devuelta no se pudo leer.", "format"); }
  const c = createCanvas(bmp.width, bmp.height);
  c.getContext("2d")!.drawImage(bmp, 0, 0); bmp.close();
  return c;
}

/** Composición plana del documento en la región, escalada a `size`. */
export async function compositeRegion(doc: StudioDocument, region: Rect, size: Size): Promise<HTMLCanvasElement> {
  await ensureAssets(doc);
  const c = createCanvas(size.width, size.height); const ctx = c.getContext("2d")!;
  ctx.scale(size.width / region.width, size.height / region.height); ctx.translate(-region.x, -region.y);
  renderDocument(ctx, doc, { transparent: false });
  return c;
}

/** Imagen de una capa raster (sin ajustes de Revelado), escalada a `size`. */
export function layerImage(l: RasterLayer, size: Size): HTMLCanvasElement | null {
  const bmp = getBitmap(l.assetId); if (!bmp) return null;
  const c = createCanvas(size.width, size.height); c.getContext("2d")!.drawImage(bmp, 0, 0, size.width, size.height);
  return c;
}

/** Máscaras del hueco: `alpha` (OpenAI: alfa 0 = pintar) y `white` (Stability: blanco = pintar). */
export async function buildMasks(size: Size, holes: Rect[], region: Rect): Promise<{ alpha: Uint8Array; white: Uint8Array }> {
  const a = createCanvas(size.width, size.height); const ax = a.getContext("2d")!;
  ax.fillStyle = "#000"; ax.fillRect(0, 0, size.width, size.height);
  const w = createCanvas(size.width, size.height); const wx = w.getContext("2d")!;
  wx.fillStyle = "#000"; wx.fillRect(0, 0, size.width, size.height); wx.fillStyle = "#fff";
  for (const h of holes) {
    const r = toWork(h, region, size);
    // un píxel de holgura hacia dentro del hueco evita halos en el borde
    const x = Math.floor(r.x) - 1, y = Math.floor(r.y) - 1, rw = Math.ceil(r.width) + 2, rh = Math.ceil(r.height) + 2;
    ax.clearRect(x, y, rw, rh); wx.fillRect(x, y, rw, rh);
  }
  return { alpha: await canvasToBytes(a), white: await canvasToBytes(w) };
}

/** Recorta del resultado solo el hueco (con su forma). Devuelve el lienzo y el rectángulo (documento) que ocupa. */
export function clipToHoles(result: HTMLCanvasElement, region: Rect, holes: Rect[], bbox: Rect): HTMLCanvasElement {
  const sx = result.width / region.width, sy = result.height / region.height;
  const c = createCanvas(Math.max(1, Math.round(bbox.width * sx)), Math.max(1, Math.round(bbox.height * sy)));
  const ctx = c.getContext("2d")!;
  ctx.drawImage(result, (bbox.x - region.x) * sx, (bbox.y - region.y) * sy, bbox.width * sx, bbox.height * sy, 0, 0, c.width, c.height);
  const m = createCanvas(c.width, c.height); const mx = m.getContext("2d")!; mx.fillStyle = "#fff";
  for (const h of holes) mx.fillRect(Math.floor((h.x - bbox.x) * sx), Math.floor((h.y - bbox.y) * sy), Math.ceil(h.width * sx), Math.ceil(h.height * sy));
  ctx.globalCompositeOperation = "destination-in"; ctx.drawImage(m, 0, 0);
  return c;
}

export function previewUrl(c: HTMLCanvasElement, max = 320): string {
  const s = Math.min(1, max / Math.max(c.width, c.height));
  const t = createCanvas(Math.max(1, Math.round(c.width * s)), Math.max(1, Math.round(c.height * s)));
  t.getContext("2d")!.drawImage(c, 0, 0, t.width, t.height);
  return t.toDataURL("image/png");
}

export interface Placement { name: string; rect: Rect; label: string; hideId?: string | null; expandTo?: Rect | null; aboveId?: string | null }

/** Añade el lienzo como capa raster (un solo paso de historial). `expandTo` agranda antes el lienzo del proyecto. */
export function placeAsLayer(c: HTMLCanvasElement, p: Placement): string | null {
  const st = useApp.getState();
  if (!st.doc) return null;
  const asset = newAsset(c.toDataURL("image/png"), c.width, c.height, "image/png");
  setBitmap(asset.id, c);
  let newId: string | null = null;
  st.commit(p.label, (d0) => {
    const d = p.expandTo ? cropDocument(d0, p.expandTo) : d0;
    const layer = { ...newRasterLayer(d, p.name, asset.id, { width: p.rect.width, height: p.rect.height }), x: p.rect.x, y: p.rect.y };
    newId = layer.id;
    let out = addLayer(addAsset(d, asset), layer, p.aboveId ?? useApp.getState().activeLayerId);
    if (p.hideId) out = updateLayer(out, p.hideId, { visible: false });
    return out;
  });
  if (newId) useApp.setState({ activeLayerId: newId });
  return newId;
}

/** Rectángulo para colocar una imagen nueva centrada y ajustada al lienzo. */
export function fitRect(doc: StudioDocument, w: number, h: number): Rect {
  const s = Math.min(1, doc.width / w, doc.height / h);
  const lw = Math.max(1, Math.round(w * s)), lh = Math.max(1, Math.round(h * s));
  return { x: Math.round((doc.width - lw) / 2), y: Math.round((doc.height - lh) / 2), width: lw, height: lh };
}
