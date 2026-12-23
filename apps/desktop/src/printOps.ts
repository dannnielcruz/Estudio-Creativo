import { approxCmykBytes, encodePdfCmyk, extendBleed, type StudioDocument } from "@estudio/document";
import { exportBitmap } from "./render";
import { iccReady, iccRgbaToCmyk, useIcc } from "./icc";
import { saveFile } from "./platform";
import { useApp } from "./store";

const pipe = async (d: Uint8Array, s: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([d as BlobPart]).stream().pipeThrough(s)).arrayBuffer());
export const deflate = (d: Uint8Array) => pipe(d, new CompressionStream("deflate"));

export interface PrintPdfOptions { bleedMm: number; marks: boolean }
export const MAX_BLEED_MM = 10;

/** Exporta el documento como PDF CMYK (PDF/X-4 si hay perfil ICC), con sangrado y marcas de corte opcionales. */
export async function exportPrintPdf(d: StudioDocument, o: PrintPdfOptions = { bleedMm: d.setup?.bleedMm ?? 0, marks: false }): Promise<void> {
  const dpi = d.setup?.dpi ?? 300;
  const flat = await exportBitmap(d);
  const px = flat.getContext("2d")!.getImageData(0, 0, flat.width, flat.height);
  const bleedPx = Math.round((Math.max(0, Math.min(MAX_BLEED_MM, o.bleedMm)) * dpi) / 25.4);
  const ext = extendBleed(px.data, flat.width, flat.height, bleedPx);
  const icc = iccReady() ? useIcc.getState().profile : null;
  const pdf = await encodePdfCmyk({
    cmyk: icc ? iccRgbaToCmyk(ext.data) : approxCmykBytes(ext.data), width: ext.width, height: ext.height, title: d.name, dpi, bleedPx, marks: o.marks,
    ...(icc ? { icc: icc.bytes, profileName: icc.name } : {}), deflate,
  });
  const extra = bleedPx ? ` con ${o.bleedMm} mm de sangrado${o.marks ? " y marcas de corte" : ""}` : o.marks ? " con marcas de corte" : "";
  if (await saveFile({ blob: new Blob([pdf as BlobPart], { type: "application/pdf" }), defaultName: `${d.name}.pdf`, filterName: "PDF", extensions: ["pdf"] }))
    useApp.getState().toast(icc ? `Exportado como PDF/X-4${extra} con el perfil ${icc.name} (sin validar con un preflight oficial)` : `Exportado como PDF CMYK normal${extra}. Para PDF/X-4 carga un perfil ICC en Editar.`);
}
