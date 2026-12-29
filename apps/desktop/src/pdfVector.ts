import {
  addAsset, createDocument, createGroup, newAsset, newRasterLayer, pdfPageToLayers,
  type Matrix, type PdfImage, type StudioDocument,
} from "@estudio/document";
import { createCanvas, setBitmap, textMetrics } from "./render";

const MAX_PAGES = 30, MAX_LAYERS = 4000, GAP = 40;

/** Pasa una imagen de pdf.js (mapa de bits o píxeles sueltos) a un lienzo. */
function imageCanvas(img: any): HTMLCanvasElement | null {
  if (!img?.width || !img?.height) return null;
  const c = createCanvas(img.width, img.height); const ctx = c.getContext("2d")!;
  if (img.bitmap) { ctx.drawImage(img.bitmap, 0, 0); return c; }
  const data = img.data as Uint8Array | undefined; if (!data) return null;
  const out = ctx.createImageData(img.width, img.height);
  if (data.length >= img.width * img.height * 4) out.data.set(data.subarray(0, out.data.length));
  else if (data.length >= img.width * img.height * 3) for (let i = 0, j = 0; j < out.data.length; i += 3, j += 4) { out.data[j] = data[i]; out.data[j + 1] = data[i + 1]; out.data[j + 2] = data[i + 2]; out.data[j + 3] = 255; }
  else { // 1 bit por píxel, en gris
    const row = (img.width + 7) >> 3;
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) { const v = data[y * row + (x >> 3)] & (128 >> (x & 7)) ? 255 : 0; out.data.set([v, v, v, 255], (y * img.width + x) * 4); }
  }
  ctx.putImageData(out, 0, 0);
  return c;
}

/** Proyecto editable a partir de un PDF ya abierto: una mesa de trabajo por página, una al lado de otra. */
export async function pdfVectorDocument(pdfjs: any, pdf: any, name: string): Promise<{ doc: StudioDocument; bitmaps: Record<string, HTMLCanvasElement>; warning: string; pages: number }> {
  const pages = Math.min(pdf.numPages, MAX_PAGES);
  const bitmaps: Record<string, HTMLCanvasElement> = {};
  const missing = new Set<string>();
  const empty = createDocument();
  let doc: StudioDocument = { ...empty, name, layers: [], assets: {}, artboards: [] };
  let x = 0, height = 0, count = 0;
  for (let n = 1; n <= pages; n++) {
    const page = await pdf.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2, 4096 / Math.max(base.width, base.height)) });
    const width = Math.max(1, Math.round(viewport.width)), h = Math.max(1, Math.round(viewport.height));
    doc = { ...doc, artboards: [...doc.artboards, { id: `${empty.artboards[0].id}-${n}`, name: `Página ${n}`, x, y: 0, width, height: h }] };
    const list = await page.getOperatorList();
    const transform = [...viewport.transform] as Matrix; transform[4] += x;
    const { items, skipped } = pdfPageToLayers({
      fnArray: list.fnArray, argsArray: list.argsArray, OPS: pdfjs.OPS, transform,
      fontName: (ref) => { try { return page.commonObjs.get(ref)?.name; } catch { return undefined; } },
    });
    skipped.forEach((k) => missing.add(k));
    const ids: string[] = [];
    for (const item of items) {
      if (++count > MAX_LAYERS) throw new Error("El diseño tiene demasiados objetos para editarlo: ábrelo como imagen.");
      if (item.kind === "layer") {
        let layer = item.layer;
        // La fuente del equipo no mide igual que la del PDF: el espaciado compensa para conservar el ancho.
        if (layer.kind === "text" && item.width && layer.text.length > 1) {
          const extra = (item.width - textMetrics(layer).width) / layer.text.length;
          if (Math.abs(extra) > 0.05) layer = { ...layer, letterSpacing: Math.round(Math.max(-layer.fontSize * 0.2, Math.min(layer.fontSize * 0.5, extra)) * 100) / 100 };
        }
        doc = { ...doc, layers: [...doc.layers, layer] }; ids.push(layer.id);
      } else {
        const image: PdfImage = item.image;
        const ref = image.ref;
        const data = typeof ref === "string"
          ? await new Promise((ok) => { const store = ref.startsWith("g_") ? page.commonObjs : page.objs; store.get(ref, ok); })
          : ref;
        const c = imageCanvas(data); if (!c) { missing.add("mascara"); continue; }
        const asset = newAsset(c.toDataURL("image/png"), c.width, c.height, "image/png");
        bitmaps[asset.id] = c; doc = addAsset(doc, asset);
        const layer = { ...newRasterLayer(doc, "Imagen", asset.id, { width: image.width, height: image.height }), x: image.x, y: image.y, width: image.width, height: image.height, opacity: image.opacity, ...(image.rotation ? { rotation: image.rotation } : {}) };
        doc = { ...doc, layers: [...doc.layers, layer] }; ids.push(layer.id);
      }
    }
    if (ids.length > 1) doc = createGroup(doc, ids, `Página ${n}`).doc;
    x += width + GAP; height = Math.max(height, h);
  }
  if (!doc.layers.length) throw new Error("No se encontraron trazados ni texto: ábrelo como imagen.");
  for (const [id, c] of Object.entries(bitmaps)) setBitmap(id, c);
  doc = { ...doc, width: x - GAP, height };
  const names: Record<string, string> = { recorte: "máscaras de recorte", degradado: "degradados", patron: "motivos (quedan en gris)", mascara: "imágenes de máscara" };
  return { doc, bitmaps, pages, warning: missing.size ? `No se trajeron: ${[...missing].map((k) => names[k]).join(", ")}.` : "" };
}
