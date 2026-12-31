/** Exportación pedida por un agente: la misma imagen que sacaría «Exportar como PNG/JPG». Rust escribe el archivo. */
import {
  applyInks, approxCmykBytes, bytesToBase64, carouselSlides, contentOf, encodeEps, encodeTiffCmyk, exportRiveUi, exportSvg, postsToIcs, scheduledPosts, visiblePosts, siteFiles, zipFiles, type StudioDocument,
} from "@estudio/document";
import { publishPackage } from "../content/calendarActions";
import { exportSocial } from "../content/export";
import { renderProfilePng } from "../content/profileRender";
import { encodeCanvas } from "../encodeImage";
import { renderForWeb } from "../exportWeb";
import { riveUiHooks } from "../rive/uiHooks";
import { iccReady, iccRgbaToCmyk, restoreIcc, useIcc } from "../icc";
import { measurer, reactPackage } from "../uiActions";
import { proofCanvas } from "../colorMode";
import { withDensity } from "../density";
import { missingFonts } from "../projectFonts";
import { ensureAssets, exportBitmap, exportBlob, measureRun, rasterText } from "../render";
import { pdfOf } from "../vectorActions";

const MAX_BYTES = 200 * 1024 * 1024;

export const EXPORT_FORMATS = ["png", "jpg", "pdf", "svg", "video", "psd", "tiff", "web", "eps", "html", "carrusel", "paginas", "audio", "gif", "rive", "calendario", "paquete", "perfil", "react", "foto16"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export const exportFormat = (v: unknown): ExportFormat => EXPORT_FORMATS.find((f) => f === v) ?? "png";

const zip = (files: { path: string; data: Uint8Array | string }[]) => new Blob([zipFiles(files) as BlobPart], { type: "application/zip" });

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
  if (format === "video" || format === "audio" || format === "gif") {
    const { exportVideo } = await import("../video/export");
    const out = await exportVideo(doc, {
      height: Math.min(doc.height, format === "gif" ? 480 : 1080),
      quality: "alta",
      audioOnly: format === "audio",
      gifFps: format === "gif" ? 12 : undefined,
    });
    return reply(doc, out.blob, out.ext);
  }
  if (format === "tiff") {
    const flat = await exportBitmap(doc);
    const px = flat.getContext("2d")!.getImageData(0, 0, flat.width, flat.height);
    await restoreIcc();
    const icc = iccReady() ? useIcc.getState().profile : null;
    const cmyk = icc ? iccRgbaToCmyk(px.data) : approxCmykBytes(px.data);
    if (doc.colorMode === "cmyk") applyInks(cmyk, px.data, doc.print);
    const tiff = encodeTiffCmyk(px.data, flat.width, flat.height, doc.setup?.dpi ?? 300, { cmyk, ...(icc ? { icc: icc.bytes } : {}) });
    return reply(doc, new Blob([tiff as BlobPart], { type: "image/tiff" }), "tif");
  }
  if (format === "web") {
    const options = { format: "webp" as const, quality: 85, scalePct: 100 };
    return reply(doc, await encodeCanvas(await renderForWeb(doc, options), options.format, options.quality), "webp");
  }
  if (format === "eps") {
    await ensureAssets(doc);
    return reply(doc, new Blob([encodeEps(doc).text], { type: "application/postscript" }), "eps");
  }
  if (format === "html") {
    if (!doc.ui) throw new Error("Este proyecto no tiene pantallas de UI / Web.");
    await ensureAssets(doc);
    const files = siteFiles(doc.ui, { measurer, asset: (id) => doc.assets[id]?.src });
    if (!files.length) throw new Error("No hay pantallas para exportar.");
    return reply(doc, zip(files), "zip");
  }
  if (format === "react") {
    if (!doc.ui) throw new Error("Este proyecto no tiene pantallas de UI / Web.");
    await ensureAssets(doc);
    const out = await reactPackage(doc);
    if (!out.screens.length) throw new Error("No hay pantallas para exportar.");
    return { ...(await reply(doc, zip(out.files), "zip")), warnings: out.warnings };
  }
  if (format === "foto16") {
    const { deepTiff } = await import("../components/DeepExportDialog");
    return reply(doc, await deepTiff(doc), "tif");
  }
  if (format === "rive") {
    if (!doc.ui) throw new Error("Este proyecto no tiene pantallas de UI / Web.");
    await ensureAssets(doc);
    const { bytes, warnings } = await exportRiveUi(doc.ui, null, riveUiHooks(doc));
    return { ...(await reply(doc, new Blob([bytes as BlobPart], { type: "application/octet-stream" }), "riv")), warnings };
  }
  if (format === "calendario") {
    const posts = scheduledPosts(doc).filter((p) => p.status !== "publicada");
    if (!posts.length) throw new Error("No hay publicaciones con fecha.");
    return reply(doc, new Blob([postsToIcs(doc, posts, new Date())], { type: "text/calendar" }), "ics");
  }
  if (format === "paquete") {
    await ensureAssets(doc);
    const posts = scheduledPosts(doc).filter((p) => p.status !== "publicada");
    if (!posts.length) throw new Error("No hay publicaciones con fecha.");
    const files: { path: string; data: Uint8Array }[] = [];
    for (const [i, post] of posts.entries()) {
      for (const f of await publishPackage(doc, post)) files.push({ path: `${String(i + 1).padStart(2, "0")}-${post.at!.slice(0, 10)}/${f.path}`, data: f.data });
    }
    return reply(doc, zip(files), "zip");
  }
  if (format === "perfil") {
    if (!visiblePosts(doc).length) throw new Error("El perfil todavía no tiene publicaciones.");
    await ensureAssets(doc);
    return reply(doc, await renderProfilePng(doc, false), "png");
  }
  if (format === "carrusel" || format === "paginas") {
    await ensureAssets(doc);
    const slides = format === "carrusel" ? contentOf(doc).carousels[0] : undefined;
    if (format === "carrusel" && !slides) throw new Error("Este proyecto no tiene carrusel.");
    const boards = slides ? carouselSlides(doc, slides) : doc.artboards;
    const files: { path: string; data: Uint8Array }[] = [];
    for (const [i, b] of boards.entries()) {
      const path = `${String(i + 1).padStart(2, "0")}.png`;
      const out = await exportSocial(doc, [{ artboardId: b.id, path, width: Math.round(b.width), height: Math.round(b.height) }], "png");
      files.push({ path, data: new Uint8Array(await out.blob.arrayBuffer()) });
    }
    if (!files.length) throw new Error("No hay mesas que exportar.");
    return reply(doc, zip(files), "zip");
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
