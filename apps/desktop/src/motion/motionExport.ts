import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4Target } from "mp4-muxer";
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmTarget } from "webm-muxer";
import {
  GifEncoder, buildPalette, encodeApng, exportLottie, type Composition, type StudioDocument,
} from "@estudio/document";
import { createCanvas, ensureAssets } from "../render";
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

const frameCount = (comp: Composition) => Math.max(1, Math.round(comp.duration * comp.fps));
const toBlobAsync = (c: HTMLCanvasElement, type = "image/png") => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("No se pudo crear la imagen"))), type));

async function exportVideo(kind: "mp4" | "webm", doc: StudioDocument, comp: Composition, o: ExportOptions): Promise<ExportResult> {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined")
    throw new Error("Este sistema no puede codificar video aquí. Prueba con GIF, PNG animado o Lottie.");
  const fc = frameCanvas(doc, o.scale, true);
  const { w, h } = fc; const fps = comp.fps;
  const bitrate = Math.min(40e6, Math.max(1.5e6, Math.round(w * h * fps * 0.12)));
  const tries = kind === "mp4"
    ? [{ codec: "avc1.640034" }, { codec: "avc1.640028" }, { codec: "avc1.4d0028" }, { codec: "avc1.42001f" }]
    : [{ codec: "vp09.00.10.08" }, { codec: "vp8" }];
  let cfg: VideoEncoderConfig | null = null;
  for (const t of tries) {
    const c: VideoEncoderConfig = { codec: t.codec, width: w, height: h, bitrate, framerate: fps, ...(kind === "mp4" ? { avc: { format: "avc" as const } } : {}) };
    try { const s = await VideoEncoder.isConfigSupported(c); if (s.supported) { cfg = s.config as VideoEncoderConfig; break; } } catch { /* siguiente */ }
  }
  if (!cfg) throw new Error(kind === "mp4" ? "Este sistema no puede crear MP4. Prueba con WebM o GIF." : "Este sistema no puede crear WebM. Prueba con MP4 o GIF.");
  const target = kind === "mp4" ? new Mp4Target() : new WebmTarget();
  const muxer: any = kind === "mp4"
    ? new Mp4Muxer({ target: target as Mp4Target, video: { codec: "avc", width: w, height: h }, fastStart: "in-memory" })
    : new WebmMuxer({ target: target as WebmTarget, video: { codec: cfg.codec.startsWith("vp09") ? "V_VP9" : "V_VP8", width: w, height: h, frameRate: fps } });
  let failure: Error | null = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failure = e as Error; } });
  enc.configure(cfg);
  const n = frameCount(comp);
  for (let i = 0; i < n; i++) {
    if (o.signal?.cancelled) { enc.close(); throw new Error("Exportación cancelada"); }
    if (failure) throw failure;
    drawFrame(fc, doc, comp, i / fps, true);
    const frame = new VideoFrame(fc.c, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
    enc.encode(frame, { keyFrame: i % Math.max(1, Math.round(fps * 2)) === 0 });
    frame.close();
    while (enc.encodeQueueSize > 6) await tick();
    if (i % 4 === 0) { o.onProgress(i / n); await tick(); }
  }
  await enc.flush(); enc.close();
  if (failure) throw failure;
  muxer.finalize();
  const mime = kind === "mp4" ? "video/mp4" : "video/webm";
  return { blob: new Blob([(target as Mp4Target).buffer], { type: mime }), ext: kind, mime, warnings: [] };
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

export async function exportMotion(kind: ExportKind, doc: StudioDocument, comp: Composition, o: ExportOptions): Promise<ExportResult> {
  await ensureAssets(doc);
  o.onProgress(0);
  let res: ExportResult;
  if (kind === "mp4" || kind === "webm") res = await exportVideo(kind, doc, comp, o);
  else if (kind === "gif") res = await exportGif(doc, comp, o);
  else if (kind === "apng") res = await exportApng(doc, comp, o);
  else if (kind === "lottie") {
    const { json, warnings } = exportLottie(doc, comp);
    res = { blob: new Blob([JSON.stringify(json)], { type: "application/json" }), ext: "json", mime: "application/json", warnings };
  } else {
    const fc = frameCanvas(doc, o.scale);
    drawFrame(fc, doc, comp, o.time ?? 0, false);
    res = { blob: await toBlobAsync(fc.c), ext: "png", mime: "image/png", warnings: [] };
  }
  o.onProgress(1);
  return res;
}
