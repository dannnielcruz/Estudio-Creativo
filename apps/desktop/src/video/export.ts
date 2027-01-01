import { cleanAudio, resampleClipAudio } from "./remapAudio";
import {
  AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, QUALITY_MEDIUM, QUALITY_VERY_HIGH, WebMOutputFormat,
  getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
} from "mediabunny";
import { GifEncoder, buildPalette, normalizeLoudness, frameCountFor, frameTime, audioSettings, audioGain, duckGain, trackMix, clipEnd, clipRemapped, clipSpeed, frameAt, flatItems, audioTracks, getVideo, projectDuration, type StudioDocument } from "@estudio/document";
import { createCanvas } from "../render";
import { buildFxChain } from "./audioFx";
import { MixGraph } from "./mixGraph";
import { MediaPool, drawFrame, seekElement, type DrawSource } from "./engine";
import { decodeBlob, imageFor, loadImageFor, mediaBlob } from "./mediaStore";

export interface ExportOptions {
  /** alto de salida en px (el ancho conserva la proporción); 0 = igual que el proyecto */
  height: number;
  quality: "media" | "alta" | "maxima";
  /** Tasa de video en Mbps; si se da, manda sobre `quality`. */
  bitrateMbps?: number;
  /** Exporta solo este tramo del montaje (segundos). */
  range?: { start: number; end: number };
  /** GIF animado (sin sonido) a estos fotogramas por segundo, en lugar de MP4. */
  gifFps?: number;
  /** Solo el audio mezclado, como WAV sin pérdida. */
  audioOnly?: boolean;
  /** Igualar el volumen de la mezcla al de las redes (-14 LUFS). */
  normalize?: boolean;
  onProgress?(p: { phase: "audio" | "video" | "final"; value: number }): void;
  signal?: AbortSignal;
}
export interface ExportResult { blob: Blob; ext: "mp4" | "webm" | "wav" | "gif"; mime: string; codec: string; note?: string }

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
export class ExportCancelled extends Error { constructor() { super("Exportación cancelada"); } }

/** Un GIF más largo pesa demasiado para compartirlo y puede agotar la memoria. */
export const GIF_MAX_SECONDS = 60;

/** Pinta en `ctx` el instante `t` del montaje, esperando a que los medios lleguen a ese punto. */
function frameRenderer(doc: StudioDocument, ctx: CanvasRenderingContext2D) {
  const v = getVideo(doc);
  const pool = new MediaPool(() => null);
  const images = new Map<string, HTMLImageElement>();
  const src: DrawSource = { video: (c) => (pool.entry(c.id)?.el as HTMLVideoElement) ?? null, image: (id, t) => (images.has(id) ? imageFor(id, t) : null) };
  return {
    async draw(t: number) {
      const items = frameAt(v, t);
      const waits: Promise<void>[] = [];
      for (const it of flatItems(items)) {
        if (it.clip.kind !== "media") continue;
        const m = v.media[it.clip.mediaId ?? ""]; if (!m) continue;
        if (m.kind === "image") { if (!images.has(m.id)) { const im = await loadImageFor(m.id); if (im) images.set(m.id, im); } continue; }
        const e = pool.get(it.clip, v); if (e) waits.push(seekElement(e.el, it.sourceTime, 4000));
      }
      await Promise.all(waits);
      drawFrame(ctx, v, doc.width, t, src, items);
      pool.gc(new Set(flatItems(items).map((x) => x.clip.id)), 2500);
    },
    dispose: () => pool.dispose(),
  };
}

async function exportGif(doc: StudioDocument, opts: ExportOptions, W: number, H: number, fps: number, dur: number, from: number): Promise<ExportResult> {
  if (dur > GIF_MAX_SECONDS) throw new Error(`Un GIF admite como máximo ${GIF_MAX_SECONDS} segundos. Acorta la línea de tiempo o exporta como video.`);
  if (W > 1920 || H > 1920) throw new Error("Un GIF admite como máximo 1920 px de lado: elige un tamaño menor.");
  const canvas = createCanvas(W, H); const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true })!;
  const renderer = frameRenderer(doc, ctx);
  const check = () => { if (opts.signal?.aborted) throw new ExportCancelled(); };
  try {
    const total = Math.max(1, Math.round(dur * fps));
    // La paleta (256 colores) sale de fotogramas repartidos por todo el montaje.
    const samples: { data: Uint8ClampedArray }[] = [];
    const n = Math.min(10, total);
    for (let i = 0; i < n; i++) { check(); await renderer.draw(from + Math.floor((i * total) / n) / fps); samples.push({ data: ctx.getImageData(0, 0, W, H).data }); }
    const enc = new GifEncoder({ width: W, height: H, palette: buildPalette(samples, 256), fps, transparent: false });
    samples.length = 0;
    for (let i = 0; i < total; i++) {
      check();
      await renderer.draw(from + i / fps);
      enc.addFrame(ctx.getImageData(0, 0, W, H).data);
      if (i % 4 === 0) { opts.onProgress?.({ phase: "video", value: i / total }); await new Promise((r) => setTimeout(r)); }
    }
    opts.onProgress?.({ phase: "final", value: 1 });
    return { blob: new Blob([enc.finish() as BlobPart], { type: "image/gif" }), ext: "gif", mime: "image/gif", codec: "gif" };
  } finally { renderer.dispose(); }
}

