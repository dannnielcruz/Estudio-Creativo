import { setFont } from "./canvasFont";
import { activeWarp, textWarpFunction, warpedBox, warpMesh, brushSubpaths, layerStrokeOutline, repeatCopy, repeatCount,
  adjustmentsKey, defaultAdjustments, groupOf, groupIsPlain, hasLocalEffect, hasFx, boundsOf, layerAssetIds as layerIds, gradientGeometry, isGradient, isMesh, meshQuads, type MeshPaint, isRich, layoutRuns, layoutText, type RunSegment, type TextAntialias, type FullStyle, activeOverlays, overlayBox, patternShapes, paintFallbackColor, isNeutral, layerBox, pathToD, textOnPathGlyphs, wrapTextLines,
  type Asset, type Layer, type Paint, type Pattern, type PathLayer, type RasterLayer, type ShapeLayer, type StudioDocument, type TextLayer, type StyledText,
} from "@estudio/document";
import { develop, developLayerInto } from "./develop";
import { deepFor, onDeepLoaded, registerDeep } from "./deepStore";
import { onOtFontLoaded, otFamily } from "./otFonts";
import { perfApi, record } from "./perf";
import { collect, getVersionBitmap, isVersion, setDecodedLookup, setOnRestored, setPinned } from "./raster";

/** Mapa assetId -> bitmap listo para dibujar. Los bitmaps de capas pintadas viven aquí. */
const bitmaps = new Map<string, HTMLCanvasElement>();
const loading = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

perfApi.bitmapStats = () => {
  let bytes = 0;
  for (const c of bitmaps.values()) bytes += c.width * c.height * 4;
  const r = perfApi.rasterStats();
  return { count: bitmaps.size + r.cached, bytes: bytes + r.cachedBytes };
};
setDecodedLookup((id) => bitmaps.get(id));
setOnRestored(() => listeners.forEach((f) => f()));

/** Vista previa de un resultado (filtros) en lugar del bitmap de una capa, sin tocar el documento. */
const previews = new Map<string, HTMLCanvasElement>();
export function setPreview(layerId: string, canvas: HTMLCanvasElement | null) {
  if (canvas) previews.set(layerId, canvas); else previews.delete(layerId);
  listeners.forEach((f) => f());
}

/** Transformación de la selección: la capa se ve con otro contenido y otro tamaño sin tocar el documento. */
export interface LayerOverride { canvas: HTMLCanvasElement; x: number; y: number; width: number; height: number }
const overrides = new Map<string, LayerOverride>();
export function setLayerOverride(layerId: string, o: LayerOverride | null) {
  if (o) overrides.set(layerId, o); else if (!overrides.delete(layerId)) return;
  listeners.forEach((f) => f());
}

export const onBitmapLoaded = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
onDeepLoaded(() => listeners.forEach((f) => f()));
// Una variante OpenType recién cargada también obliga a volver a dibujar.
onOtFontLoaded(() => listeners.forEach((f) => f()));

export function setBitmap(assetId: string, canvas: HTMLCanvasElement) { bitmaps.set(assetId, canvas); }
export function getBitmap(assetId: string | null): HTMLCanvasElement | undefined {
  if (!assetId) return undefined;
  return bitmaps.get(assetId) ?? getVersionBitmap(assetId);
}

const layerAssetIds = (doc: StudioDocument) => [...doc.layers.flatMap(layerIds), ...(doc.channels ?? []).map((c) => c.assetId)];

/** Marca qué assets muestra el documento actual (no se expulsan de la caché). */
export function pinDocument(doc: StudioDocument) { setPinned(layerAssetIds(doc)); }

