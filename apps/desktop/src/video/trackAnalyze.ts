import { clipSpeed, createPointTracker, toGray, type MediaItem, type PointTrack, type VClip } from "@estudio/document";
import { seekElement } from "./engine";
import { mediaUrl } from "./mediaStore";
import { AnalysisCancelled } from "./stabilizeAnalyze";

const ANALYSIS_W = 256;

/**
 * Sigue un punto por el tramo del medio que usa el clip, desde el fotograma `at` (tiempo del medio) hacia
 * delante y hacia atrás. `point` va en fracciones del fotograma completo.
 */
export async function analyzePoint(clip: VClip, media: MediaItem, at: number, point: { x: number; y: number }, onProgress: (v: number) => void, signal?: AbortSignal): Promise<PointTrack> {
  const url = mediaUrl(media.id); if (!url) throw new Error("El medio no está disponible: vuelve a vincularlo.");
  const el = document.createElement("video"); el.muted = true; el.preload = "auto"; el.playsInline = true; el.src = url;
  try {
    await new Promise<void>((res, rej) => { el.onloadedmetadata = () => res(); el.onerror = () => rej(new Error("No se pudo leer el video.")); });
    const span = Math.max(0.1, clip.duration * clipSpeed(clip)), t0 = Math.max(0, clip.in);
    const step = Math.max(1 / 30, span / 4000);
    const n = Math.max(2, Math.floor(span / step) + 1);
    const w = ANALYSIS_W, h = Math.max(48, Math.round((w * (el.videoHeight || 9)) / (el.videoWidth || 16)));
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d", { willReadFrequently: true })!;
    // a mitad de cada fotograma, como al estabilizar: pedir la marca exacta puede caer en el anterior
    const grab = async (i: number) => { await seekElement(el, Math.min(t0 + (i + 0.5) * step, Math.max(0, (el.duration || 1e9) - 0.001)), 4000); ctx.drawImage(el, 0, 0, w, h); return toGray(ctx.getImageData(0, 0, w, h).data, w, h); };
    const start = Math.min(n - 1, Math.max(0, Math.round((at - t0) / step - 0.5)));
    const x = new Array<number>(n), y = new Array<number>(n);
    const px = point.x * w - 0.5, py = point.y * h - 0.5;
    const first = await grab(start);
    x[start] = point.x; y[start] = point.y;
    let done = 1, lost = 0;
    for (const dir of [1, -1]) {
      const tracker = createPointTracker(first, w, h, px, py);
      for (let i = start + dir; i >= 0 && i < n; i += dir) {
        if (signal?.aborted) throw new AnalysisCancelled();
        const r = tracker.next(await grab(i));
        x[i] = Math.round(((r.x + 0.5) / w) * 1e5) / 1e5; y[i] = Math.round(((r.y + 0.5) / h) * 1e5) / 1e5;
        if (r.lost) lost++;
        if (++done % 4 === 0) onProgress(done / n);
      }
    }
    onProgress(1);
    return { t0, step, x, y, lost };
  } finally { el.removeAttribute("src"); el.load(); }
}
