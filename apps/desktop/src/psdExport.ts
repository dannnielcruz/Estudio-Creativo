/**
 * Exportar a PSD (ADR 0097). Se conserva lo que Photoshop entiende igual que aquí: capas, nombres, posición,
 * opacidad, modos de fusión, visibilidad, recorte, máscaras, grupos y texto sencillo. Lo demás viaja como imagen
 * y se avisa antes de exportar (`psdReport`).
 */
import { writePsdUint8Array, type BlendMode as PsdBlendMode, type Layer as PsdLayer, type LayerTextData, type Psd } from "ag-psd";
import { TYPOGRAPHY_KEYS, CHAR_DEFAULTS, PARAGRAPH_DEFAULTS, hasFx, activeOverlays, repeatCount, isNeutral, hasLocalEffect, type BlendMode, type Layer, type LayerGroup, type StudioDocument, type TextLayer, widthReach } from "@estudio/document";
import { createCanvas, ensureAssets, exportBitmap, getBitmap, layerBounds, renderDocument, renderLayerAlone, textContentHeight, textMetrics } from "./render";
import { ensureFonts } from "./projectFonts";
import { materializeSources } from "./raster";

export const PSD_BLEND: Record<BlendMode, PsdBlendMode> = {
  normal: "normal", multiply: "multiply", screen: "screen", overlay: "overlay", darken: "darken", lighten: "lighten",
  "color-dodge": "color dodge", "color-burn": "color burn", "hard-light": "hard light", "soft-light": "soft light",
  difference: "difference", exclusion: "exclusion", hue: "hue", saturation: "saturation", color: "color", luminosity: "luminosity",
};

/** Tope de píxeles de capas en memoria a la vez (≈1,4 GB): protege equipos de 8 GB y la tablet. */
const MAX_PIXELS = 360_000_000;

export interface PsdOptions { /** Texto sencillo como texto de Photoshop (si no, como imagen). */ editableText: boolean }
export interface PsdNote { layer: string; what: string }

/** ¿Puede este texto viajar como texto editable sin cambiar de aspecto? Devuelve el motivo si no. */
function textBlocker(l: TextLayer): string | null {
  if (l.pathId) return "texto sobre trazado";
  if (l.warp) return "texto deformado";
  if (l.rotation) return "texto girado";
  if (l.runs?.length) return "texto con varios estilos";
  if (l.nextFrame || l.boxHeight) return "texto enlazado o con marco de alto fijo";
  const defaults: Record<string, unknown> = { ...CHAR_DEFAULTS, ...PARAGRAPH_DEFAULTS };
  const changed = TYPOGRAPHY_KEYS.some((k) => k !== "antialias" && l[k] !== undefined && l[k] !== defaults[k]);
  return changed ? "texto con ajustes avanzados de carácter o párrafo" : null;
}

const hasAdjust = (l: Layer) => l.kind === "raster" && ((!!l.adjustments && !isNeutral(l.adjustments)) || hasLocalEffect(l.local));

/** Lo que este documento perderá como editable al pasar a PSD, capa por capa. */
export function psdReport(doc: StudioDocument, o: PsdOptions): PsdNote[] {
  const notes: PsdNote[] = [];
  for (const l of doc.layers) {
    const add = (what: string) => notes.push({ layer: l.name, what });
    if (l.kind === "raster" && l.adjustsBelow) { add(l.visible ? "capa de ajuste: se aplica en una imagen combinada encima de las capas originales" : "capa de ajuste oculta: no se incluye"); continue; }
    if (l.kind === "shape" || l.kind === "path") add("forma vectorial: pasa a imagen");
    else if (l.kind === "text") {
      const why = o.editableText ? textBlocker(l) : "así lo elegiste";
      if (why) add(`texto como imagen (${why})`);
    }
    if (hasFx(l)) add(l.mask?.enabled ? "estilos de capa y máscara: se funden en la imagen" : "estilos de capa: se funden en la imagen");
    else if (activeOverlays(l).length) add("colores superpuestos: se funden en la imagen");
    if (hasAdjust(l)) add("ajustes de revelado: se aplican a la imagen");
    if (l.repeater && repeatCount(l) > 1) add("repetidor: las copias pasan a una sola imagen");
  }
  return notes;
}

interface Box { x: number; y: number; width: number; height: number }

/** Recorta a lo que tiene píxeles; devuelve `null` si está vacío. */
function trim(c: HTMLCanvasElement, at: Box): { canvas: HTMLCanvasElement; left: number; top: number } | null {
  const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      if (!data[(y * c.width + x) * 4 + 3]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
  }
  if (x1 < 0) return null;
  if (x0 === 0 && y0 === 0 && x1 === c.width - 1 && y1 === c.height - 1) return { canvas: c, left: at.x, top: at.y };
  const out = createCanvas(x1 - x0 + 1, y1 - y0 + 1);
  out.getContext("2d")!.drawImage(c, -x0, -y0);
  c.width = 0; c.height = 0;
  return { canvas: out, left: at.x + x0, top: at.y + y0 };
}