/** Libera bitmaps y versiones que ningún estado del historial usa. */
export function releaseUnused(docs: StudioDocument[]) {
  const t0 = performance.now();
  const referenced = new Set<string>();
  for (const d of docs) for (const id of layerAssetIds(d)) referenced.add(id);
  const { neededDecoded } = collect(referenced);
  let freed = 0;
  for (const [id, c] of bitmaps) {
    if (referenced.has(id) || neededDecoded.has(id)) continue;
    c.width = 0; c.height = 0; bitmaps.delete(id); freed++;
  }
  record("raster:release", performance.now() - t0, { freed });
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
  for (const id of new Set(layerAssetIds(doc))) {
    const a = doc.assets[id];
    if (!a || !a.src || bitmaps.has(a.id) || isVersion(a.id)) continue;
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
  registerDeep(a);
}

const measureCtx = createCanvas(1, 1).getContext("2d")!;

export function fontString(l: TextLayer): string {
  return `${l.italic ? "italic " : ""}${l.bold ? "bold " : ""}${l.fontSize}px ${l.fontFamily}`;
}

const weightOf = (s: FullStyle) => s.weight || (s.bold ? 700 : 400);

/** Fuente de un tramo como la ve el lienzo (con sus funciones OpenType, si ya están listas). */
export const runFont = (s: FullStyle, size = s.fontSize) => `${s.italic ? "italic " : ""}${s.weight ? `${s.weight} ` : s.bold ? "bold " : ""}${size}px ${otFamily(s.fontFamily, s.features, weightOf(s) >= 600, s.italic)}`;
export function applyRunFont(ctx: CanvasRenderingContext2D, s: FullStyle, size = s.fontSize) {
  setFont(ctx, runFont(s, size));
  ctx.fontKerning = s.kerning ? "auto" : "none";
}
export function measureRun(t: string, s: FullStyle): number {
  applyRunFont(measureCtx, s);
  const w = measureCtx.measureText(t).width;
  measureCtx.fontKerning = "auto";
  return w + (s.letterSpacing + s.kern) * [...t].length;
}
/** Distancia del borde de arriba del texto a la línea base. */
export function runAscent(s: FullStyle): number {
  setFont(measureCtx, runFont(s)); measureCtx.textBaseline = "top";
  const top = -measureCtx.measureText("x").alphabeticBaseline;
  measureCtx.textBaseline = "alphabetic";
  return Number.isFinite(top) && top > 0 ? top : s.fontSize * 0.9;
}
/** Líneas de un texto compuesto por tramos, con la línea base de cada una (desde `l.y`). */
export function textBox(l: StyledText) {
  const box = layoutText(l, measureRun);
  return { ...box, rows: box.rows.map((r) => ({ ...r, baseline: r.top + Math.max(0, ...r.segments.map((s) => runAscent(s.style) * s.sy)) })) };
}
export const textRows = (l: StyledText) => textBox(l).rows;

export interface PaintOptions {
  /** Máximo de letras a pintar (escritura progresiva). */
  left?: number;
  /** Color que manda sobre el de cada tramo. */
  color?: string;
  /** Borde oscuro detrás de las letras. */
  outline?: (size: number) => void;
}

/**
 * Pinta los tramos de una línea. `baseline` es la línea base común; cada tramo aplica su escala, su desplazamiento,
 * su espaciado, el subrayado y el tachado. Con `textBaseline = "middle"` las líneas decorativas se centran en ella.
 */
export function paintSegments(ctx: CanvasRenderingContext2D, segments: RunSegment[], x0: number, baseline: number, o: PaintOptions = {}): void {
  const middle = ctx.textBaseline === "middle";
  let left = o.left ?? Infinity;
  ctx.textAlign = "left";
  for (const s of segments) {
    const text = s.text.slice(0, Math.max(0, left)); left -= s.text.length;
    if (!text) continue;
    const spacing = s.style.letterSpacing + s.style.kern;
    ctx.save();
    ctx.translate(x0 + s.x, baseline + s.shift);
    ctx.scale(s.sx, s.sy);
    applyRunFont(ctx, s.style, s.size); ctx.fillStyle = o.color ?? s.style.color;
    const draw = (part: string, x: number) => { if (o.outline) { o.outline(s.size); ctx.strokeText(part, x, 0); } ctx.fillText(part, x, 0); };
    // Sin `ctx.letterSpacing` (no existe en todos los motores): letra a letra.
    let width = 0;
    if (spacing) for (const ch of text) { draw(ch, width); width += ctx.measureText(ch).width + spacing; }
    else { draw(text, 0); width = ctx.measureText(text).width; }
    // El largo sale de la palabra medida entera (con su kerning), como la disposición, no de la suma letra a letra.
    const length = spacing ? ctx.measureText(text).width + spacing * ([...text].length - 1) : width;
    const thickness = Math.max(1, s.size / 15);
    const ascent = middle ? s.size * 0.4 : runAscent({ ...s.style, fontSize: s.size });
    if (s.style.underline) ctx.fillRect(0, middle ? s.size * 0.45 : -ascent + s.size * 1.02, length, thickness);
    if (s.style.strike) ctx.fillRect(0, middle ? 0 : -s.size * 0.28, length, thickness);
    ctx.restore();
  }
}

/** Alto que pide el texto, sin contar el alto fijado del marco (para repartir texto enlazado). */
export const textContentHeight = (l: TextLayer) => textMetrics({ ...l, boxHeight: undefined }).height;

export interface TextSize { lines: string[]; lh: number; sp: number; widths: number[]; width: number; height: number }

export function textMetrics(l: TextLayer): TextSize {
  if (l.boxHeight && l.boxWidth && !l.pathId) {
    const m = textMetrics({ ...l, boxHeight: undefined });
    return { ...m, height: l.boxHeight };
  }
  if (isRich(l)) {
    const box = textBox(l);
    const lines = box.rows.map((r) => r.segments.map((s) => s.text).join("")), widths = box.rows.map((r) => r.width);
    const lh = l.fontSize * (l.lineHeight ?? 1.2);
    return { lines, lh, sp: l.letterSpacing ?? 0, widths, width: box.width, height: box.height };
  }
  setFont(measureCtx, fontString(l));
  const sp = l.letterSpacing ?? 0;
  const meas = (t: string) => measureCtx.measureText(t).width + sp * [...t].length;
  const lines = l.boxWidth && l.boxWidth > 0 && !l.pathId ? wrapTextLines(l.text, meas, l.boxWidth) : l.text.split("\n");
  const lh = l.fontSize * (l.lineHeight ?? 1.2);
  const widths = lines.map(meas);
  const width = l.boxWidth && l.boxWidth > 0 && !l.pathId ? l.boxWidth : Math.max(1, ...widths);
  return { lines, lh, sp, widths, width, height: Math.max(lh, lines.length * lh) };
}

export interface Rect { x: number; y: number; width: number; height: number }

// Capas del documento que se está dibujando: el texto sobre trazado busca ahí su trazado.
let lookupLayers: Layer[] = [];
let renderDepth = 0;
function pathOf(l: TextLayer): PathLayer | null {
  if (!l.pathId) return null;
  const p = lookupLayers.find((x) => x.id === l.pathId);
  return p && p.kind === "path" ? p : null;
}
export function pathGlyphs(l: TextLayer) {
  const p = pathOf(l);
  if (!p) return null;
  setFont(measureCtx, fontString(l));
  const sp = l.letterSpacing ?? 0;
  if (!isRich(l)) {
    const adv = [...l.text.replace(/\n/g, " ")].map((ch) => measureCtx.measureText(ch).width + sp);
    return textOnPathGlyphs(l.text, adv, p, l.pathOffset ?? 0, l.align);
  }
  // Por tramos, cada letra avanza lo que mide con su estilo.
  const chars = layoutRuns({ ...l, text: l.text.replace(/\n/g, " ") }, measureRun)[0].segments.flatMap((s) => [...s.text].map((ch) => ({ ch, seg: s })));
  const out = textOnPathGlyphs(chars.map((c) => c.ch).join(""), chars.map((c) => measureRun(c.ch, { ...c.seg.style, fontSize: c.seg.size }) * c.seg.sx), p, l.pathOffset ?? 0, l.align);
  return out && { ...out, glyphs: out.glyphs.map((q, i) => ({ ...q, seg: chars[i]?.seg })) };
}

export function layerBounds(l: Layer): Rect {
  if (l.kind === "path") return layerBox(l);
  if (l.kind === "text" && l.pathId) {
    const g = pathGlyphs(l);
    if (g && g.glyphs.length) {
      const xs = g.glyphs.map((q) => q.x), ys = g.glyphs.map((q) => q.y);
      const x0 = Math.min(...xs) - l.fontSize * 0.5, y0 = Math.min(...ys) - l.fontSize, x1 = Math.max(...xs) + l.fontSize * 0.5, y1 = Math.max(...ys) + l.fontSize * 0.3;
      return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    }
  }
  if (l.kind === "text") {
    const m = textMetrics(l), box = { x: l.x, y: l.y, width: m.width, height: m.height }, w = activeWarp(l);
    return w ? warpedBox(w, box) : box;
  }
  if (l.kind === "shape") {
    const w = l.width, h = l.height;
    return { x: l.x + Math.min(0, w), y: l.y + Math.min(0, h), width: Math.abs(w), height: Math.abs(h) };
  }
  return { x: l.x, y: l.y, width: l.width, height: l.height };
}

/** Centro del texto sin girar: alrededor de él gira `rotation`. */
export function textCenter(l: TextLayer) { const m = textMetrics(l); return { x: l.x + m.width / 2, y: l.y + m.height / 2 }; }

function drawTextOnPath(ctx: CanvasRenderingContext2D, l: TextLayer): boolean {
  const g = pathGlyphs(l);
  if (!g) return false;
  ctx.save();
  setFont(ctx, fontString(l)); ctx.fillStyle = l.color; ctx.textBaseline = "alphabetic"; ctx.textAlign = "center";
  for (const q of g.glyphs as (typeof g.glyphs[number] & { seg?: RunSegment })[]) {
    ctx.save(); ctx.translate(q.x, q.y); ctx.rotate((q.angle * Math.PI) / 180);
    if (q.seg) { applyRunFont(ctx, q.seg.style, q.seg.size); ctx.fillStyle = q.seg.style.color; ctx.translate(0, q.seg.shift); ctx.scale(q.seg.sx, q.seg.sy); }
    ctx.fillText(q.ch, 0, 0); ctx.restore();
  }
  ctx.restore();
  return true;
}

/** Suavizado: cambia la cobertura de los bordes de las letras, igual en todos los equipos. */
export function antialiasAlpha(a: number, mode: TextAntialias): number {
  if (mode === "none") return a >= 128 ? 255 : 0;
  if (mode === "sharp") return Math.min(255, Math.max(0, (a - 128) * 1.7 + 128));
  if (mode === "strong") return Math.round(255 * Math.pow(a / 255, 0.6));
  return a;
}

function drawText(ctx: CanvasRenderingContext2D, l: TextLayer) {
  if (l.antialias && l.antialias !== "smooth") return drawAliased(ctx, l);
  drawGlyphs(ctx, l);
}

function drawAliased(ctx: CanvasRenderingContext2D, l: TextLayer) {
  const b = layerBounds(l);
  // Caja ampliada para el giro, la cursiva, las florituras y los desplazamientos de línea base.
  const reach = Math.hypot(b.width, b.height) / 2 + l.fontSize + Math.abs(l.baseline ?? 0);
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  const x = Math.floor(cx - reach), y = Math.floor(cy - reach), side = Math.ceil(reach * 2) + 1;
  if (side > 8192) return drawGlyphs(ctx, l);
  const tmp = createCanvas(side, side), t = tmp.getContext("2d", { willReadFrequently: true })!;
  t.translate(-x, -y);
  drawGlyphs(t, l);
  const img = t.getImageData(0, 0, side, side);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = antialiasAlpha(img.data[i], l.antialias!);
  t.putImageData(img, 0, 0);
  ctx.drawImage(tmp, x, y);
}

// Deformar es caro (píxel a píxel): se guarda el último resultado de cada texto.
const warpCache = new Map<string, { canvas: HTMLCanvasElement; x: number; y: number } | null>();
let fontsTick = 0;
if (typeof document !== "undefined") document.fonts?.addEventListener?.("loadingdone", () => { fontsTick++; });

/** Dibuja el texto recto aparte, lo deforma y lo coloca, a la resolución a la que se va a ver. */
function drawWarped(ctx: CanvasRenderingContext2D, l: TextLayer): void {
  const warp = activeWarp(l)!;
  const m = textMetrics(l), pad = Math.ceil(l.fontSize * 0.4 + Math.abs(l.baseline ?? 0));
  const tr = ctx.getTransform();
  const W = m.width + pad * 2, H = m.height + pad * 2;
  const s = Math.min(Math.max(0.25, Math.ceil(Math.hypot(tr.a, tr.b) * 4) / 4), 2400 / Math.max(W, H));
  const flat: TextLayer = { ...l, x: 0, y: 0, rotation: 0, warp: undefined };
  const key = JSON.stringify([{ ...flat, id: "", name: "", opacity: 1, visible: true, locked: false, blendMode: "", mask: undefined, fx: undefined, groupId: null }, warp, s, fontsTick]);
  let hit = warpCache.get(key);
  if (hit === undefined) {
    const src = createCanvas(Math.ceil(W * s), Math.ceil(H * s)), c = src.getContext("2d", { willReadFrequently: true })!;
    c.scale(s, s); c.translate(pad, pad);
    drawGlyphs(c, flat);
    const f = textWarpFunction(warp, { x: pad * s, y: pad * s, width: m.width * s, height: m.height * s });
    const r = warpMesh(c.getImageData(0, 0, src.width, src.height).data, src.width, src.height, (x, y) => { const q = f({ x, y }); return [q.x, q.y]; }, 72);
    hit = null;
    if (r) {
      const out = createCanvas(r.width, r.height), o = out.getContext("2d")!, img = o.createImageData(r.width, r.height);
      img.data.set(r.data); o.putImageData(img, 0, 0);
      hit = { canvas: out, x: r.offsetX / s - pad, y: r.offsetY / s - pad };
    }
    warpCache.set(key, hit);
    if (warpCache.size > 12) warpCache.delete(warpCache.keys().next().value!);
  }
  if (!hit) return drawGlyphs(ctx, { ...l, warp: undefined });
  ctx.save();
  if (l.rotation) { const c = textCenter(l); ctx.translate(c.x, c.y); ctx.rotate((l.rotation * Math.PI) / 180); ctx.translate(-c.x, -c.y); }
  ctx.drawImage(hit.canvas, l.x + hit.x, l.y + hit.y, hit.canvas.width / s, hit.canvas.height / s);
  ctx.restore();
}

/** El texto recto (sin giro ni deformación) sobre un lienzo, con margen; para el editor de malla. */
export function flatTextImage(l: TextLayer, maxSide: number) {
  const m = textMetrics(l), pad = Math.ceil(l.fontSize * 0.4 + Math.abs(l.baseline ?? 0));
  const s = maxSide / Math.max(1, m.width + pad * 2, m.height + pad * 2);
  const c = createCanvas(Math.ceil((m.width + pad * 2) * s), Math.ceil((m.height + pad * 2) * s)), ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.scale(s, s); ctx.translate(pad, pad);
  drawGlyphs(ctx, { ...l, x: 0, y: 0, rotation: 0, warp: undefined, pathId: undefined });
  return { data: ctx.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height, box: { x: pad * s, y: pad * s, width: m.width * s, height: m.height * s } };
}

/** Un texto dibujado solo (con giro y deformación), para los formatos que no saben describirlo. */
export function rasterText(doc: StudioDocument, l: TextLayer) {
  const b = layerBounds(l), pad = Math.ceil(l.fontSize * 0.3);
  const rad = ((l.rotation ?? 0) * Math.PI) / 180, cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
  const w = b.width * cos + b.height * sin, h = b.width * sin + b.height * cos;
  // Con giro, el centro de la caja deformada gira alrededor del centro del texto sin deformar.
  const c0 = textCenter(l), dx = b.x + b.width / 2 - c0.x, dy = b.y + b.height / 2 - c0.y;
  const x = Math.floor(c0.x + dx * Math.cos(rad) - dy * Math.sin(rad) - w / 2) - pad, y = Math.floor(c0.y + dx * Math.sin(rad) + dy * Math.cos(rad) - h / 2) - pad;
  const c = createCanvas(Math.ceil(w) + pad * 2 + 1, Math.ceil(h) + pad * 2 + 1);
  const ctx = c.getContext("2d")!;
  ctx.translate(-x, -y);
  renderLayers(ctx, { ...doc, layers: [{ ...l, opacity: 1, blendMode: "normal", visible: true }] }, { allLayers: doc.layers });
  return { src: c.toDataURL("image/png"), x, y, width: c.width, height: c.height };
}

function drawGlyphs(ctx: CanvasRenderingContext2D, l: TextLayer): void {
  if (activeWarp(l)) return drawWarped(ctx, l);
  if (l.pathId && drawTextOnPath(ctx, l)) return;
  if (isRich(l)) return drawStyledText(ctx, l);
  const m = textMetrics(l);
  ctx.save();
  if (l.rotation) { const c = textCenter(l); ctx.translate(c.x, c.y); ctx.rotate((l.rotation * Math.PI) / 180); ctx.translate(-c.x, -c.y); }
  setFont(ctx, fontString(l)); ctx.fillStyle = l.color; ctx.textBaseline = "top";
  ctx.textAlign = "left";
  m.lines.forEach((t, i) => {
    const off = l.align === "center" ? (m.width - m.widths[i]) / 2 : l.align === "right" ? m.width - m.widths[i] : 0;
    const y = l.y + i * m.lh;
    if (m.sp) {
      // Sin `ctx.letterSpacing` (no existe en todos los motores): letra a letra.
      let x = l.x + off;
      for (const ch of t) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + m.sp; }
    } else ctx.fillText(t, l.x + off, y);
    if (l.underline && t) {
      ctx.fillRect(l.x + off, y + l.fontSize * 1.02, m.widths[i] - m.sp, Math.max(1, l.fontSize / 15));
    }
  });
  ctx.restore();
}

