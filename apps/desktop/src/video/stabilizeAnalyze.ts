import { buildTrack, clipSpeed, estimateShift, toGray, type StabTrack, type VClip, type MediaItem } from "@estudio/document";
import { seekElement } from "./engine";
import { mediaUrl } from "./mediaStore";

export const ANALYSIS_W = 96;
export class AnalysisCancelled extends Error { constructor() { super("Análisis cancelado"); } }

/**
 * Mide cómo se mueve la cámara en el tramo del medio que usa el clip: lee fotogramas reducidos con un <video>
 * oculto y calcula el desplazamiento entre cada par. Devuelve el recorrido acumulado (ver `buildTrack`).
 */
export async function analyzeClip(clip: VClip, media: MediaItem, onProgress: (v: number) => void, signal?: AbortSignal): Promise<StabTrack> {
  const url = mediaUrl(media.id); if (!url) throw new Error("El medio no está disponible: vuelve a vincularlo.");
  const el = document.createElement("video"); el.muted = true; el.preload = "auto"; el.playsInline = true; el.src = url;
  try {
    await new Promise<void>((res, rej) => { el.onloadedmetadata = () => res(); el.onerror = () => rej(new Error("No se pudo leer el video.")); });
    const span = Math.max(0.1, clip.duration * clipSpeed(clip)), t0 = Math.max(0, clip.in);
    const step = Math.max(1 / 15, span / 6000);
    const n = Math.max(2, Math.floor(span / step) + 1);
    const vw = el.videoWidth || 16, vh = el.videoHeight || 9;
    const w = ANALYSIS_W, h = Math.max(24, Math.round((w * vh) / vw));
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d", { willReadFrequently: true })!;
    const grab = async (t: number) => { await seekElement(el, Math.min(t, Math.max(0, (el.duration || t) - 0.001)), 4000); ctx.drawImage(el, 0, 0, w, h); return toGray(ctx.getImageData(0, 0, w, h).data, w, h); };
    const motions: { dx: number; dy: number }[] = [];
    // se lee a mitad de cada fotograma: pedir justo su marca de tiempo puede caer en el anterior (los .webm guardan milisegundos enteros)
    const mid = step / 2;
    let prev = await grab(t0 + mid);
    for (let i = 1; i < n; i++) {
      if (signal?.aborted) throw new AnalysisCancelled();
      const cur = await grab(t0 + i * step + mid);
      const r = estimateShift(prev, cur, w, h, 6);
      motions.push({ dx: r.dx / w, dy: r.dy / h });
      prev = cur;
      if (i % 4 === 0) onProgress(i / (n - 1));
    }
    onProgress(1);
    return buildTrack(motions, t0, step);
  } finally { el.removeAttribute("src"); el.load(); }
}
