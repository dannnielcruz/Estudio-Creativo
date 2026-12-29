/** Vista previa para agentes: la página abierta, aplanada sobre blanco y reducida. Solo lectura. */
import type { StudioDocument } from "@estudio/document";
import { createCanvas, exportBitmap } from "../render";

export const PREVIEW_DEFAULT = 1024;
export const PREVIEW_MAX = 2000;

export function previewSize(width: number, height: number, maxSize: number = PREVIEW_DEFAULT) {
  const limit = Math.min(PREVIEW_MAX, Math.max(64, Math.round(maxSize)));
  const scale = Math.min(1, limit / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export async function renderPreview(doc: StudioDocument, revision: number, maxSize?: number) {
  const full = await exportBitmap(doc);
  const size = previewSize(doc.width, doc.height, maxSize);
  const small = createCanvas(size.width, size.height);
  const context = small.getContext("2d")!;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size.width, size.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(full, 0, 0, size.width, size.height);
  const mimeType = "image/jpeg";
  const data = small.toDataURL(mimeType, 0.85).split(",")[1];
  return { ...size, revision, mimeType, data };
}