function drawStyledText(ctx: CanvasRenderingContext2D, l: TextLayer) {
  const rows = textRows(l);
  ctx.save();
  if (l.rotation) { const c = textCenter(l); ctx.translate(c.x, c.y); ctx.rotate((l.rotation * Math.PI) / 180); ctx.translate(-c.x, -c.y); }
  ctx.textBaseline = "alphabetic";
  for (const row of rows) paintSegments(ctx, row.segments, l.x + row.x, l.y + row.baseline);
  ctx.restore();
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

// ---- Trazados vectoriales ----
const pathCache = new WeakMap<object, { path: Path2D; box: Rect }>();
function pathFor(l: PathLayer) {
  let e = pathCache.get(l.subpaths);
  if (!e) { e = { path: new Path2D(pathToD(l.subpaths)), box: boundsOf(l.subpaths) }; pathCache.set(l.subpaths, e); }
  return e;
}

const tileCache = new Map<string, HTMLCanvasElement>();
function patternTile(p: Pattern): HTMLCanvasElement {
  const key = `${p.kind}|${p.fg}|${p.bg}|${p.size}`;
  let t = tileCache.get(key);
  if (!t) {
    const s = Math.max(2, p.size), k = 2; // el doble de resolución para que no se vea borroso
    t = document.createElement("canvas"); t.width = Math.round(s * k); t.height = Math.round(s * k);
    const c = t.getContext("2d")!; c.scale(k, k);
    if (p.bg) { c.fillStyle = p.bg; c.fillRect(0, 0, s, s); }
    c.fillStyle = p.fg;
    for (const sh of patternShapes(p.kind, s)) {
      if (sh.t === "rect") c.fillRect(sh.x, sh.y, sh.w, sh.h);
      else if (sh.t === "circle") { c.beginPath(); c.arc(sh.cx, sh.cy, sh.r, 0, Math.PI * 2); c.fill(); }
      else c.fill(new Path2D(sh.d));
    }
    if (tileCache.size > 40) tileCache.clear();
    tileCache.set(key, t);
  }
  return t;
}

const MESH_SIDE = 256;
const meshCache = new Map<string, HTMLCanvasElement>();
function meshTile(m: MeshPaint): HTMLCanvasElement {
  const key = JSON.stringify(m);
  let t = meshCache.get(key);
  if (!t) {
    t = document.createElement("canvas"); t.width = t.height = MESH_SIDE;
    const c = t.getContext("2d")!; c.lineWidth = 1;
    for (const { pts, rgba: [r, g, b, a] } of meshQuads(m, 16)) {
      c.fillStyle = c.strokeStyle = `rgba(${r},${g},${b},${a})`;
      c.beginPath(); pts.forEach((q, i) => c[i ? "lineTo" : "moveTo"](q.x * MESH_SIDE, q.y * MESH_SIDE)); c.closePath(); c.fill();
      if (a === 1) c.stroke(); // tapa las juntas entre cuadros
    }
    if (meshCache.size > 24) meshCache.clear();
    meshCache.set(key, t);
  }
  return t;
}

function paintFor(ctx: CanvasRenderingContext2D, p: Paint, box: Rect): string | CanvasGradient | CanvasPattern {
  if (isMesh(p)) {
    const pat = ctx.createPattern(meshTile(p), "no-repeat");
    if (!pat) return paintFallbackColor(p);
    pat.setTransform(new DOMMatrix().translate(box.x, box.y).scale((box.width || 1) / MESH_SIDE, (box.height || 1) / MESH_SIDE));
    return pat;
  }
  if (typeof p !== "string" && p.type === "pattern") {
    const pat = ctx.createPattern(patternTile(p), "repeat");
    if (!pat) return paintFallbackColor(p);
    pat.setTransform(new DOMMatrix().rotate(p.angle).scale(0.5));
    return pat;
  }
  if (!isGradient(p)) return p;
  const geo = gradientGeometry(p, box);
  const g = "start" in geo ? ctx.createConicGradient(geo.start - Math.PI / 2, geo.cx, geo.cy)
    : "r" in geo ? ctx.createRadialGradient(geo.cx, geo.cy, 0, geo.cx, geo.cy, geo.r) : ctx.createLinearGradient(geo.x1, geo.y1, geo.x2, geo.y2);
  for (const s of p.stops) g.addColorStop(Math.max(0, Math.min(1, s.offset)), s.color);
  return g;
}

const brushCache = new WeakMap<object, { key: string; path: Path2D }>();
function brushPath(l: PathLayer): Path2D {
  const key = JSON.stringify(l.brush);
  const e = brushCache.get(l.subpaths);
  if (e && e.key === key) return e.path;
  const path = new Path2D(pathToD(brushSubpaths(l)));
  brushCache.set(l.subpaths, { key, path });
  return path;
}

const variableCache = new WeakMap<object, { key: string; path: Path2D }>();
function variablePath(l: PathLayer): Path2D {
  const key = JSON.stringify([l.widths, l.strokeWidth, l.cap, l.join, l.miterLimit, l.dash]);
  const e = variableCache.get(l.subpaths);
  if (e && e.key === key) return e.path;
  const path = new Path2D(pathToD(layerStrokeOutline(l) ?? []));
  variableCache.set(l.subpaths, { key, path });
  return path;
}

function drawPathLayer(ctx: CanvasRenderingContext2D, l: PathLayer) {
  const { path, box } = pathFor(l);
  ctx.save();
  ctx.translate(l.x, l.y);
  if (l.fill) { ctx.fillStyle = paintFor(ctx, l.fill, box); ctx.fill(path, l.fillRule); }
  if (l.brush && l.stroke) {
    ctx.fillStyle = paintFor(ctx, l.stroke, box); ctx.fill(brushPath(l), "nonzero");
  } else if (l.widths?.length && l.stroke && l.strokeWidth > 0) {
    ctx.fillStyle = paintFor(ctx, l.stroke, box); ctx.fill(variablePath(l), "nonzero");
  } else if (l.stroke && l.strokeWidth > 0) {
    ctx.strokeStyle = paintFor(ctx, l.stroke, box); ctx.lineWidth = l.strokeWidth;
    ctx.lineCap = l.cap; ctx.lineJoin = l.join; ctx.miterLimit = l.miterLimit; ctx.setLineDash(l.dash);
    ctx.stroke(path);
  }
  ctx.restore();
}

// ---- Revelado: resultado en caché por (imagen, ajustes) ----
const developed = new Map<string, HTMLCanvasElement>();
function developedBitmap(l: RasterLayer, bmp: HTMLCanvasElement, live: boolean, draft = false): HTMLCanvasElement {
  const hasLocal = hasLocalEffect(l.local);
  if ((!l.adjustments || isNeutral(l.adjustments)) && !hasLocal) return bmp;
  const adj = l.adjustments ?? defaultAdjustments();
  if (live) return developLayerInto(document.createElement("canvas"), bmp, adj, l.local, { fresh: true });
  if (draft && Math.max(bmp.width, bmp.height) > 1024) return developLayerInto(document.createElement("canvas"), bmp, adj, l.local, { maxSize: 1024 });
  // Las fotos de 16 bits se revelan desde sus 16 bits y sin el tope de 4096 px.
  const deep = deepFor(l.assetId);
  const key = `${l.assetId}|${adjustmentsKey(adj)}|${hasLocal ? JSON.stringify(l.local) : ""}${deep ? "|16" : ""}`;
  let c = developed.get(key);
  if (c) { developed.delete(key); developed.set(key, c); return c; }
  c = developLayerInto(document.createElement("canvas"), bmp, adj, l.local, deep ? { deep, maxSize: 8192 } : undefined);
  developed.set(key, c);
  // Se guardan los últimos, pero sin pasar de unos 200 MB: mover un control en una foto grande crea uno por paso.
  let pixels = 0;
  for (const v of developed.values()) pixels += v.width * v.height;
  for (const [k, v] of developed) {
    if (developed.size <= 1 || (developed.size <= 8 && pixels <= 48e6)) break;
    developed.delete(k); pixels -= v.width * v.height;
  }
  return c;
}

export interface RenderOptions {
  /** todas las capas del documento (cuando `doc.layers` es solo una parte, p. ej. Motion) */
  allLayers?: Layer[];
  /** bitmaps temporales por id de capa (pintura en curso) */
  live?: Map<string, HTMLCanvasElement>;
  /** repintar solo esta zona (coordenadas de documento): la pintura de trazos no recompone todo el lienzo */
  clip?: Rect;
  /** no pintar el fondo (para vistas con tablero) */
  transparent?: boolean;
  /** máscaras temporales por id de capa (se está pintando en la máscara) */
  liveMask?: Map<string, HTMLCanvasElement>;
  /** no dibujar esta capa (el texto que se está escribiendo directamente en el lienzo) */
  hideLayerId?: string | null;
  /** miniatura: el revelado se calcula sobre una copia pequeña, sin ocupar la memoria de la foto entera */
  draft?: boolean;
}

export function renderDocument(ctx: CanvasRenderingContext2D, doc: StudioDocument, opts: RenderOptions = {}) {
  ctx.save();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  if (opts.clip) { ctx.beginPath(); ctx.rect(opts.clip.x, opts.clip.y, opts.clip.width, opts.clip.height); ctx.clip(); }
  ctx.clearRect(0, 0, doc.width, doc.height);
  if (doc.background && !opts.transparent) { ctx.fillStyle = doc.background; ctx.fillRect(0, 0, doc.width, doc.height); }
  ctx.beginPath(); ctx.rect(0, 0, doc.width, doc.height); ctx.clip();
  renderLayers(ctx, doc, opts);
  ctx.restore();
}

/** Dibuja solo las capas (sin fondo ni recorte); permite vistas con zoom y varias mesas. */
export function renderLayers(ctx: CanvasRenderingContext2D, doc: StudioDocument, opts: RenderOptions = {}) {
  if (opts.allLayers) lookupLayers = opts.allLayers; else if (!renderDepth) lookupLayers = doc.layers;
  renderDepth++;
  try { renderLayersInner(ctx, doc, opts); } finally { renderDepth--; }
}

function renderLayersInner(ctx: CanvasRenderingContext2D, doc: StudioDocument, opts: RenderOptions) {
  const layers = doc.layers;
  if (!doc.groups?.length) { renderRun(ctx, doc, layers, opts); return; }
  // Grupos con visibilidad, opacidad o mezcla propias: sus capas contiguas se componen aparte y se dibujan como una sola.
  let run: Layer[] = [];
  const flush = () => { if (run.length) renderRun(ctx, doc, run, opts); run = []; };
  for (let i = 0; i < layers.length;) {
    const gid = layers[i].groupId;
    const g = gid ? groupOf(doc, gid) : null;
    if (!gid || !g || groupIsPlain(g)) { run.push(layers[i]); i++; continue; }
    let j = i; while (j < layers.length && layers[j].groupId === gid) j++;
    flush();
    if (g.visible && g.opacity > 0) {
      const t = tempCanvas(doc.width, doc.height);
      renderRun(t.getContext("2d")!, doc, layers.slice(i, j), opts);
      ctx.save(); ctx.globalAlpha = g.opacity; ctx.globalCompositeOperation = g.blendMode === "normal" ? "source-over" : (g.blendMode as GlobalCompositeOperation);
      ctx.drawImage(t, 0, 0); ctx.restore();
      releaseTemp(t);
    }
    i = j;
  }
  flush();
}

function renderRun(ctx: CanvasRenderingContext2D, doc: StudioDocument, layers: Layer[], opts: RenderOptions) {
  ctx.save();
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if (l.clip && i > 0) continue; // se dibuja junto con su capa base
    // Capas recortadas que dependen de esta como base (las siguientes con clip activo).
    const clipped: Layer[] = [];
    for (let j = i + 1; j < layers.length && layers[j].clip; j++) clipped.push(layers[j]);
    const visibleClipped = clipped.filter((c) => c.visible && c.opacity > 0);
    if (opts.hideLayerId === l.id) continue;
    if (!l.visible || l.opacity <= 0) {
      // Una base oculta no muestra a sus capas recortadas (como en Photoshop).
      continue;
    }
    if (l.kind === "raster" && l.adjustsBelow) { drawAdjustLayer(ctx, doc, l, opts); continue; }
    const masked = !!l.mask?.enabled;
    const styled = hasFx(l);
    if (!masked && !styled && !visibleClipped.length) { drawComposited(ctx, doc, l, opts); continue; }
    // Base con máscara o con capas recortadas: se dibuja aparte para conocer su forma.
    const base = tempCanvas(doc.width, doc.height);
    drawLayerContent(base.getContext("2d")!, l, opts);
    applyLayerMask(base.getContext("2d")!, doc, l, opts);
    applyOverlays(base.getContext("2d")!, l);
    const shown = styled ? composeFx(base, l) : base;
    drawBitmapComposited(ctx, shown, l);
    if (shown !== base) releaseTemp(shown);
    for (const c of visibleClipped) {
      const t = tempCanvas(doc.width, doc.height); const tc = t.getContext("2d")!;
      drawLayerContent(tc, c, opts);
      applyLayerMask(tc, doc, c, opts);
      applyOverlays(tc, c);
      tc.globalCompositeOperation = "destination-in"; tc.drawImage(base, 0, 0);
      drawBitmapComposited(ctx, t, c);
      releaseTemp(t);
    }
    releaseTemp(base);
  }
  ctx.restore();
}

