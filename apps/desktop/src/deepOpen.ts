/** Convierte el resultado de un proceso (RAW, HDR, panorama) en un archivo de imagen que el proyecto sabe abrir. */
import type { Deep } from "@estudio/document";
import { deepJob } from "./deepStore";
import type { Encoded } from "./deep.worker";
import { createCanvas } from "./render";

export async function canvasFile(c: HTMLCanvasElement, name: string): Promise<File> {
  const blob = await new Promise<Blob | null>((done) => c.toBlob(done, "image/png"));
  if (!blob) throw new Error("No se pudo preparar la imagen.");
  return new File([blob], name, { type: "image/png" });
}

/** El lienzo de 8 bits de una foto de 16, por franjas: no hace falta volver a descomprimir el PNG. */
export function deepCanvas(deep: Deep): HTMLCanvasElement {
  const { width: w, height: h, data } = deep, c = createCanvas(w, h), ctx = c.getContext("2d")!;
  const band = ctx.createImageData(w, Math.min(h, 256));
  for (let y0 = 0; y0 < h; y0 += band.height) {
    const n = Math.min(band.height, h - y0) * w;
    for (let i = 0, j = y0 * w * 3, o = 0; i < n; i++, j += 3, o += 4) {
      band.data[o] = data[j] >> 8; band.data[o + 1] = data[j + 1] >> 8; band.data[o + 2] = data[j + 2] >> 8; band.data[o + 3] = 255;
    }
    ctx.putImageData(band, 0, y0);
  }
  return c;
}

export const pngFile = (parts: Uint8Array[], name: string) => new File(parts as BlobPart[], name, { type: "image/png" });

export interface DeepImage { file: File; deep: Deep; canvas: HTMLCanvasElement }

/**
 * PNG de 16 bits y lienzo de una foto recién revelada. La foto se presta al proceso aparte y vuelve: `deep`
 * del resultado es la que hay que usar, la que se pasó queda vacía.
 */
export async function deepImage(deep: Deep, name: string): Promise<DeepImage> {
  const done = await deepJob<Encoded>("encode", { deep }, [deep.data.buffer]);
  return { file: pngFile(done.parts, name), deep: done.deep, canvas: deepCanvas(done.deep) };
}
