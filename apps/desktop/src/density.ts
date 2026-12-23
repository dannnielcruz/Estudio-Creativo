import { setJpegDensity, setPngDensity } from "@estudio/document";

/** Si el proyecto fija una resolución, la escribe en el PNG o JPG exportado. */
export async function withDensity(blob: Blob, dpi: number | undefined): Promise<Blob> {
  if (!dpi || (blob.type !== "image/png" && blob.type !== "image/jpeg")) return blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const out = blob.type === "image/png" ? setPngDensity(bytes, dpi) : setJpegDensity(bytes, dpi);
  return new Blob([out as BlobPart], { type: blob.type });
}