/** Pinta las superposiciones encima del contenido ya dibujado, sin cambiar su silueta. */
function applyOverlays(ctx: CanvasRenderingContext2D, l: Layer) {
  const list = activeOverlays(l);
  if (!list.length) return;
  const m = l.kind === "text" ? textMetrics(l) : null;
  const box = m ? { x: l.x, y: l.y, width: m.width, height: m.height } : overlayBox(l);
  const W = ctx.canvas.width, H = ctx.canvas.height;
  ctx.save();
  ctx.globalCompositeOperation = "source-atop";
  for (const o of list) {
    ctx.globalAlpha = o.opacity;
    ctx.fillStyle = paintFor(ctx, o.paint, box);
    // El degradado va en coordenadas del documento; el relleno cubre todo el lienzo.
    ctx.fillRect(-W, -H, W * 3, H * 3);
  }
  ctx.restore();
}

/** Capa de ajuste: revela lo ya dibujado debajo con los ajustes de la capa, limitado por su máscara y su opacidad. */
function drawAdjustLayer(ctx: CanvasRenderingContext2D, doc: StudioDocument, l: RasterLayer, opts: RenderOptions) {
  if (!l.adjustments || isNeutral(l.adjustments)) return;
  const cv = ctx.canvas; const tr = ctx.getTransform();
  const snap = tempCanvas(cv.width, cv.height); snap.getContext("2d")!.drawImage(cv, 0, 0);
  const dev = develop(snap, l.adjustments, { fresh: true });
  releaseTemp(snap);
  const out = tempCanvas(cv.width, cv.height); const oc = out.getContext("2d")!;
  oc.drawImage(dev, 0, 0, cv.width, cv.height);
  oc.setTransform(tr); applyLayerMask(oc, doc, l, opts); oc.setTransform(1, 0, 0, 1, 0, 0);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = l.opacity; ctx.drawImage(out, 0, 0); ctx.restore();
  releaseTemp(out);
}

