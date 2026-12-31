/** Exportación pedida por un agente: la misma imagen que sacaría «Exportar como PNG/JPG». Rust escribe el archivo. */
import { bytesToBase64, exportSvg, type StudioDocument } from "@estudio/document";
import { proofCanvas } from "../colorMode";
import { withDensity } from "../density";
import { missingFonts } from "../projectFonts";
import { ensureAssets, exportBitmap, exportBlob, measureRun, rasterText } from "../render";
import { pdfOf } from "../vectorActions";

const MAX_BYTES = 200 * 1024 * 1024;

export type ExportFormat = "png" | "jpg" | "pdf" | "svg" | "video" | "psd";
export const exportFormat = (v: unknown): ExportFormat => (v === "jpg" || v === "pdf" || v === "svg" || v === "video" || v === "psd" ? v : "png");

const reply = async (doc: StudioDocument, blob: Blob, extension: string) => {
  if (blob.size > MAX_BYTES) throw new Error("La exportación pasa de 200 MB.");
  return { data: bytesToBase64(new Uint8Array(await blob.arrayBuffer())), extension, width: doc.width, height: doc.height, name: doc.name, missingFonts: missingFonts(doc) };
};

export async function renderExport(doc: StudioDocument, format: ExportFormat) {
  if (format === "pdf") return reply(doc, new Blob([(await pdfOf(doc)).bytes as BlobPart], { type: "application/pdf" }), "pdf");
  if (format === "psd") {
    const { buildPsd } = await import("../psdExport");
    const out = await buildPsd(doc, { editableText: true });
    return reply(doc, new Blob([out.bytes as BlobPart], { type: "image/vnd.adobe.photoshop" }), "psd");
  }
  if (format === "svg") {
    await ensureAssets(doc);
    const svg = exportSvg(doc, { measure: measureRun, rasterText: (l) => rasterText(doc, l) });
    return reply(doc, new Blob([svg], { type: "image/svg+xml" }), "svg");
  }
  if (format === "video") {
    const { exportVideo } = await import("../video/export");
    const out = await exportVideo(doc, { height: Math.min(doc.height, 1080), quality: "alta" });
    return reply(doc, out.blob, out.ext);
  }
  const type = format === "png" ? "image/png" : "image/jpeg";
  let blob: Blob;
  if (doc.colorMode === "cmyk") {
    // Como en Exportar: un documento CMYK sale como se ve impreso.
    const flat = await exportBitmap(doc);
    proofCanvas(flat);
    if (format === "jpg") {
      const context = flat.getContext("2d")!;
      context.globalCompositeOperation = "destination-over";
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, flat.width, flat.height);
    }
    blob = await new Promise<Blob>((done, fail) => flat.toBlob((b) => (b ? done(b) : fail(new Error("No se pudo exportar."))), type, 0.92));
  } else blob = await exportBlob(doc, type);
  return reply(doc, await withDensity(blob, doc.setup?.dpi), format);
}