/** Zona donde puede haber píxeles de la capa: su caja con holgura, sin pasar de medio lienzo por fuera. */
function regionOf(doc: StudioDocument, l: Layer): Box {
  const b = layerBounds(l);
  const rotated = (l.kind === "raster" || l.kind === "text") && l.rotation ? Math.hypot(b.width, b.height) / 2 : 0;
  const pad = 32 + rotated + (l.kind === "path" || l.kind === "shape" ? l.strokeWidth * 2 * (l.kind === "path" ? widthReach(l) : 1) : 0) + (l.kind === "text" ? l.fontSize : 0);
  if (l.repeater && repeatCount(l) > 1) return { x: 0, y: 0, width: doc.width, height: doc.height };
  const x0 = Math.floor(Math.max(-doc.width / 2, Math.min(b.x, b.x + b.width) - pad)), y0 = Math.floor(Math.max(-doc.height / 2, Math.min(b.y, b.y + b.height) - pad));
  const x1 = Math.ceil(Math.min(doc.width * 1.5, Math.max(b.x, b.x + b.width) + pad)), y1 = Math.ceil(Math.min(doc.height * 1.5, Math.max(b.y, b.y + b.height) + pad));
  return { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };
}

/** Máscara de Photoshop: gris (blanco = visible) con su caja en coordenadas del documento. */
function psdMask(l: Layer): PsdLayer["mask"] | undefined {
  const m = l.mask; if (!m) return undefined;
  const w = Math.max(1, Math.round(m.width)), h = Math.max(1, Math.round(m.height));
  const white = createCanvas(w, h); const wx = white.getContext("2d")!;
  const bmp = getBitmap(m.assetId);
  if (bmp) { wx.drawImage(bmp, 0, 0, w, h); wx.globalCompositeOperation = "source-in"; wx.fillStyle = "#ffffff"; wx.fillRect(0, 0, w, h); }
  const canvas = createCanvas(w, h); const g = canvas.getContext("2d")!;
  g.fillStyle = "#000000"; g.fillRect(0, 0, w, h); g.drawImage(white, 0, 0);
  white.width = 0; white.height = 0;
  const left = Math.round(l.x + m.x), top = Math.round(l.y + m.y);
  return { canvas, left, top, right: left + w, bottom: top + h, defaultColor: m.outside, disabled: !m.enabled };
}

const rgb = (hex: string) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex);
  return m ? { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) } : { r: 0, g: 0, b: 0 };
};