/** Aplica los estilos de capa (sombra, brillo, trazo) a la forma ya enmascarada de `base` y devuelve un lienzo nuevo. */
function composeFx(base: HTMLCanvasElement, l: Layer): HTMLCanvasElement {
  const fx = l.fx!; const W = base.width, H = base.height;
  const out = tempCanvas(W, H); const o = out.getContext("2d")!;
  const tint = (src: HTMLCanvasElement, color: string, alpha: number) => {
    const t = tempCanvas(W, H); const c = t.getContext("2d")!;
    c.drawImage(src, 0, 0); c.globalCompositeOperation = "source-in"; c.fillStyle = color; c.fillRect(0, 0, W, H);
    o.save(); o.globalAlpha = alpha; o.drawImage(t, 0, 0); o.restore(); releaseTemp(t);
  };
  // Sombra o brillo: la silueta desplazada y desenfocada por debajo del contenido.
  const halo = (dx: number, dy: number, blur: number, color: string, alpha: number, passes: number) => {
    const t = tempCanvas(W, H); const c = t.getContext("2d")!;
    c.shadowColor = color; c.shadowBlur = blur; c.shadowOffsetX = dx + W; c.shadowOffsetY = dy;
    c.drawImage(base, -W, 0);
    o.save(); o.globalAlpha = alpha;
    for (let i = 0; i < passes; i++) o.drawImage(t, 0, 0);
    o.restore(); releaseTemp(t);
  };
  if (fx.shadow?.enabled) halo(fx.shadow.dx, fx.shadow.dy, fx.shadow.blur, fx.shadow.color, fx.shadow.opacity, 1);
  if (fx.glow?.enabled) halo(0, 0, fx.glow.size, fx.glow.color, Math.min(1, fx.glow.opacity), 2);
  const grow = (src: HTMLCanvasElement, r: number) => {
    const t = tempCanvas(W, H); const c = t.getContext("2d")!;
    const n = Math.max(8, Math.min(48, Math.ceil(r * 4)));
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; c.drawImage(src, Math.cos(a) * r, Math.sin(a) * r); }
    c.drawImage(src, 0, 0);
    return t;
  };
  const st = fx.stroke?.enabled && fx.stroke.width > 0 ? fx.stroke : null;
  if (st && st.position === "outside") { const g = grow(base, st.width); tint(g, st.color, st.opacity); releaseTemp(g); }
  o.drawImage(base, 0, 0);
  if (st && st.position === "inside") {
    // Borde interior: lo que queda al restar a la forma su versión contraída (el fuera crecido).
    const inv = tempCanvas(W, H); const ic = inv.getContext("2d")!;
    ic.fillStyle = "#000"; ic.fillRect(0, 0, W, H); ic.globalCompositeOperation = "destination-out"; ic.drawImage(base, 0, 0);
    const g = grow(inv, st.width); const gc = g.getContext("2d")!;
    gc.globalCompositeOperation = "destination-in"; gc.drawImage(base, 0, 0);
    tint(g, st.color, st.opacity); releaseTemp(g); releaseTemp(inv);
  }
  return out;
}

