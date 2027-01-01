/**
 * Las fotos de 16 bits en memoria. El proyecto guarda el PNG de 16 bits como cualquier imagen; aquí se
 * reconoce, se lee (en un proceso aparte) y se conserva solo lo último usado, que pesa 6 bytes por píxel.
 */
import type { Deep, Asset } from "@estudio/document";
import type { DeepJobs, DeepOp, DeepReply } from "./deep.worker";

let worker: Worker | null = null, seq = 0;
const waiting = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void; progress?: (f: number) => void }>();

export function deepJob<T>(op: DeepOp, job: DeepJobs[DeepOp], transfer: Transferable[] = [], progress?: (f: number) => void): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL("./deep.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<DeepReply>) => {
      const w = waiting.get(data.id);
      if (!w) return;
      if ("progress" in data) return w.progress?.(data.progress);
      waiting.delete(data.id);
      // Sin nada pendiente se cierra: así su memoria se devuelve ya, no cuando el navegador quiera.
      if (!waiting.size) { worker?.terminate(); worker = null; }
      if ("error" in data) w.fail(new Error(data.error)); else w.ok(data.done);
    };
    worker.onerror = () => {
      for (const w of waiting.values()) w.fail(new Error("El proceso de imagen se detuvo, probablemente por falta de memoria."));
      waiting.clear(); worker?.terminate(); worker = null;
    };
  }
  const id = ++seq;
  return new Promise<T>((ok, fail) => {
    waiting.set(id, { ok: ok as (v: unknown) => void, fail, progress });
    worker!.postMessage({ id, op, job }, transfer);
  });
}

/** Detiene lo que esté calculando (libera su memoria al momento). */
export function cancelDeepJobs() {
  worker?.terminate(); worker = null;
  for (const w of waiting.values()) w.fail(new DOMException("Cancelado", "AbortError"));
  waiting.clear();
}

/** Bytes del PNG de un `data:` URL, solo si es de 16 bits (se mira la cabecera, sin leerlo entero). */
const PREFIX = "data:image/png;base64,";
export function isDeepSource(src: string): boolean {
  if (!src.startsWith(PREFIX)) return false;
  const head = atob(src.slice(PREFIX.length, PREFIX.length + 36));
  return head.charCodeAt(24) === 16 && head.charCodeAt(25) === 2;
}
export const pngBytes = async (src: string) => new Uint8Array(await (await fetch(src)).arrayBuffer());

const sources = new Map<string, string>();
const cache = new Map<string, Deep>();
const loading = new Map<string, Promise<Deep | undefined>>();
const failed = new Set<string>();
const listeners = new Set<() => void>();
export const onDeepLoaded = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export function registerDeep(asset: Asset) { if (isDeepSource(asset.src)) sources.set(asset.id, asset.src); }
export const hasDeep = (assetId: string | null) => !!assetId && sources.has(assetId);

export function putDeep(assetId: string, deep: Deep) {
  lent.delete(assetId);
  cache.delete(assetId); cache.set(assetId, deep);
  // Dos fotos como mucho, y una sola si son grandes.
  while (cache.size > 2 || (cache.size > 1 && [...cache.values()].reduce((s, d) => s + d.width * d.height, 0) > 30e6)) cache.delete(cache.keys().next().value!);
}

const lent = new Set<string>();
/**
 * Saca la foto de la memoria para dársela al proceso aparte sin copiarla. Mientras tanto no se vuelve a leer;
 * al terminar hay que devolverla con `returnDeep`.
 */
export function lendDeep(assetId: string): Deep | undefined {
  const d = cache.get(assetId);
  if (d) { cache.delete(assetId); lent.add(assetId); }
  return d;
}
export function returnDeep(assetId: string, deep?: Deep) {
  if (deep) putDeep(assetId, deep); else lent.delete(assetId);
}

function load(assetId: string): Promise<Deep | undefined> {
  let p = loading.get(assetId);
  if (!p) {
    const src = sources.get(assetId)!;
    p = pngBytes(src).then((png) => deepJob<Deep>("decode", { png }, [png.buffer]))
      .then((deep) => { putDeep(assetId, deep); listeners.forEach((f) => f()); return deep; })
      // Sin memoria para los 16 bits, la foto se sigue viendo y editando a 8.
      .catch((e) => { console.warn("No se pudo leer la foto de 16 bits", e); failed.add(assetId); return undefined; })
      .finally(() => loading.delete(assetId));
    loading.set(assetId, p);
  }
  return p;
}

/** La foto de 16 bits si ya está lista; si no, empieza a leerla y avisa con `onDeepLoaded`. */
export function deepFor(assetId: string | null): Deep | undefined {
  if (!assetId || !sources.has(assetId)) return undefined;
  const hit = cache.get(assetId);
  if (hit) { putDeep(assetId, hit); return hit; }
  if (!failed.has(assetId) && !lent.has(assetId)) void load(assetId);
  return undefined;
}