/** Nombre PostScript aproximado; si Photoshop no lo tiene, pide sustituirlo solo al editar el texto. */
export function postScriptName(l: Pick<TextLayer, "fontFamily" | "bold" | "italic">): string {
  const family = l.fontFamily.split(",")[0].replace(/['"]/g, "").replace(/^Estudio (?=Inter)/, "").replace(/[^A-Za-z0-9]/g, "") || "ArialMT";
  const style = l.bold && l.italic ? "BoldItalic" : l.bold ? "Bold" : l.italic ? "Italic" : "Regular";
  return `${family}-${style}`;
}

function psdText(l: TextLayer): LayerTextData {
  const m = textMetrics(l);
  const lh = l.fontSize * (l.lineHeight ?? 1.2);
  const boxed = !!l.boxWidth;
  const anchor = l.align === "center" ? m.width / 2 : l.align === "right" ? m.width : 0;
  return {
    text: l.text.replace(/\n/g, "\r"),
    // Texto de punto: el origen es la línea base de la primera línea; en cuadro, su esquina.
    transform: [1, 0, 0, 1, l.x + (boxed ? 0 : anchor), l.y + (boxed ? 0 : (lh - l.fontSize) / 2 + l.fontSize * 0.8)],
    ...(boxed ? { shapeType: "box" as const, boxBounds: [0, 0, l.boxWidth!, Math.ceil(textContentHeight(l) + lh)] } : { shapeType: "point" as const }),
    antiAlias: l.antialias === "none" ? "none" : "smooth",
    style: {
      font: { name: postScriptName(l) }, fontSize: l.fontSize, fillColor: rgb(l.color),
      autoLeading: false, leading: lh, tracking: Math.round(((l.letterSpacing ?? 0) / l.fontSize) * 1000),
      underline: !!l.underline,
    },
    paragraphStyle: { justification: l.align },
  };
}

export interface PsdResult { bytes: Uint8Array; layers: number; notes: PsdNote[] }

/** Arma el PSD. `onProgress` permite ceder el hilo entre capas. */
export async function buildPsd(doc: StudioDocument, o: PsdOptions, onProgress?: (done: number, total: number) => Promise<void> | void): Promise<PsdResult> {
  await materializeSources(doc);
  await ensureAssets(doc);
  await ensureFonts(doc);
  let pixels = doc.width * doc.height;
  const count = (w: number, h: number) => {
    pixels += w * h;
    if (pixels > MAX_PIXELS) throw new Error("Este proyecto es demasiado grande para exportarlo a PSD en este equipo. Combina capas o reduce el lienzo e inténtalo de nuevo.");
  };
  const whole: Box = { x: 0, y: 0, width: doc.width, height: doc.height };
  let layers = 0;

  const common = (l: Layer): PsdLayer => ({
    name: l.name, hidden: !l.visible, opacity: l.opacity, blendMode: PSD_BLEND[l.blendMode] ?? "normal",
    ...(l.clip ? { clipping: true } : {}), ...(l.alphaLock ? { transparencyProtected: true } : {}),
  });

  const toPsd = (l: Layer): PsdLayer => {
    const bake = hasFx(l);
    const mask = bake && l.mask?.enabled ? undefined : psdMask(l);
    if (mask) count(mask.canvas!.width, mask.canvas!.height);
    const base = { ...common(l), ...(mask ? { mask } : {}) };
    // Imagen sin transformar ni efectos: sus píxeles tal cual, aunque sobresalgan del lienzo.
    const bmp = l.kind === "raster" && !bake && !l.rotation && !hasAdjust(l) && !activeOverlays(l).length && !(l.repeater && repeatCount(l) > 1) ? getBitmap(l.assetId) : undefined;
    if (bmp && l.kind === "raster") {
      const w = Math.max(1, Math.round(l.width)), h = Math.max(1, Math.round(l.height));
      count(w, h);
      const c = createCanvas(w, h); c.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
      const left = Math.round(l.x), top = Math.round(l.y);
      return { ...base, canvas: c, left, top, right: left + w, bottom: top + h };
    }
    const region = bake ? whole : regionOf(doc, l);
    const drawn = trim(renderLayerAlone(doc, l, region, bake), region);
    const text = l.kind === "text" && o.editableText && !textBlocker(l) && !bake ? psdText(l) : undefined;
    if (!drawn) return { ...base, ...(text ? { text } : {}) };
    const { canvas, left, top } = drawn;
    count(canvas.width, canvas.height);
    return { ...base, canvas, left, top, right: left + canvas.width, bottom: top + canvas.height, ...(text ? { text } : {}) };
  };

  /** Capa de ajuste: lo que se ve hasta ella, ya ajustado, como una imagen encima. */
  const flattened = (index: number): PsdLayer => {
    const l = doc.layers[index];
    count(doc.width, doc.height);
    const c = createCanvas(doc.width, doc.height);
    renderDocument(c.getContext("2d")!, { ...doc, layers: doc.layers.slice(0, index + 1) });
    return { name: `${l.name} (ajuste aplicado)`, canvas: c, left: 0, top: 0, right: doc.width, bottom: doc.height, opacity: 1, blendMode: "normal" };
  };

  const groups = new Map<string, LayerGroup>((doc.groups ?? []).map((g) => [g.id, g]));
  const children: PsdLayer[] = [];
  if (doc.background) {
    const c = createCanvas(doc.width, doc.height); const g = c.getContext("2d")!;
    g.fillStyle = doc.background; g.fillRect(0, 0, c.width, c.height);
    count(c.width, c.height);
    children.push({ name: "Fondo", canvas: c, left: 0, top: 0, right: doc.width, bottom: doc.height });
  }
  let done = 0;
  for (let i = 0; i < doc.layers.length;) {
    const group = doc.layers[i].groupId ? groups.get(doc.layers[i].groupId!) : undefined;
    let j = i + 1;
    if (group) while (j < doc.layers.length && doc.layers[j].groupId === group.id) j++;
    const inside: PsdLayer[] = [], after: PsdLayer[] = [];
    for (let k = i; k < j; k++) {
      const l = doc.layers[k];
      if (l.kind === "raster" && l.adjustsBelow) { if (l.visible && l.opacity > 0 && (group?.visible ?? true)) after.push(flattened(k)); }
      else inside.push(toPsd(l));
      await onProgress?.(++done, doc.layers.length);
    }
    if (group && inside.length) {
      const plain = group.blendMode === undefined || group.blendMode === "normal";
      children.push({
        name: group.name, children: inside, opened: !group.collapsed, hidden: group.visible === false, opacity: group.opacity ?? 1,
        blendMode: plain && (group.opacity ?? 1) >= 1 ? "pass through" : PSD_BLEND[group.blendMode ?? "normal"],
      });
    } else children.push(...inside);
    children.push(...after);
    layers += inside.length + after.length;
    i = j;
  }

  const composite = await exportBitmap(doc);
  const dpi = doc.setup?.dpi ?? 72;
  const psd: Psd = {
    width: doc.width, height: doc.height, canvas: composite, children,
    imageResources: { resolutionInfo: { horizontalResolution: dpi, horizontalResolutionUnit: "PPI", widthUnit: "Inches", verticalResolution: dpi, verticalResolutionUnit: "PPI", heightUnit: "Inches" } },
  };
  const bytes = writePsdUint8Array(psd, { generateThumbnail: true });
  return { bytes, layers, notes: psdReport(doc, o) };
}