const tempPool: HTMLCanvasElement[] = [];
function tempCanvas(w: number, h: number): HTMLCanvasElement {
  const c = tempPool.pop();
  if (c && c.width === Math.round(w) && c.height === Math.round(h)) { const w = c.width; c.width = w; return c; } // reasignar el ancho limpia el lienzo y restablece el estado (mezcla, sombra, alfa)
  if (c) { c.width = 0; c.height = 0; }
  return createCanvas(w, h);
}
function releaseTemp(c: HTMLCanvasElement) { if (tempPool.length < 3) tempPool.push(c); else { c.width = 0; c.height = 0; } }

/** Dibuja el contenido de una capa tal cual (sin opacidad, mezcla ni máscara). */
function drawLayerContent(ctx: CanvasRenderingContext2D, l: Layer, opts: RenderOptions) {
  if (l.repeater && repeatCount(l) > 1) {
    const base = { ...l, repeater: undefined } as Layer;
    // la última copia queda debajo y la original encima, como en Illustrator/After Effects
    for (let i = repeatCount(l) - 1; i >= 0; i--) {
      const { matrix: m, opacity } = repeatCopy(l, i);
      ctx.save(); ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]); ctx.globalAlpha *= opacity;
      drawLayerContent(ctx, base, opts);
      ctx.restore();
    }
    return;
  }
  if (l.kind === "raster") {
    const o = overrides.get(l.id);
    if (o) { ctx.drawImage(developedBitmap(l, o.canvas, true), o.x, o.y, o.width, o.height); return; }
    const liveBmp = opts.live?.get(l.id) ?? previews.get(l.id);
    const bmp = liveBmp ?? getBitmap(l.assetId);
    if (bmp) {
      const img = developedBitmap(l, bmp, !!liveBmp, opts.draft);
      if (l.rotation) { ctx.save(); ctx.translate(l.x + l.width / 2, l.y + l.height / 2); ctx.rotate((l.rotation * Math.PI) / 180); ctx.drawImage(img, -l.width / 2, -l.height / 2, l.width, l.height); ctx.restore(); }
      else ctx.drawImage(img, l.x, l.y, l.width, l.height);
    }
  } else if (l.kind === "text") drawText(ctx, l);
  else if (l.kind === "path") drawPathLayer(ctx, l);
  else drawShape(ctx, l);
}

