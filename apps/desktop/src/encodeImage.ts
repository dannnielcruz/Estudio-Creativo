export type WebFormat = "png" | "jpg" | "webp";
export const MIME: Record<WebFormat, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
export const clampQuality = (q: number) => Math.max(1, Math.min(100, Math.round(q) || 80));

/** Codifica un lienzo. WebP: el del navegador si lo sabe codificar (WKWebView/Safari no) y si no, un codificador WebAssembly. */
export async function encodeCanvas(c: HTMLCanvasElement, format: WebFormat, quality: number): Promise<Blob> {
  const q = clampQuality(quality) / 100;
  const type = MIME[format];
  const native = await new Promise<Blob | null>((res) => c.toBlob((b) => res(b), type, q));
  if (native && native.type === type) return native;
  if (format !== "webp") throw new Error("No se pudo exportar");
  const { default: encode } = await import("@jsquash/webp/encode");
  const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
  const buf = await encode(data, { quality: clampQuality(quality) });
  return new Blob([buf], { type });
}

