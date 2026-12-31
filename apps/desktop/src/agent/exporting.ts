/** Exportación pedida por un agente: la misma imagen que sacaría «Exportar como PNG/JPG». Rust escribe el archivo. */
import { bytesToBase64, type StudioDocument } from "@estudio/document";
import { proofCanvas } from "../colorMode";
import { withDensity } from "../density";
import { missingFonts } from "../projectFonts";
import { exportBitmap, exportBlob } from "../render";

const MAX_BYTES = 50 * 1024 * 1024;

export async function renderExport(doc: StudioDocument, format: "png" | "jpg") {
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
  blob = await withDensity(blob, doc.setup?.dpi);
  if (blob.size > MAX_BYTES) throw new Error("La imagen pasa de 50 MB.");
  return { data: bytesToBase64(new Uint8Array(await blob.arrayBuffer())), width: doc.width, height: doc.height, name: doc.name, missingFonts: missingFonts(doc) };
}
