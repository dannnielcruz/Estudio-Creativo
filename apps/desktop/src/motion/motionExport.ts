import {
  BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat, getFirstEncodableVideoCodec,
} from "mediabunny";
import { frameCountFor, frameTime,
  GifEncoder, buildPalette, encodeApng, exportLottie, type Composition, type LottieImage, type StudioDocument, type TextLayer,
} from "@estudio/document";
import { createCanvas, ensureAssets, layerBounds, renderLayers } from "../render";
import { renderMotionFrame } from "./motionRender";
import type { ExportKind } from "./motionStore";

export interface ExportResult { blob: Blob; ext: string; mime: string; warnings: string[] }
export interface ExportOptions { scale: number; onProgress: (p: number) => void; signal?: { cancelled: boolean }; time?: number }

export const EXPORT_INFO: Record<ExportKind, { label: string; ext: string; hint: string }> = {
  mp4: { label: "Video MP4", ext: "mp4", hint: "Ideal para redes y presentaciones" },
  webm: { label: "Video WebM", ext: "webm", hint: "Para web; admite buena calidad con poco peso" },
  gif: { label: "GIF animado", ext: "gif", hint: "Funciona en cualquier lado (hasta 256 colores)" },
  apng: { label: "PNG animado", ext: "png", hint: "Colores completos y transparencia" },
  lottie: { label: "Lottie (JSON)", ext: "json", hint: "Animación vectorial ligera para apps y web" },
  png: { label: "PNG (fotograma actual)", ext: "png", hint: "Una imagen del instante del cabezal" },
};

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

function frameCanvas(doc: StudioDocument, scale: number, even2 = false) {
  const w = even2 ? even(doc.width * scale) : Math.max(1, Math.round(doc.width * scale));
  const h = even2 ? even(doc.height * scale) : Math.max(1, Math.round(doc.height * scale));
  const c = createCanvas(w, h);
  return { c, ctx: c.getContext("2d", { willReadFrequently: true })!, w, h, sx: w / doc.width, sy: h / doc.height };
}

function drawFrame(fc: ReturnType<typeof frameCanvas>, doc: StudioDocument, comp: Composition, t: number, opaque: boolean) {
  const { ctx, w, h, sx, sy } = fc;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
  if (opaque) { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h); }
  ctx.setTransform(sx, 0, 0, sy, 0, 0);
  renderMotionFrame(ctx, doc, comp, t, { transparent: !opaque && !doc.background });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

const frameCount = (comp: Composition) => frameCountFor(comp.duration, comp.fps);
const toBlobAsync = (c: HTMLCanvasElement, type = "image/png") => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("No se pudo crear la imagen"))), type));