/** Mezcla todo el audio del proyecto (volumen, fundidos y cruces) con la frecuencia y canales del proyecto (48 kHz estéreo si no dice otra cosa). */
async function mixAudio(doc: StudioDocument, onProgress: (v: number) => void, signal?: AbortSignal, normalize?: boolean): Promise<AudioBuffer | null> {
  const v = getVideo(doc); const dur = projectDuration(v); const { sampleRate: rate, channels } = audioSettings(doc);
  const jobs = audioTracks(v).filter((t) => trackMix(v, t).gain > 0).flatMap((t) => t.clips.filter((c) => c.kind === "media" && v.media[c.mediaId ?? ""]?.hasAudio && v.media[c.mediaId ?? ""].kind !== "image").map((c) => ({ t, c })));
  if (!jobs.length || dur <= 0) return null;
  const ctx = new OfflineAudioContext(channels, Math.ceil(dur * rate), rate);
  const cache = new Map<string, AudioBuffer | null>();
  const mixer = new MixGraph(ctx);
  let n = 0;
  for (const { t, c } of jobs) {
    if (signal?.aborted) throw new ExportCancelled();
    const id = c.mediaId!;
    if (!cache.has(id)) {
      const blob = mediaBlob(id);
      try { cache.set(id, blob ? await ctx.decodeAudioData((await blob.arrayBuffer()).slice(0)) : null); } catch { cache.set(id, null); }
    }
    onProgress(++n / jobs.length);
    const decoded = cache.get(id); if (!decoded) continue;
    const buf = await cleanAudio((ch, len, r) => ctx.createBuffer(ch, len, r), decoded, c);
    const src = ctx.createBufferSource();
    const g = ctx.createGain(); const fx = buildFxChain(ctx); fx.update(c.audioFx, 0); src.connect(g).connect(fx.input); fx.output.connect(mixer.input(v, t));
    const gainAt = (x: number) => audioGain(t, c, x) * duckGain(v, t, x);
    const step = 0.04; g.gain.setValueAtTime(gainAt(c.start + 1e-4), Math.max(0, c.start));
    for (let x = c.start + step; x < clipEnd(c); x += step) g.gain.linearRampToValueAtTime(gainAt(x), x);
    g.gain.linearRampToValueAtTime(0, clipEnd(c));
    if (clipRemapped(c)) {
      // Al revés o con curva: se vuelve a muestrear el audio según el tiempo del clip.
      const out = resampleClipAudio((ch, len, r) => ctx.createBuffer(ch, len, r), buf, c, rate);
      src.buffer = out; src.start(c.start, 0, c.duration);
      continue;
    }
    src.buffer = buf; const sp = clipSpeed(c); src.playbackRate.value = sp;
    src.start(c.start, c.in, c.duration * sp);
  }
  const mix = await ctx.startRendering();
  if (normalize) normalizeLoudness(Array.from({ length: mix.numberOfChannels }, (_, i) => mix.getChannelData(i)), mix.sampleRate);
  return mix;
}

/** WAV de 16 bits (PCM) a partir de un AudioBuffer. */
/** El tramo `[from, from + dur]` de la mezcla. */
function cut(buf: AudioBuffer, from: number, dur: number): AudioBuffer {
  const rate = buf.sampleRate; const start = Math.min(buf.length - 1, Math.round(from * rate)), length = Math.max(1, Math.min(buf.length - start, Math.round(dur * rate)));
  if (!start && length === buf.length) return buf;
  const out = new AudioBuffer({ length, numberOfChannels: buf.numberOfChannels, sampleRate: rate });
  for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).subarray(start, start + length), c);
  return out;
}

export function encodeWav(buf: AudioBuffer): Uint8Array {
  const ch = buf.numberOfChannels, len = buf.length, data = ch * len * 2;
  const out = new DataView(new ArrayBuffer(44 + data));
  const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) out.setUint8(o + i, t.charCodeAt(i)); };
  str(0, "RIFF"); out.setUint32(4, 36 + data, true); str(8, "WAVE"); str(12, "fmt "); out.setUint32(16, 16, true); out.setUint16(20, 1, true);
  out.setUint16(22, ch, true); out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
  str(36, "data"); out.setUint32(40, data, true);
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) { const x = Math.max(-1, Math.min(1, chans[c][i])); out.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true); o += 2; }
  return new Uint8Array(out.buffer);
}

