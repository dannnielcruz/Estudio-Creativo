import type { Asset, Layer, ShapeLayer, StudioDocument, TextLayer } from "@estudio/document";

/** Mapa assetId -> bitmap listo para dibujar. Los bitmaps de capas pintadas viven aquí. */
const bitmaps = new Map<string, HTMLCanvasElement>();
const loading = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

export const onBitmapLoaded = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export function setBitmap(assetId: string, canvas: HTMLCanvasElement) { bitmaps.set(assetId, canvas); }
export function getBitmap(assetId: string | null): HTMLCanvasElement | undefined {
  return assetId ? bitmaps.get(assetId) : undefined;
}

export function createCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo leer la imagen"));
    img.src = src;
  });
}

/** Asegura que los assets del documento estén decodificados; devuelve promesa de completitud. */
export function ensureAssets(doc: StudioDocument): Promise<void> {
  const jobs: Promise<void>[] = [];
  for (const a of Object.values(doc.assets)) {
    if (bitmaps.has(a.id)) continue;
    let p = loading.get(a.id);
    if (!p) {
      p = decodeAsset(a).then(() => { loading.delete(a.id); listeners.forEach((f) => f()); });
      loading.set(a.id, p);
    }
    jobs.push(p);
  }
  return Promise.all(jobs).then(() => undefined);
}

async function decodeAsset(a: Asset) {
  const img = await loadImage(a.src);
  const c = createCanvas(img.naturalWidth || a.width, img.naturalHeight || a.height);
  c.getContext("2d")!.drawImage(img, 0, 0);
  bitmaps.set(a.id, c);
}

const measureCtx = createCanvas(1, 1).getContext("2d")!;

export function fontString(l: TextLayer): string {
  return `${l.italic ? "italic " : ""}${l.bold ? "bold " : ""}${l.fontSize}px ${l.fontFamily}`;
}

export function textMetrics(l: TextLayer) {
  measureCtx.font = fontString(l);
  const lines = l.text.split("\n");
  const lh = l.fontSize * 1.2;
  const widths = lines.map((t) => measureCtx.measureText(t).width);
  return { lines, lh, widths, width: Math.max(1, ...widths), height: Math.max(lh, lines.length * lh) };
}

export interface Rect { x: number; y: number; width: number; height: number }

export function layerBounds(l: Layer): Rect {
  if (l.kind === "text") { const m = textMetrics(l); return { x: l.x, y: l.y, width: m.width, height: m.height }; }
  if (l.kind === "shape") {
    const w = l.width, h = l.height;
    return { x: l.x + Math.min(0, w), y: l.y + Math.min(0, h), width: Math.abs(w), height: Math.abs(h) };
  }
  return { x: l.x, y: l.y, width: l.width, height: l.height };
}

function drawText(ctx: CanvasRenderingContext2D, l: TextLayer) {
  const m = textMetrics(l);
  ctx.font = fontString(l); ctx.fillStyle = l.color; ctx.textBaseline = "top";
  ctx.textAlign = "left";
  m.lines.forEach((t, i) => {
    const off = l.align === "center" ? (m.width - m.widths[i]) / 2 : l.align === "right" ? m.width - m.widths[i] : 0;
    ctx.fillText(t, l.x + off, l.y + i * m.lh);
  });
}

function drawShape(ctx: CanvasRenderingContext2D, l: ShapeLayer) {
  ctx.beginPath();
  if (l.shape === "line") { ctx.moveTo(l.x, l.y); ctx.lineTo(l.x + l.width, l.y + l.height); }
  else {
    const b = layerBounds(l);
    if (l.shape === "ellipse") ctx.ellipse(b.x + b.width / 2, b.y + b.height / 2, b.width / 2, b.height / 2, 0, 0, Math.PI * 2);
    else if (l.radius > 0) ctx.roundRect(b.x, b.y, b.width, b.height, Math.min(l.radius, b.width / 2, b.height / 2));
    else ctx.rect(b.x, b.y, b.width, b.height);
  }
  if (l.fill && l.shape !== "line") { ctx.fillStyle = l.fill; ctx.fill(); }
  if (l.stroke && l.strokeWidth > 0) {
    ctx.strokeStyle = l.stroke; ctx.lineWidth = l.strokeWidth; ctx.lineCap = "round"; ctx.stroke();
  }
}

