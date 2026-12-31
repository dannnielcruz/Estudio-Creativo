/** Exportar varias fotos a la vez: tamaño, formato, nombre, marca de agua y datos de cámara. */
import { buildExif, embedExif, exifDate, exifFromShot, outputName, placeWatermark, readExif, uniqueName, type ExifData, type WatermarkPosition } from "@estudio/document";
import { isRawFile } from "./rawExt";
import { createCanvas, loadImage } from "./render";

export const BATCH_FORMATS = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;
export type BatchExt = keyof typeof BATCH_FORMATS;

export interface Watermark {
  kind: "none" | "text" | "image";
  text: string;
  color: string;
  /** imagen de la marca (data URL) */
  image: string;
  /** 0..100 */
  opacity: number;
  /** ancho en % del ancho de la foto */
  size: number;
  /** separación del borde en % del lado menor */
  margin: number;
  position: WatermarkPosition;
}
export interface BatchSettings {
  max: number; ext: BatchExt; quality: number; template: string; mark: Watermark;
  camera: boolean; noLocation: boolean;
}
export const DEFAULT_BATCH: BatchSettings = {
  max: 2048, ext: "jpg", quality: 85, template: "{nombre}", camera: true, noLocation: true,
  mark: { kind: "none", text: "", color: "#ffffff", image: "", opacity: 70, size: 25, margin: 4, position: "se" },
};

const STORE = "estudio.lote.v1";
export function loadBatchSettings(): BatchSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? "null") as Partial<BatchSettings> | null;
    // La ubicación vuelve a quitarse por defecto cada vez: dejarla pasar es una decisión de ese lote.
    return raw ? { ...DEFAULT_BATCH, ...raw, noLocation: true, mark: { ...DEFAULT_BATCH.mark, ...raw.mark } } : DEFAULT_BATCH;
  } catch { return DEFAULT_BATCH; }
}
export function saveBatchSettings(s: BatchSettings) {
  try { localStorage.setItem(STORE, JSON.stringify(s)); }
  catch { try { localStorage.setItem(STORE, JSON.stringify({ ...s, mark: { ...s.mark, image: "" } })); } catch { /* sin almacenamiento */ } }
}

/** La marca lista para dibujar, a un tamaño de sobra para cualquier foto. */
export async function markBitmap(m: Watermark): Promise<CanvasImageSource & { width: number; height: number } | null> {
  if (m.kind === "image") return m.image ? loadImage(m.image).catch(() => null) : null;
  if (m.kind !== "text" || !m.text.trim()) return null;
  const font = '600 200px "Inter", "Inter Variable", system-ui, sans-serif';
  await document.fonts.load(font).catch(() => undefined);
  const probe = createCanvas(1, 1).getContext("2d")!;
  probe.font = font;
  const c = createCanvas(Math.min(8000, Math.ceil(probe.measureText(m.text).width) + 40), 280);
  const x = c.getContext("2d")!;
  x.font = font; x.textBaseline = "middle"; x.textAlign = "center";
  // una sombra suave para que se lea sobre zonas claras y oscuras
  x.shadowColor = "rgba(0,0,0,.45)"; x.shadowBlur = 12; x.shadowOffsetY = 4;
  x.fillStyle = m.color;
  x.fillText(m.text, c.width / 2, c.height / 2, c.width - 40);
  return c;
}

/** Dibuja `src` reducida a `max` px de lado mayor (0 = sin cambiar), con la marca encima. */
export function composeOutput(src: CanvasImageSource, w: number, h: number, max: number, ext: BatchExt, mark: Watermark, stamp: (CanvasImageSource & { width: number; height: number }) | null): HTMLCanvasElement {
  const k = max > 0 ? Math.min(1, max / Math.max(w, h)) : 1;
  const c = createCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
  const ctx = c.getContext("2d")!;
  if (ext === "jpg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  if (stamp) {
    ctx.globalAlpha = mark.opacity / 100;
    for (const p of placeWatermark(c.width, c.height, stamp.width, stamp.height, mark.size, mark.margin, mark.position)) ctx.drawImage(stamp, p.x, p.y, p.width, p.height);
    ctx.globalAlpha = 1;
  }
  return c;
}

export interface Source {
  /** La foto ya girada como se ve, lista para dibujar. */
  image: CanvasImageSource & { width: number; height: number };
  exif: ExifData | null;
  close(): void;
}

/** Abre una foto del lote (también RAW) con sus datos de cámara. */
export async function openSource(file: File, wantExif: boolean): Promise<Source | null> {
  const exif = wantExif ? readExif(new Uint8Array(await file.arrayBuffer())) : null;
  if (isRawFile(file)) {
    const { decodeRaw, DEFAULT_RAW } = await import("./rawImport");
    const r = await decodeRaw(file, { ...DEFAULT_RAW, deep: false }).catch(() => null);
    return r && { image: r.canvas!, exif: exif ?? (wantExif ? exifFromShot(r.info) : null), close: () => { r.canvas!.width = 0; } };
  }
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  return bmp && { image: bmp, exif, close: () => bmp.close() };
}

export interface BatchOutput { name: string; blob: Blob }
/** Codifica el lienzo y le pone los datos de cámara. La extensión sigue a lo que de verdad se escribió. */
export async function encodeOutput(c: HTMLCanvasElement, s: BatchSettings, exif: ExifData | null): Promise<{ blob: Blob; ext: BatchExt; metaLost: boolean } | null> {
  const blob = await new Promise<Blob | null>((done) => c.toBlob(done, BATCH_FORMATS[s.ext], s.quality / 100));
  if (!blob) return null;
  // Si el equipo no sabe escribir ese formato, el navegador entrega PNG.
  const ext: BatchExt = blob.type === "image/png" ? "png" : s.ext;
  if (!s.camera || !exif) return { blob, ext, metaLost: false };
  const tiff = buildExif(exif, { location: !s.noLocation, width: c.width, height: c.height });
  const out = embedExif(new Uint8Array(await blob.arrayBuffer()), tiff, c.width, c.height);
  return { blob: out ? new Blob([out as BlobPart], { type: blob.type }) : blob, ext, metaLost: !out };
}

/** Nombre de salida según la plantilla, sin repetir dentro del lote. */
export function batchName(taken: Set<string>, s: BatchSettings, file: File, index: number, total: number, exif: ExifData | null, ext: string): string {
  const d = new Date(file.lastModified);
  const date = exifDate(exif) ?? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return uniqueName(taken, outputName(s.template, { name: file.name.replace(/\.[^.]+$/, ""), index, total, date }), ext);
}

const EXISTS = /os error (17|80|183)\b|already exists|file exists/i;
/**
 * Escribe en la carpeta sin pisar nada: `write` debe fallar si el archivo ya existe, y entonces se prueba con
 * `-2`, `-3`… Devuelve el nombre con el que quedó.
 */
export async function writeWithoutOverwrite(name: string, bytes: Uint8Array, write: (name: string, bytes: Uint8Array) => Promise<void>): Promise<string> {
  const dot = name.lastIndexOf("."), base = name.slice(0, dot), ext = name.slice(dot);
  for (let i = 1; i < 1000; i++) {
    const candidate = i === 1 ? name : `${base}-${i}${ext}`;
    try { await write(candidate, bytes); return candidate; }
    catch (e) { if (!EXISTS.test(String((e as Error)?.message ?? e))) throw e; }
  }
  throw new Error(`Ya hay demasiados archivos llamados «${base}» en esa carpeta.`);
}
