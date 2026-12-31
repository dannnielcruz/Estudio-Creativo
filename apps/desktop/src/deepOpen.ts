/** Convierte el resultado de un proceso (RAW, HDR, panorama) en un archivo de imagen que el proyecto sabe abrir. */
import type { Deep } from "@estudio/document";
import { deepJob } from "./deepStore";

export async function canvasFile(c: HTMLCanvasElement, name: string): Promise<File> {
  const blob = await new Promise<Blob | null>((done) => c.toBlob(done, "image/png"));
  if (!blob) throw new Error("No se pudo preparar la imagen.");
  return new File([blob], name, { type: "image/png" });
}

/** PNG de 16 bits. El original sigue en memoria para revelarlo sin volver a leerlo. */
export async function deepFile(deep: Deep, name: string): Promise<File> {
  const png = await deepJob<Uint8Array>("encode", { deep });
  return new File([png as BlobPart], name, { type: "image/png" });
}