export interface RenderOptions {
  /** bitmaps temporales por id de capa (pintura en curso) */
  live?: Map<string, HTMLCanvasElement>;
  /** no pintar el fondo (para vistas con tablero) */
  transparent?: boolean;
}

export function renderDocument(ctx: CanvasRenderingContext2D, doc: StudioDocument, opts: RenderOptions = {}) {
  ctx.save();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, doc.width, doc.height);
  if (doc.background && !opts.transparent) { ctx.fillStyle = doc.background; ctx.fillRect(0, 0, doc.width, doc.height); }
  ctx.beginPath(); ctx.rect(0, 0, doc.width, doc.height); ctx.clip();
  for (const l of doc.layers) {
    if (!l.visible || l.opacity <= 0) continue;
    ctx.save();
    ctx.globalAlpha = l.opacity;
    ctx.globalCompositeOperation = l.blendMode === "normal" ? "source-over" : (l.blendMode as GlobalCompositeOperation);
    if (l.kind === "raster") {
      const bmp = opts.live?.get(l.id) ?? getBitmap(l.assetId);
      if (bmp) ctx.drawImage(bmp, l.x, l.y, l.width, l.height);
    } else if (l.kind === "text") drawText(ctx, l);
    else drawShape(ctx, l);
    ctx.restore();
  }
  ctx.restore();
}

/** Devuelve el id de la capa visible más alta bajo el punto (coordenadas de documento). */
export function pickLayer(doc: StudioDocument, px: number, py: number): string | null {
  for (let i = doc.layers.length - 1; i >= 0; i--) {
    const l = doc.layers[i];
    if (!l.visible || l.locked) continue;
    if (l.kind === "raster") {
      const bmp = getBitmap(l.assetId);
      if (!bmp) continue;
      const lx = Math.floor((px - l.x) * (bmp.width / l.width)), ly = Math.floor((py - l.y) * (bmp.height / l.height));
      if (lx < 0 || ly < 0 || lx >= bmp.width || ly >= bmp.height) continue;
      if (bmp.getContext("2d")!.getImageData(lx, ly, 1, 1).data[3] > 12) return l.id;
    } else {
      const b = layerBounds(l); const pad = l.kind === "shape" && l.shape === "line" ? Math.max(6, l.strokeWidth) : 0;
      if (px >= b.x - pad && px <= b.x + b.width + pad && py >= b.y - pad && py <= b.y + b.height + pad) return l.id;
    }
  }
  return null;
}

export async function exportBlob(doc: StudioDocument, type: "image/png" | "image/jpeg", quality = 0.92): Promise<Blob> {
  await ensureAssets(doc);
  const c = createCanvas(doc.width, doc.height);
  renderDocument(c.getContext("2d")!, doc);
  if (type === "image/jpeg") {
    const flat = createCanvas(doc.width, doc.height); const fx = flat.getContext("2d")!;
    fx.fillStyle = "#ffffff"; fx.fillRect(0, 0, flat.width, flat.height); fx.drawImage(c, 0, 0);
    return toBlob(flat, type, quality);
  }
  return toBlob(c, type, quality);
}

function toBlob(c: HTMLCanvasElement, type: string, q: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("No se pudo exportar"))), type, q));
}

export function makeThumbnail(doc: StudioDocument, max = 240): string {
  const s = Math.min(1, max / Math.max(doc.width, doc.height));
  const w = Math.max(1, Math.round(doc.width * s)), h = Math.max(1, Math.round(doc.height * s));
  const full = createCanvas(doc.width, doc.height);
  renderDocument(full.getContext("2d")!, doc);
  const t = createCanvas(w, h);
  const tc = t.getContext("2d")!;
  tc.fillStyle = "#ffffff"; tc.fillRect(0, 0, w, h);
  tc.drawImage(full, 0, 0, w, h);
  return t.toDataURL("image/jpeg", 0.7);
}