async function exportVideo(kind: "mp4" | "webm", doc: StudioDocument, comp: Composition, o: ExportOptions): Promise<ExportResult> {
  const fc = frameCanvas(doc, o.scale, true);
  const { w, h } = fc; const fps = comp.fps;
  const codec = await getFirstEncodableVideoCodec(kind === "mp4" ? ["avc"] : ["vp9", "vp8"], { width: w, height: h, frameRate: fps }).catch(() => null);
  if (!codec) throw new Error(kind === "mp4" ? "Este sistema no puede crear MP4. Prueba con WebM o GIF." : "Este sistema no puede crear WebM. Prueba con MP4 o GIF.");
  const target = new BufferTarget();
  const output = new Output({ format: kind === "mp4" ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
  const src = new CanvasSource(fc.c, { codec, bitrate: QUALITY_HIGH });
  output.addVideoTrack(src, { frameRate: fps });
  await output.start();
  const n = frameCount(comp);
  try {
    for (let i = 0; i < n; i++) {
      if (o.signal?.cancelled) throw new Error("Exportación cancelada");
      drawFrame(fc, doc, comp, frameTime(i, fps), true);
      await src.add(frameTime(i, fps), frameTime(1, fps));
      if (i % 4 === 0) { o.onProgress(i / n); await tick(); }
    }
    src.close();
    await output.finalize();
  } catch (e) {
    try { await output.cancel(); } catch { /* ya cerrado */ }
    throw e;
  }
  const mime = kind === "mp4" ? "video/mp4" : "video/webm";
  return { blob: new Blob([target.buffer!], { type: mime }), ext: kind, mime, warnings: [] };
}

async function exportGif(doc: StudioDocument, comp: Composition, o: ExportOptions): Promise<ExportResult> {
  const fc = frameCanvas(doc, o.scale);
  const { w, h } = fc; const n = frameCount(comp);
  const fps = Math.min(comp.fps, 30);
  const total = Math.max(1, Math.round(comp.duration * fps));
  const transparent = !doc.background;
  // 1) paleta a partir de unos cuantos fotogramas repartidos
  const samples: { data: Uint8ClampedArray }[] = [];
  const nSamples = Math.min(10, total);
  for (let s = 0; s < nSamples; s++) {
    drawFrame(fc, doc, comp, (Math.floor((s * total) / nSamples) / fps), false);
    samples.push({ data: fc.ctx.getImageData(0, 0, w, h).data });
  }
  const palette = buildPalette(samples, transparent ? 255 : 256);
  samples.length = 0;
  // 2) codifica fotograma a fotograma
  const enc = new GifEncoder({ width: w, height: h, palette, fps, transparent });
  for (let i = 0; i < total; i++) {
    if (o.signal?.cancelled) throw new Error("Exportación cancelada");
    drawFrame(fc, doc, comp, i / fps, false);
    enc.addFrame(fc.ctx.getImageData(0, 0, w, h).data);
    if (i % 3 === 0) { o.onProgress(i / total); await tick(); }
  }
  void n;
  return { blob: new Blob([enc.finish() as BlobPart], { type: "image/gif" }), ext: "gif", mime: "image/gif", warnings: [] };
}

async function exportApng(doc: StudioDocument, comp: Composition, o: ExportOptions): Promise<ExportResult> {
  const fc = frameCanvas(doc, o.scale);
  const n = frameCount(comp); const pngs: Uint8Array[] = [];
  for (let i = 0; i < n; i++) {
    if (o.signal?.cancelled) throw new Error("Exportación cancelada");
    drawFrame(fc, doc, comp, i / comp.fps, false);
    pngs.push(new Uint8Array(await (await toBlobAsync(fc.c)).arrayBuffer()));
    if (i % 3 === 0) o.onProgress(i / n);
  }
  return { blob: new Blob([encodeApng(pngs, comp.fps) as BlobPart], { type: "image/png" }), ext: "png", mime: "image/png", warnings: [] };
}

/** Un texto con estilos en parte de sus letras, dibujado solo y con su giro, para meterlo en Lottie. */
function rasterText(doc: StudioDocument, l: TextLayer): LottieImage {
  const b = layerBounds(l), pad = Math.ceil(l.fontSize * 0.3);
  const rad = ((l.rotation ?? 0) * Math.PI) / 180, cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
  const w = b.width * cos + b.height * sin, h = b.width * sin + b.height * cos;
  const x = Math.floor(b.x + b.width / 2 - w / 2) - pad, y = Math.floor(b.y + b.height / 2 - h / 2) - pad;
  const c = createCanvas(Math.ceil(w) + pad * 2 + 1, Math.ceil(h) + pad * 2 + 1);
  const ctx = c.getContext("2d")!;
  ctx.translate(-x, -y);
  renderLayers(ctx, { ...doc, layers: [{ ...l, opacity: 1, blendMode: "normal", visible: true }] }, { allLayers: doc.layers });
  return { src: c.toDataURL("image/png"), x, y, width: c.width, height: c.height };
}

export async function exportMotion(kind: ExportKind, doc: StudioDocument, comp: Composition, o: ExportOptions): Promise<ExportResult> {
  await ensureAssets(doc);
  o.onProgress(0);
  let res: ExportResult;
  if (kind === "mp4" || kind === "webm") res = await exportVideo(kind, doc, comp, o);
  else if (kind === "gif") res = await exportGif(doc, comp, o);
  else if (kind === "apng") res = await exportApng(doc, comp, o);
  else if (kind === "lottie") {
    const { json, warnings } = exportLottie(doc, comp, { rasterText: (l) => rasterText(doc, l) });
    res = { blob: new Blob([JSON.stringify(json)], { type: "application/json" }), ext: "json", mime: "application/json", warnings };
  } else {
    const fc = frameCanvas(doc, o.scale);
    drawFrame(fc, doc, comp, o.time ?? 0, false);
    res = { blob: await toBlobAsync(fc.c), ext: "png", mime: "image/png", warnings: [] };
  }
  o.onProgress(1);
  return res;
}
