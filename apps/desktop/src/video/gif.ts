import { decompressFrames, parseGIF } from "gifuct-js";

export interface Gif { frames: HTMLCanvasElement[]; /** fin de cada cuadro, en segundos */ ends: number[] }

const MAX_FRAMES = 300, MAX_SIDE = 720;

/** Cuadros completos de un GIF (aplica el método de descarte de cada uno). */
export async function decodeGif(buffer: ArrayBuffer): Promise<Gif | null> {
  const parsed = parseGIF(buffer);
  const raw = decompressFrames(parsed, true).slice(0, MAX_FRAMES);
  if (raw.length < 2) return null;
  const { width, height } = parsed.lsd;
  const k = Math.min(1, MAX_SIDE / Math.max(width, height));
  const full = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = full.getContext("2d", { willReadFrequently: true })!;
  const patch = document.createElement("canvas");
  const frames: HTMLCanvasElement[] = []; const ends: number[] = [];
  let at = 0;
  for (const f of raw) {
    const d = f.dims;
    const before = f.disposalType === 3 ? ctx.getImageData(0, 0, width, height) : null;
    patch.width = d.width; patch.height = d.height;
    patch.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(f.patch), d.width, d.height), 0, 0);
    ctx.drawImage(patch, d.left, d.top);
    const out = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) });
    out.getContext("2d")!.drawImage(full, 0, 0, out.width, out.height);
    frames.push(out);
    at += Math.max(0.02, (f.delay || 100) / 1000); ends.push(at);
    if (f.disposalType === 2) ctx.clearRect(d.left, d.top, d.width, d.height);
    else if (before) ctx.putImageData(before, 0, 0);
  }
  return { frames, ends };
}

/** Cuadro que toca en el segundo `t` (en bucle). */
export function gifFrameAt(gif: Gif, t: number): HTMLCanvasElement {
  const total = gif.ends[gif.ends.length - 1];
  const x = ((t % total) + total) % total;
  return gif.frames[gif.ends.findIndex((e) => x < e)] ?? gif.frames[0];
}
