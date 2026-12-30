export type WebFormat = "png" | "jpg" | "webp" | "avif";
export const MIME: Record<WebFormat, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", avif: "image/avif" };
export const clampQuality = (q: number) => Math.max(1, Math.min(100, Math.round(q) || 80));

/** Codifica un lienzo. WebP y AVIF: el del navegador si lo sabe codificar (casi ninguno sabe AVIF) y si no, un codificador WebAssembly. */
export async function encodeCanvas(c: HTMLCanvasElement, format: WebFormat, quality: number): Promise<Blob> {
  const q = clampQuality(quality) / 100;
  const type = MIME[format];
  const native = await new Promise<Blob | null>((res) => c.toBlob((b) => res(b), type, q));
  if (native && native.type === type) return native;
  if (format !== "webp" && format !== "avif") throw new Error("No se pudo exportar");
  const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
  // velocidad 8: en AVIF la calidad apenas cambia y tarda varias veces menos
  const buf = format === "avif"
    ? await (await import("@jsquash/avif/encode")).default(data, { quality: clampQuality(quality), speed: 8 })
    : await (await import("@jsquash/webp/encode")).default(data, { quality: clampQuality(quality) });
  return new Blob([buf], { type });
}

