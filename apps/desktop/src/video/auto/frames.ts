import { type MediaItem } from "@estudio/document";
import { seekElement } from "../engine";
import { loadImageFor, mediaUrl } from "../mediaStore";

export interface Frames {
  width: number; height: number;
  /** El fotograma del medio en `t` segundos, listo para analizar. */
  grab(t: number): Promise<CanvasImageSource>;
  close(): void;
}

/** Lee fotogramas sueltos de un video (con un <video> oculto) o de una imagen. */
export async function openFrames(media: MediaItem): Promise<Frames> {
  if (media.kind === "image") {
    const img = await loadImageFor(media.id); if (!img) throw new Error("El medio no está disponible: vuelve a vincularlo.");
    return { width: img.naturalWidth, height: img.naturalHeight, grab: async () => img, close: () => undefined };
  }
  const url = mediaUrl(media.id); if (!url) throw new Error("El medio no está disponible: vuelve a vincularlo.");
  const el = document.createElement("video"); el.muted = true; el.preload = "auto"; el.playsInline = true; el.src = url;
  await new Promise<void>((res, rej) => { el.onloadedmetadata = () => res(); el.onerror = () => rej(new Error("No se pudo leer el video.")); });
  const width = el.videoWidth || 16, height = el.videoHeight || 9;
  const k = Math.min(1, 1280 / Math.max(width, height));
  const cv = document.createElement("canvas"); cv.width = Math.round(width * k); cv.height = Math.round(height * k);
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  return {
    width: cv.width, height: cv.height,
    async grab(t) {
      await seekElement(el, Math.min(Math.max(0, t), Math.max(0, (el.duration || t) - 0.001)), 4000);
      ctx.drawImage(el, 0, 0, cv.width, cv.height); return cv;
    },
    close: () => { el.removeAttribute("src"); el.load(); },
  };
}
