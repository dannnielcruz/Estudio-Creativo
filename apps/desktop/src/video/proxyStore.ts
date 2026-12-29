import { create } from "zustand";
import type { MediaItem } from "@estudio/document";
import { mediaBlob, mediaUrl, readPersisted, persist } from "./mediaStore";

/**
 * Proxies: copias pequeñas de los videos solo para la vista previa. Son caché de este equipo (no van en el
 * .estudio) y la exportación usa siempre los originales.
 */
const PREF = "estudio.proxies.v1";
const MAX_WIDTH = 640;
const key = (id: string) => "proxy:" + id;

const urls = new Map<string, string>();
const load = () => { try { return localStorage.getItem(PREF) === "1"; } catch { return false; } };

export const useProxies = create<{ on: boolean; ready: Record<string, boolean>; working: Record<string, number> }>(() => ({ on: load(), ready: {}, working: {} }));

/** Dirección que usa la vista previa: el proxy si están activados y ya existe. */
export const previewUrl = (id: string): string | null => (useProxies.getState().on ? urls.get(id) : undefined) ?? mediaUrl(id);

function register(id: string, blob: Blob) {
  const old = urls.get(id); if (old) URL.revokeObjectURL(old);
  urls.set(id, URL.createObjectURL(blob));
  useProxies.setState((s) => ({ ready: { ...s.ready, [id]: true } }));
}

/** Vale la pena para videos anchos que están disponibles. */
export const wantsProxy = (m: MediaItem) => m.kind === "video" && m.width > MAX_WIDTH && !!mediaBlob(m.id);

async function transcode(blob: Blob, onProgress: (v: number) => void): Promise<Blob> {
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, WebMOutputFormat, getFirstEncodableVideoCodec, QUALITY_LOW } = await import("mediabunny");
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const avc = await getFirstEncodableVideoCodec(["avc"], { width: MAX_WIDTH, height: 360 }).catch(() => null);
  const codec = avc ?? (await getFirstEncodableVideoCodec(["vp8", "vp9"], { width: MAX_WIDTH, height: 360 }));
  if (!codec) throw new Error("Este equipo no puede codificar video.");
  const target = new BufferTarget();
  const output = new Output({ format: avc ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
  // Fotogramas clave seguidos: la vista previa salta más rápido.
  const conversion = await Conversion.init({ input, output, video: { width: MAX_WIDTH, codec, bitrate: QUALITY_LOW, keyFrameInterval: 0.5 } });
  if (!conversion.isValid || conversion.discardedTracks.length) throw new Error("Este video no se puede convertir completo: se usa el original.");
  conversion.onProgress = onProgress;
  await conversion.execute();
  return new Blob([target.buffer!], { type: avc ? "video/mp4" : "video/webm" });
}

const queue: MediaItem[] = [];
let running = false;

async function drain() {
  if (running) return;
  running = true;
  while (queue.length && useProxies.getState().on) {
    const item = queue.shift()!;
    try {
      const saved = await readPersisted(key(item.id));
      if (saved) register(item.id, saved);
      else {
        const source = mediaBlob(item.id);
        if (source) {
          const proxy = await transcode(source, (v) => useProxies.setState((s) => ({ working: { ...s.working, [item.id]: v } })));
          await persist(key(item.id), proxy);
          register(item.id, proxy);
        }
      }
    } catch (e) {
      console.warn("proxy", item.name, (e as Error).message);
    }
    useProxies.setState((s) => { const { [item.id]: _done, ...working } = s.working; return { working }; });
  }
  running = false;
}

/** Pide los proxies que falten (uno a la vez, para no ahogar el equipo). */
export function ensureProxies(media: MediaItem[]) {
  if (!useProxies.getState().on) return;
  for (const m of media) {
    if (!wantsProxy(m) || urls.has(m.id) || queue.some((q) => q.id === m.id) || useProxies.getState().working[m.id] !== undefined) continue;
    queue.push(m);
    useProxies.setState((s) => ({ working: { ...s.working, [m.id]: 0 } }));
  }
  void drain();
}

export function setProxies(on: boolean) {
  try { localStorage.setItem(PREF, on ? "1" : "0"); } catch { /* sin almacenamiento */ }
  if (!on) { queue.length = 0; useProxies.setState({ working: {} }); }
  useProxies.setState({ on });
}