export async function exportVideo(doc: StudioDocument, opts: ExportOptions): Promise<ExportResult> {
  const v = getVideo(doc); const full = projectDuration(v);
  if (full <= 0) throw new Error("La línea de tiempo está vacía.");
  const from = Math.max(0, Math.min(full, opts.range?.start ?? 0)), dur = Math.min(full, opts.range?.end ?? full) - from;
  if (dur <= 0.01) throw new Error("El rango marcado está vacío.");
  if (opts.audioOnly) {
    opts.onProgress?.({ phase: "audio", value: 0 });
    const a = await mixAudio(doc, (x) => opts.onProgress?.({ phase: "audio", value: x }), opts.signal, opts.normalize);
    if (!a) throw new Error("El proyecto no tiene audio que exportar.");
    opts.onProgress?.({ phase: "final", value: 1 });
    return { blob: new Blob([encodeWav(cut(a, from, dur)) as BlobPart], { type: "audio/wav" }), ext: "wav", mime: "audio/wav", codec: "pcm" };
  }
  const ratio = doc.width / doc.height;
  const H = even(opts.height > 0 ? opts.height : doc.height); const W = even(H * ratio);
  if (opts.gifFps) return exportGif(doc, opts, W, H, opts.gifFps, dur, from);
  const fps = v.fps;
  const q = opts.bitrateMbps && opts.bitrateMbps > 0 ? Math.round(Math.min(200, opts.bitrateMbps) * 1_000_000) : opts.quality === "maxima" ? QUALITY_VERY_HIGH : opts.quality === "alta" ? QUALITY_HIGH : QUALITY_MEDIUM;

  // Códec: H.264 (MP4) si el sistema puede codificarlo; si no, VP9/VP8 en WebM.
  const mp4Codec = await getFirstEncodableVideoCodec(["avc"], { width: W, height: H, frameRate: fps }).catch(() => null);
  let format: Mp4OutputFormat | WebMOutputFormat, codec: string, ext: "mp4" | "webm", mime: string, note: string | undefined;
  if (mp4Codec) { format = new Mp4OutputFormat(); codec = "avc"; ext = "mp4"; mime = "video/mp4"; }
  else {
    const web = await getFirstEncodableVideoCodec(["vp9", "vp8", "av1"], { width: W, height: H, frameRate: fps });
    if (!web) throw new Error("Este equipo no puede codificar video. Actualiza la app o el sistema.");
    format = new WebMOutputFormat(); codec = web; ext = "webm"; mime = "video/webm";
    note = "Este equipo no puede escribir H.264, así que se exportó como WebM.";
  }

  opts.onProgress?.({ phase: "audio", value: 0 });
  const audio = await mixAudio(doc, (x) => opts.onProgress?.({ phase: "audio", value: x }), opts.signal, opts.normalize);

  const target = new BufferTarget();
  const output = new Output({ format, target });
  const canvas = createCanvas(W, H); const ctx = canvas.getContext("2d", { alpha: false })!;
  const vsrc = new CanvasSource(canvas, { codec: codec as any, bitrate: q });
  output.addVideoTrack(vsrc, { frameRate: fps });
  let asrc: AudioBufferSource | null = null;
  if (audio) {
    const ac = await getFirstEncodableAudioCodec(ext === "mp4" ? ["aac", "opus"] : ["opus", "vorbis"], { numberOfChannels: audio.numberOfChannels, sampleRate: audio.sampleRate }).catch(() => null);
    if (ac) { asrc = new AudioBufferSource({ codec: ac, bitrate: QUALITY_HIGH }); output.addAudioTrack(asrc); }
    else note = (note ? note + " " : "") + "Este equipo no puede codificar el audio: el video salió sin sonido.";
  }
  await output.start();
  if (asrc && audio) { await asrc.add(cut(audio, from, dur)); asrc.close(); }

  const renderer = frameRenderer(doc, ctx);
  try {
    const total = frameCountFor(dur, fps);
    for (let i = 0; i < total; i++) {
      if (opts.signal?.aborted) throw new ExportCancelled();
      const t = frameTime(i, fps);
      await renderer.draw(from + t);
      await vsrc.add(t, frameTime(1, fps));
      if (i % 4 === 0) opts.onProgress?.({ phase: "video", value: i / total });
    }
    vsrc.close();
    opts.onProgress?.({ phase: "final", value: 1 });
    await output.finalize();
  } catch (e) {
    try { await output.cancel(); } catch { /* ya cerrado */ }
    throw e;
  } finally { renderer.dispose(); }
  return { blob: new Blob([target.buffer!], { type: mime }), ext, mime, codec, note };
}

export { decodeBlob };