/**
 * Píxeles de una sola capa en `region` (coordenadas de documento): contenido y superposiciones, sin opacidad, mezcla
 * ni recorte. Con `bake`, además su máscara y sus estilos quedan dentro de la imagen; la región debe ser el lienzo.
 */
export function renderLayerAlone(doc: StudioDocument, l: Layer, region: Rect, bake: boolean): HTMLCanvasElement {
  lookupLayers = doc.layers;
  const out = createCanvas(region.width, region.height); const ctx = out.getContext("2d")!;
  ctx.translate(-region.x, -region.y);
  drawLayerContent(ctx, l, {});
  if (bake) applyLayerMask(ctx, doc, l, {});
  applyOverlays(ctx, l);
  if (!bake || !hasFx(l)) return out;
  const styled = composeFx(out, l);
  const c = createCanvas(out.width, out.height); c.getContext("2d")!.drawImage(styled, 0, 0);
  releaseTemp(styled);
  return c;
}

/** Deja en el lienzo solo lo que la máscara de la capa deja ver. */
function applyLayerMask(ctx: CanvasRenderingContext2D, doc: StudioDocument, l: Layer, opts: RenderOptions) {
  const m = l.mask; if (!m || !m.enabled) return;
  const bmp = opts.liveMask?.get(l.id) ?? getBitmap(m.assetId);
  const mc = tempCanvas(doc.width, doc.height); const mx = mc.getContext("2d")!;
  if (m.outside === 255) mx.fillRect(0, 0, mc.width, mc.height);
  const rx = l.x + m.x, ry = l.y + m.y;
  if (bmp) { if (m.outside === 255) mx.clearRect(rx, ry, m.width, m.height); mx.drawImage(bmp, rx, ry, m.width, m.height); }
  else if (m.outside === 255) mx.clearRect(rx, ry, m.width, m.height);
  ctx.save(); ctx.globalCompositeOperation = "destination-in"; ctx.globalAlpha = 1; ctx.drawImage(mc, 0, 0); ctx.restore();
  releaseTemp(mc);
}

