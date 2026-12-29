import { STILL_DURATION, type MediaItem, type MediaKind } from "@estudio/document";
import { uid, matchMediaFiles } from "@estudio/document";
import { decodeGif, gifFrameAt, type Gif } from "./gif";

/**
 * Archivos de medios del proyecto de video. Los videos pesan demasiado para ir dentro del documento,
 * así que viven aparte: en memoria durante la sesión y en IndexedDB para reabrir el proyecto en este equipo.
 */

interface Entry { blob: Blob; url: string }
const entries = new Map<string, Entry>();
const images = new Map<string, HTMLImageElement>();
const gifs = new Map<string, Gif | null>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());
export const subscribeMedia = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export const hasMedia = (id: string) => entries.has(id);
export const mediaUrl = (id: string) => entries.get(id)?.url ?? null;
export const mediaBlob = (id: string) => entries.get(id)?.blob ?? null;

const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|ogv|avi|3gp)$/i;
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|aif|aiff)$/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;

export function kindOfFile(f: { name: string; type: string }): MediaKind | null {
  if (f.type.startsWith("video/") || VIDEO_EXT.test(f.name)) return "video";
  if (f.type.startsWith("audio/") || AUDIO_EXT.test(f.name)) return "audio";
  if (f.type.startsWith("image/") || IMAGE_EXT.test(f.name)) return "image";
  return null;
}

// ---------- IndexedDB ----------
const DB = "estudio-media", STORE = "blobs";
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function persist(id: string, blob: Blob) {
  try {
    const db = await openDb();
    await new Promise<void>((res, rej) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(blob, id); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
    db.close();
  } catch { /* sin espacio: el medio sigue disponible en esta sesión */ }
}
export async function readPersisted(id: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    const b = await new Promise<Blob | null>((res, rej) => { const r = db.transaction(STORE).objectStore(STORE).get(id); r.onsuccess = () => res((r.result as Blob) ?? null); r.onerror = () => rej(r.error); });
    db.close(); return b;
  } catch { return null; }
}

function register(id: string, blob: Blob) {
  const old = entries.get(id); if (old) URL.revokeObjectURL(old.url);
  entries.set(id, { blob, url: URL.createObjectURL(blob) });
  images.delete(id); gifs.delete(id); notify();
  void loadGif(id);
}

/** Recupera de IndexedDB los medios que aún no están en memoria. Devuelve los que faltan. */
export async function hydrateMedia(media: Record<string, MediaItem>): Promise<string[]> {
  const missing: string[] = [];
  for (const id of Object.keys(media)) {
    if (entries.has(id)) continue;
    const b = await readPersisted(id);
    if (b) { register(id, b); void ensurePeaks(media[id]); } else missing.push(id);
  }
  return missing;
}

/** Sustituye el archivo de un medio (p. ej. proyecto abierto en otro equipo). */
export async function relinkMedia(item: MediaItem, file: File) {
  register(item.id, file); await persist(item.id, file); void ensurePeaks(item, true);
}

/** Reconexión en lote: empareja los medios faltantes con los archivos elegidos (varios o una carpeta). */
export async function relinkMany(items: MediaItem[], files: File[]): Promise<{ linked: number; unmatched: MediaItem[] }> {
  const { matched, unmatched } = matchMediaFiles(items, files);
  for (const [id, file] of matched) await relinkMedia(items.find((i) => i.id === id)!, file);
  return { linked: matched.size, unmatched: items.filter((i) => unmatched.includes(i.id)) };
}

/** Registra los medios que vinieron dentro de un paquete `.estudio`. */
export async function adoptPackageMedia(media: Record<string, MediaItem>, files: { id: string; mime: string; bytes: Uint8Array }[]) {
  for (const f of files) {
    const item = media[f.id]; if (!item) continue;
    await relinkMedia(item, new File([f.bytes as BlobPart], item.name, { type: f.mime }));
  }
}

/** Los GIF animados se descomponen en cuadros: un `<img>` dibujado en canvas no avanza. */
async function loadGif(id: string) {
  if (gifs.has(id)) return;
  const blob = mediaBlob(id);
  if (!blob || !/gif/i.test(blob.type || (blob as File).name || "")) return;
  gifs.set(id, null);
  gifs.set(id, await decodeGif(await blob.arrayBuffer()).catch(() => null));
  notify();
}

export function imageFor(id: string, t = 0): HTMLImageElement | HTMLCanvasElement | null {
  const gif = gifs.get(id);
  if (gif) return gifFrameAt(gif, t);
  let img = images.get(id);
  if (img) return img.complete && img.naturalWidth ? img : null;
  const url = mediaUrl(id); if (!url) return null;
  img = new Image(); img.onload = notify; img.src = url; images.set(id, img);
  return null;
}

/** Como `imageFor`, pero espera a que cargue (para exportar). */
export async function loadImageFor(id: string): Promise<HTMLImageElement | null> {
  if (gifs.get(id) === null) gifs.delete(id);
  await loadGif(id);
  const url = mediaUrl(id); if (!url) return null;
  let img = images.get(id);
  if (!img) { img = new Image(); img.src = url; images.set(id, img); }
  try { await img.decode(); } catch { return null; }
  return img;
}

