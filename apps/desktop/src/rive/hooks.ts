/** Lo que el exportador de Rive necesita del lienzo: contornos de texto e imágenes de lo que no es vectorial. */
import { type Layer, type RiveHooks, type StudioDocument } from "@estudio/document";
import { createCanvas, layerBounds, renderLayers } from "../render";
import { textToGlyphLayers, textToPathLayers, TextToPathError } from "../textToPath";

const MAX_SIDE = 4096;

export function riveHooks(doc: StudioDocument): RiveHooks {
  return {
    async outlines(layer, perGlyph) {
      // La posición y la opacidad las pone la animación.
      const flat = { ...layer, mask: undefined, fx: undefined, clip: false };
      try {
        if (perGlyph) {
          const { layers, total } = await textToGlyphLayers(flat);
          return { glyphs: layers.map((g) => ({ layer: g.layer, index: g.index })), total };
        }
        return { glyphs: (await textToPathLayers(flat)).map((l) => ({ layer: l, index: 0 })), total: 0 };
      } catch (e) {
        if (e instanceof TextToPathError) return null;
        throw e;
      }
    },
    async image(layer) {
      return layerImage(doc, layer);
    },
  };
}

/** La capa sola (con su máscara, ajustes y estilos), recortada a lo que tiene dibujado. */
export async function layerImage(doc: StudioDocument, layer: Layer) {
  const b = layerBounds(layer), fx = layer.fx;
  const pad = 8 + Math.ceil(Math.max(
    fx?.shadow?.enabled ? Math.max(Math.abs(fx.shadow.dx), Math.abs(fx.shadow.dy)) + fx.shadow.blur * 2 : 0,
    fx?.glow?.enabled ? fx.glow.size * 2 : 0, fx?.stroke?.enabled ? fx.stroke.width : 0,
  ));
  // El lienzo de trabajo cubre el documento y lo que la capa tenga fuera de él.
  const x0 = Math.floor(Math.min(0, b.x - pad)), y0 = Math.floor(Math.min(0, b.y - pad));
  const w = Math.min(MAX_SIDE, Math.ceil(Math.max(doc.width, b.x + b.width + pad)) - x0);
  const h = Math.min(MAX_SIDE, Math.ceil(Math.max(doc.height, b.y + b.height + pad)) - y0);
  const c = createCanvas(w, h), ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.translate(-x0, -y0);
  renderLayers(ctx, { ...doc, groups: [], layers: [{ ...layer, opacity: 1, blendMode: "normal", visible: true, clip: false }] }, { allLayers: doc.layers });
  const data = ctx.getImageData(0, 0, w, h).data;
  let left = w, top = h, right = -1, bottom = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!data[(y * w + x) * 4 + 3]) continue;
    if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; bottom = y;
  }
  if (right < 0) return null;
  const out = createCanvas(right - left + 1, bottom - top + 1);
  out.getContext("2d")!.drawImage(c, -left, -top);
  const blob = await new Promise<Blob>((res, rej) => out.toBlob((v) => (v ? res(v) : rej(new Error("No se pudo crear la imagen"))), "image/png"));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), pxWidth: out.width, pxHeight: out.height, x: left + x0, y: top + y0, width: out.width, height: out.height };
}
