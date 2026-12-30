import { cleanAudio, resampleClipAudio } from "./remapAudio";
import {
  AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, QUALITY_MEDIUM, QUALITY_VERY_HIGH, WebMOutputFormat,
  getFirstEncodableAudioCodec, getFirstEncodableVideoCodec,
} from "mediabunny";
import { normalizeLoudness, frameCountFor, frameTime, audioSettings, audioGain, duckGain, clipEnd, clipRemapped, clipSpeed, frameAt, flatItems, audioTracks, getVideo, projectDuration, type StudioDocument } from "@estudio/document";
import { createCanvas } from "../render";
import { buildFxChain } from "./audioFx";
import { MediaPool, drawFrame, seekElement, type DrawSource } from "./engine";
import { decodeBlob, imageFor, loadImageFor, mediaBlob } from "./mediaStore";

export interface ExportOptions {
  /** alto de salida en px (el ancho conserva la proporción); 0 = igual que el proyecto */
  height: number;
  quality: "media" | "alta" | "maxima";
  /** Tasa de video en Mbps; si se da, manda sobre `quality`. */
  bitrateMbps?: number;
  /** Solo el audio mezclado, como WAV sin pérdida. */
  audioOnly?: boolean;
  /** Igualar el volumen de la mezcla al de las redes (-14 LUFS). */
  normalize?: boolean;
  onProgress?(p: { phase: "audio" | "video" | "final"; value: number }): void;
  signal?: AbortSignal;
}
export interface ExportResult { blob: Blob; ext: "mp4" | "webm" | "wav"; mime: string; codec: string; note?: string }

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
export class ExportCancelled extends Error { constructor() { super("Exportación cancelada"); } }

/** Mezcla todo el audio del proyecto (volumen, fundidos y cruces) con la frecuencia y canales del proyecto (48 kHz estéreo si no dice otra cosa). */
async function mixAudio(doc: StudioDocument, onProgress: (v: number) => void, signal?: AbortSignal, normalize?: boolean): Promise<AudioBuffer | null> {
  const v = getVideo(doc); const dur = projectDuration(v); const { sampleRate: rate, channels } = audioSettings(doc);
  const jobs = audioTracks(v).filter((t) => !t.muted).flatMap((t) => t.clips.filter((c) => c.kind === "media" && v.media[c.mediaId ?? ""]?.hasAudio && v.media[c.mediaId ?? ""].kind !== "image").map((c) => ({ t, c })));
  if (!jobs.length || dur <= 0) return null;
  const ctx = new OfflineAudioContext(channels, Math.ceil(dur * rate), rate);
  const cache = new Map<string, AudioBuffer | null>();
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
    const g = ctx.createGain(); const fx = buildFxChain(ctx); fx.update(c.audioFx, 0); src.connect(g).connect(fx.input); fx.output.connect(ctx.destination);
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
  const v = getVideo(doc); const dur = projectDuration(v);
  if (dur <= 0) throw new Error("La línea de tiempo está vacía.");
  if (opts.audioOnly) {
    opts.onProgress?.({ phase: "audio", value: 0 });
    const a = await mixAudio(doc, (x) => opts.onProgress?.({ phase: "audio", value: x }), opts.signal, opts.normalize);
    if (!a) throw new Error("El proyecto no tiene audio que exportar.");
    opts.onProgress?.({ phase: "final", value: 1 });
    return { blob: new Blob([encodeWav(a) as BlobPart], { type: "audio/wav" }), ext: "wav", mime: "audio/wav", codec: "pcm" };
  }
  const ratio = doc.width / doc.height;
  const H = even(opts.height > 0 ? opts.height : doc.height); const W = even(H * ratio);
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
  if (asrc && audio) { await asrc.add(audio); asrc.close(); }

  const pool = new MediaPool(() => null);
  const src: DrawSource = { video: (c) => (pool.entry(c.id)?.el as HTMLVideoElement) ?? null, image: (id, t) => (images.has(id) ? imageFor(id, t) : null) };
  const images = new Map<string, HTMLImageElement>();
  try {
    const total = frameCountFor(dur, fps);
    for (let i = 0; i < total; i++) {
      if (opts.signal?.aborted) throw new ExportCancelled();
      const t = frameTime(i, fps); const items = frameAt(v, t);
      const waits: Promise<void>[] = [];
      for (const it of flatItems(items)) {
        if (it.clip.kind !== "media") continue;
        const m = v.media[it.clip.mediaId ?? ""]; if (!m) continue;
        if (m.kind === "image") { if (!images.has(m.id)) { const im = await loadImageFor(m.id); if (im) images.set(m.id, im); } continue; }
        const e = pool.get(it.clip, v); if (e) waits.push(seekElement(e.el, it.sourceTime, 4000));
      }
      await Promise.all(waits);
      drawFrame(ctx, v, doc.width, t, src, items);
      await vsrc.add(t, frameTime(1, fps));
      pool.gc(new Set(flatItems(items).map((x) => x.clip.id)), 2500);
      if (i % 4 === 0) opts.onProgress?.({ phase: "video", value: i / total });
    }
    vsrc.close();
    opts.onProgress?.({ phase: "final", value: 1 });
    await output.finalize();
  } catch (e) {
    try { await output.cancel(); } catch { /* ya cerrado */ }
    throw e;
  } finally { pool.dispose(); }
  return { blob: new Blob([target.buffer!], { type: mime }), ext, mime, codec, note };
}

export { decodeBlob };