// ---------- Importar ----------
const wait = (el: HTMLMediaElement, ev: string, ms = 8000) => new Promise<void>((res, rej) => {
  const t = setTimeout(() => rej(new Error("tiempo agotado")), ms);
  el.addEventListener(ev, () => { clearTimeout(t); res(); }, { once: true });
  el.addEventListener("error", () => { clearTimeout(t); rej(new Error("no se pudo leer el medio")); }, { once: true });
});

function thumbFrom(src: CanvasImageSource, w: number, h: number): string {
  const tw = 192, th = Math.max(1, Math.round((tw * h) / Math.max(1, w)));
  const c = document.createElement("canvas"); c.width = tw; c.height = th;
  c.getContext("2d")!.drawImage(src, 0, 0, tw, th);
  return c.toDataURL("image/jpeg", 0.72);
}

async function probeVideo(url: string) {
  const v = document.createElement("video"); v.preload = "auto"; v.muted = true; v.playsInline = true; v.src = url;
  await wait(v, "loadedmetadata");
  const duration = isFinite(v.duration) ? v.duration : 0;
  const w = v.videoWidth, h = v.videoHeight;
  let thumb: string | undefined;
  try { v.currentTime = Math.min(duration * 0.1, 1); await wait(v, "seeked"); thumb = thumbFrom(v, w, h); } catch { /* sin miniatura */ }
  v.removeAttribute("src"); v.load();
  return { duration, w, h, thumb };
}

async function probeAudio(url: string) {
  const a = new Audio(); a.preload = "metadata"; a.src = url;
  await wait(a, "loadedmetadata");
  const d = isFinite(a.duration) ? a.duration : 0; a.removeAttribute("src"); a.load(); return d;
}

async function probeImage(url: string) {
  const img = new Image(); img.src = url; await img.decode();
  return { w: img.naturalWidth, h: img.naturalHeight, thumb: thumbFrom(img, img.naturalWidth, img.naturalHeight) };
}

const MAX_DECODE = 400 * 1024 * 1024;

/** Lee un archivo, guarda su blob y devuelve el medio listo para añadir al proyecto. */
export async function importMediaFile(file: File): Promise<MediaItem | null> {
  const kind = kindOfFile(file); if (!kind) return null;
  const id = uid("media"); register(id, file); void persist(id, file);
  const url = mediaUrl(id)!;
  try {
    let item: MediaItem;
    if (kind === "video") {
      const p = await probeVideo(url);
      item = { id, kind, name: file.name, mime: file.type || "video/mp4", duration: p.duration, width: p.w, height: p.h, hasAudio: true, size: file.size, thumb: p.thumb };
    } else if (kind === "audio") {
      const d = await probeAudio(url);
      item = { id, kind, name: file.name, mime: file.type || "audio/mpeg", duration: d, width: 0, height: 0, hasAudio: true, size: file.size };
    } else {
      const p = await probeImage(url);
      item = { id, kind, name: file.name, mime: file.type || "image/png", duration: STILL_DURATION, width: p.w, height: p.h, hasAudio: false, size: file.size, thumb: p.thumb };
    }
    if (kind !== "image") {
      const r = await ensurePeaks(item);
      if (r === "none") item = { ...item, hasAudio: false };
    }
    return item;
  } catch {
    entries.delete(id); URL.revokeObjectURL(url); return null;
  }
}

// ---------- Ondas de audio ----------
export const PEAKS_PER_SEC = 50;
const peaks = new Map<string, Float32Array>();
const peaking = new Map<string, Promise<"ok" | "none" | "skip">>();
export const peaksFor = (id: string) => peaks.get(id) ?? null;

/** Decodifica el audio y calcula la forma de onda. "none" = el archivo no tiene pista de audio. */
export function ensurePeaks(item: MediaItem, force = false): Promise<"ok" | "none" | "skip"> {
  if (!force && peaks.has(item.id)) return Promise.resolve("ok");
  let p = peaking.get(item.id); if (p && !force) return p;
  p = (async () => {
    const blob = mediaBlob(item.id);
    if (!blob || item.kind === "image") return "skip" as const;
    if (blob.size > MAX_DECODE) return "skip" as const;
    try {
      const buf = await decodeBlob(blob);
      const ch = buf.getChannelData(0); const per = Math.max(1, Math.floor(buf.sampleRate / PEAKS_PER_SEC));
      const n = Math.ceil(ch.length / per); const out = new Float32Array(n);
      for (let i = 0; i < n; i++) { let m = 0; const e = Math.min(ch.length, (i + 1) * per); for (let j = i * per; j < e; j += 4) { const a = Math.abs(ch[j]); if (a > m) m = a; } out[i] = m; }
      peaks.set(item.id, out); notify(); return "ok" as const;
    } catch { return item.kind === "video" ? ("none" as const) : ("skip" as const); }
  })();
  peaking.set(item.id, p); return p;
}

let decodeCtx: AudioContext | OfflineAudioContext | null = null;
export async function decodeBlob(blob: Blob): Promise<AudioBuffer> {
  decodeCtx ??= new OfflineAudioContext(1, 1, 44100);
  return decodeCtx.decodeAudioData(await blob.arrayBuffer());
}