function drawBitmapComposited(ctx: CanvasRenderingContext2D, bmp: HTMLCanvasElement, l: Layer) {
  ctx.save();
  ctx.globalAlpha = l.opacity;
  ctx.globalCompositeOperation = l.blendMode === "normal" ? "source-over" : (l.blendMode as GlobalCompositeOperation);
  ctx.drawImage(bmp, 0, 0);
  ctx.restore();
}

function drawComposited(ctx: CanvasRenderingContext2D, _doc: StudioDocument, l: Layer, opts: RenderOptions) {
  ctx.save();
  ctx.globalAlpha = l.opacity;
  ctx.globalCompositeOperation = l.blendMode === "normal" ? "source-over" : (l.blendMode as GlobalCompositeOperation);
  drawLayerContent(ctx, l, opts);
  ctx.restore();
}

/** Devuelve el id de la capa visible más alta bajo el punto (coordenadas de documento). */
export function pickLayer(doc: StudioDocument, px: number, py: number, tol = 4): string | null {
  for (let i = doc.layers.length - 1; i >= 0; i--) {
    const l = doc.layers[i];
    if (!l.visible || l.locked) continue;
    if (l.groupId && doc.groups?.length && !groupOf(doc, l.groupId).visible) continue;
    if (l.kind === "path") { if (hitPath(l, px, py, tol)) return l.id; continue; }
    if (l.kind === "raster") {
      const bmp = getBitmap(l.assetId);
      if (!bmp) continue;
      if (l.rotation) {
        const cx = l.x + l.width / 2, cy = l.y + l.height / 2, a = (-l.rotation * Math.PI) / 180, dx = px - cx, dy = py - cy;
        const rx = cx + dx * Math.cos(a) - dy * Math.sin(a), ry = cy + dx * Math.sin(a) + dy * Math.cos(a);
        const gx = Math.floor((rx - l.x) * (bmp.width / l.width)), gy = Math.floor((ry - l.y) * (bmp.height / l.height));
        if (gx < 0 || gy < 0 || gx >= bmp.width || gy >= bmp.height) continue;
        if (bmp.getContext("2d")!.getImageData(gx, gy, 1, 1).data[3] > 12) return l.id;
        continue;
      }
      const lx = Math.floor((px - l.x) * (bmp.width / l.width)), ly = Math.floor((py - l.y) * (bmp.height / l.height));
      if (lx < 0 || ly < 0 || lx >= bmp.width || ly >= bmp.height) continue;
      if (bmp.getContext("2d")!.getImageData(lx, ly, 1, 1).data[3] > 12) return l.id;
    } else {
      const b = layerBounds(l); const pad = l.kind === "shape" && l.shape === "line" ? Math.max(6, l.strokeWidth) : 0;
      if (l.kind === "text" && l.rotation) {
        // Lleva el punto al marco sin girar del texto.
        const c = textCenter(l), a = (-l.rotation * Math.PI) / 180, dx = px - c.x, dy = py - c.y;
        px = c.x + dx * Math.cos(a) - dy * Math.sin(a); py = c.y + dx * Math.sin(a) + dy * Math.cos(a);
      }
      if (px >= b.x - pad && px <= b.x + b.width + pad && py >= b.y - pad && py <= b.y + b.height + pad) return l.id;
    }
  }
  return null;
}

/** ¿(px, py) toca el relleno o el trazo de la capa? `tol` es la tolerancia en unidades de documento. */
export function hitPath(l: PathLayer, px: number, py: number, tol = 4): boolean {
  const { path } = pathFor(l);
  const x = px - l.x, y = py - l.y;
  const c = measureCtx;
  if (l.fill && l.subpaths.some((s) => s.closed || s.nodes.length > 2) && c.isPointInPath(path, x, y, l.fillRule)) return true;
  c.save();
  c.lineWidth = Math.max(l.stroke ? l.strokeWidth : 0, tol * 2);
  c.lineCap = l.cap; c.lineJoin = l.join;
  const hit = c.isPointInStroke(path, x, y);
  c.restore();
  if (l.widths?.length && l.stroke && c.isPointInPath(variablePath(l), x, y, "nonzero")) return true;
  return hit && (!!l.stroke || !l.fill || tol > 0);
}

/** Documento ya compuesto en un lienzo (con transparencia). */
export async function exportBitmap(doc: StudioDocument): Promise<HTMLCanvasElement> {
  await ensureAssets(doc);
  const c = createCanvas(doc.width, doc.height);
  renderDocument(c.getContext("2d")!, doc);
  return c;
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
  // Se renderiza directamente a escala de miniatura: nunca se crea un lienzo del tamaño del documento.
  const t = createCanvas(w, h);
  const tc = t.getContext("2d")!;
  tc.imageSmoothingQuality = "medium";
  tc.save(); tc.scale(w / doc.width, h / doc.height);
  renderDocument(tc, doc, { draft: true });
  tc.restore();
  tc.globalCompositeOperation = "destination-over";
  tc.fillStyle = "#ffffff"; tc.fillRect(0, 0, w, h);
  return t.toDataURL("image/jpeg", 0.7);
}
