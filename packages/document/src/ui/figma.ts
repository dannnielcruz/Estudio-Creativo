import { bytesToDataUrl } from "../project/base64";
import { newAsset } from "../document";
import { uid } from "../ids";
import type { Asset } from "../types";
import type { Gradient, Paint, TextRun } from "../types";
import { newUiNode } from "./model";
import { OVERRIDABLE, type ConstraintH, type ConstraintV, type Effect, type FontWeight, type LayoutGrid, type UiData, type UiNode } from "./types";

/**
 * Traductor de un archivo de Figma (respuesta de `GET /v1/files/:key?geometry=paths`) al espacio UI / Web (ADR 0133).
 * Es puro: no toca la red. Las imágenes llegan ya descargadas, por `imageRef`.
 */

// La respuesta viene de fuera: se lee con desconfianza, campo a campo.
export type FigmaNode = Record<string, any>;
export interface FigmaFile { name?: string; document?: FigmaNode; components?: Record<string, any>; componentSets?: Record<string, any>; styles?: Record<string, any> }

export interface FigmaNotice { text: string; count: number; examples: string[] }
export interface FigmaImport {
  ui: UiData; assets: Asset[];
  /** Id de la primera página importada. */
  pageId: string;
  counts: { pages: number; layers: number; components: number; instances: number; styles: number; images: number };
  notices: FigmaNotice[];
  fonts: string[];
}

/** Clave del archivo a partir de una dirección de Figma (o de la clave suelta). */
export function figmaFileKey(input: string): string | null {
  const s = input.trim();
  if (/^[A-Za-z0-9]{10,128}$/.test(s)) return s;
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  if (!/^(www\.)?figma\.com$/i.test(url.hostname)) return null;
  const m = /^\/(?:file|design|proto|board|slides)\/([A-Za-z0-9]{10,128})(?:(?:\/[^/]*)?\/branch\/([A-Za-z0-9]{10,128}))?(?:\/|$)/.exec(url.pathname);
  return m ? m[2] ?? m[1] : null;
}

const MAX_DEPTH = 60;
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, def = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : def);
const round = (v: number) => Math.round(v * 100) / 100;
const str = (v: unknown, def = "", max = 500) => (typeof v === "string" ? v.slice(0, max) : def);
const visiblePaints = (v: unknown) => list(v).filter((p) => p && p.visible !== false && num(p.opacity, 1) > 0);

/** `imageRef` de todas las imágenes de relleno que usa el archivo (para pedir solo esas). */
export function figmaImageRefs(file: FigmaFile): string[] {
  const out = new Set<string>();
  const walk = (n: FigmaNode, d: number) => {
    if (!n || d > MAX_DEPTH) return;
    for (const p of [...visiblePaints(n.fills), ...visiblePaints(n.background)]) if (p.type === "IMAGE" && typeof p.imageRef === "string") out.add(p.imageRef);
    for (const o of Object.values<any>(n.styleOverrideTable ?? {})) for (const p of visiblePaints(o?.fills)) if (p.type === "IMAGE" && typeof p.imageRef === "string") out.add(p.imageRef);
    for (const c of list(n.children)) walk(c, d + 1);
  };
  if (file.document) walk(file.document, 0);
  return [...out];
}

const hex2 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0");
export function figmaColor(c: any, opacity = 1): string {
  const a = num(c?.a, 1) * opacity;
  const rgb = `#${hex2(num(c?.r))}${hex2(num(c?.g))}${hex2(num(c?.b))}`;
  return a >= 0.998 ? rgb : rgb + hex2(a);
}

type Note = (text: string, node?: FigmaNode) => void;

function gradientOf(p: any, w: number, h: number, note: Note, n: FigmaNode): Gradient {
  const opacity = num(p.opacity, 1);
  const stops = list(p.gradientStops).map((s) => ({ offset: Math.min(1, Math.max(0, num(s.position))), color: figmaColor(s.color, opacity) }));
  if (!stops.length) stops.push({ offset: 0, color: "#000000" }, { offset: 1, color: "#ffffff" });
  const [a, b] = list(p.gradientHandlePositions);
  const dx = (num(b?.x, 1) - num(a?.x, 0)) * Math.max(1, w), dy = (num(b?.y, 0.5) - num(a?.y, 0.5)) * Math.max(1, h);
  const angle = a && b ? round((Math.atan2(dy, dx) * 180) / Math.PI) : 0;
  if (p.type === "GRADIENT_DIAMOND") note("El degradado en rombo se importó como degradado radial.", n);
  const type = p.type === "GRADIENT_LINEAR" ? "linear" : p.type === "GRADIENT_ANGULAR" ? "conic" : "radial";
  return { type, angle, stops };
}

/** Relleno o borde representable: color o degradado. Las imágenes se tratan aparte. */
function paintOf(paints: unknown, w: number, h: number, note: Note, n: FigmaNode): Paint | null {
  const all = visiblePaints(paints);
  const usable = all.filter((p) => p.type === "SOLID" || String(p.type).startsWith("GRADIENT_"));
  if (all.some((p) => p.type === "PATTERN" || p.type === "VIDEO" || p.type === "EMOJI")) note("Los rellenos de motivo o video no se importan.", n);
  if (usable.length > 1) note("Varios rellenos superpuestos: se conservó el de arriba.", n);
  const p = usable[usable.length - 1];
  if (!p) return null;
  return p.type === "SOLID" ? figmaColor(p.color, num(p.opacity, 1)) : gradientOf(p, w, h, note, n);
}

const imagePaint = (n: FigmaNode) => visiblePaints(n.fills).filter((p) => p.type === "IMAGE").pop();

function effectsOf(n: FigmaNode, note: Note): Effect[] {
  const out: Effect[] = [];
  for (const e of list(n.effects)) {
    if (!e || e.visible === false) continue;
    if (e.type === "DROP_SHADOW" || e.type === "INNER_SHADOW") out.push({ kind: "shadow", x: num(e.offset?.x), y: num(e.offset?.y), blur: num(e.radius), spread: num(e.spread), color: figmaColor(e.color), ...(e.type === "INNER_SHADOW" ? { inner: true } : {}) });
    else if (e.type === "LAYER_BLUR") out.push({ kind: "blur", radius: num(e.radius) / 2 });
    else note(e.type === "BACKGROUND_BLUR" ? "El desenfoque del fondo no se importa." : "Los efectos de textura, ruido o cristal no se importan.", n);
  }
  return out;
}

const H: Record<string, ConstraintH> = { LEFT: "left", RIGHT: "right", CENTER: "center", LEFT_RIGHT: "leftright", SCALE: "scale" };
const V: Record<string, ConstraintV> = { TOP: "top", BOTTOM: "bottom", CENTER: "center", TOP_BOTTOM: "topbottom", SCALE: "scale" };

const CONTAINERS = new Set(["FRAME", "GROUP", "SECTION", "COMPONENT", "COMPONENT_SET", "INSTANCE", "TRANSFORM_GROUP"]);
const SHAPES = new Set(["VECTOR", "LINE", "STAR", "REGULAR_POLYGON", "BOOLEAN_OPERATION", "RECTANGLE", "ELLIPSE", "TEXT_PATH", "SHAPE_WITH_TEXT"]);

interface Box { x: number; y: number; w: number; h: number }

/** Giro/reflejo del nodo respecto a su contenedor (parte lineal de `relativeTransform`). */
function linear(n: FigmaNode): [number, number, number, number] {
  const t = n.relativeTransform;
  if (Array.isArray(t) && t.length === 2) return [num(t[0]?.[0], 1), num(t[0]?.[1]), num(t[1]?.[0]), num(t[1]?.[1], 1)];
  const r = -num(n.rotation);
  return r ? [Math.cos(r), -Math.sin(r), Math.sin(r), Math.cos(r)] : [1, 0, 0, 1];
}
const turned = (n: FigmaNode) => { const [a, b, c, d] = linear(n); return Math.abs(a - 1) > 1e-3 || Math.abs(b) > 1e-3 || Math.abs(c) > 1e-3 || Math.abs(d - 1) > 1e-3; };

function boxOf(n: FigmaNode): Box {
  const b = n.absoluteBoundingBox;
  if (b) return { x: num(b.x), y: num(b.y), w: Math.max(0, num(b.width)), h: Math.max(0, num(b.height)) };
  const t = n.relativeTransform;
  return { x: num(t?.[0]?.[2]), y: num(t?.[1]?.[2]), w: num(n.size?.x), h: num(n.size?.y) };
}

const needsSvg = (n: FigmaNode) => {
  if (!SHAPES.has(n.type)) return false;
  if (n.type === "RECTANGLE") return turned(n) && !!list(n.fillGeometry).length;
  if (n.type === "ELLIPSE") {
    const arc = n.arcData;
    const partial = arc && (num(arc.innerRadius) > 0 || Math.abs(num(arc.endingAngle) - num(arc.startingAngle) - Math.PI * 2) > 1e-3);
    return !!(partial || (turned(n) && Math.abs(num(n.size?.x) - num(n.size?.y)) > 0.5));
  }
  return true;
};

const SVG_PATH = /^[MLHVCSQTAZmlhvcsqtaz0-9eE ,.+-]*$/;

/** Dibuja un nodo vectorial de Figma como SVG (así se ve igual, aunque no quede editable como trazado). */
function svgOf(n: FigmaNode, note: Note): { src: string; dx: number; dy: number; w: number; h: number } | null {
  const w = Math.max(0, num(n.size?.x, boxOf(n).w)), h = Math.max(0, num(n.size?.y, boxOf(n).h));
  const fills = list(n.fillGeometry), strokes = list(n.strokeGeometry);
  const fill = paintOf(n.fills, w, h, note, n), stroke = paintOf(n.strokes, w, h, note, n);
  if (imagePaint(n)) note("Una figura vectorial tenía una imagen de relleno: quedó sin ella.", n);
  const defs: string[] = [];
  const ref = (p: Paint | null): string => {
    if (!p) return "none";
    if (typeof p === "string") return p;
    const g = p as Gradient;
    if (g.type === "conic") { note("El degradado angular de una figura vectorial se importó como color liso.", n); return g.stops[0].color; }
    const id = `g${defs.length}`;
    const stops = g.stops.map((s) => `<stop offset="${s.offset}" stop-color="${s.color}"/>`).join("");
    const rad = (g.angle * Math.PI) / 180, half = (Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad))) / 2;
    defs.push(g.type === "linear"
      ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${round(w / 2 - Math.cos(rad) * half)}" y1="${round(h / 2 - Math.sin(rad) * half)}" x2="${round(w / 2 + Math.cos(rad) * half)}" y2="${round(h / 2 + Math.sin(rad) * half)}">${stops}</linearGradient>`
      : `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${round(w / 2)}" cy="${round(h / 2)}" r="${round(Math.max(w, h) / 2)}">${stops}</radialGradient>`);
    return `url(#${id})`;
  };
  const paths = (geo: any[], paint: string) => (paint === "none" ? [] : geo.filter((g) => typeof g?.path === "string" && SVG_PATH.test(g.path)).map((g) => `<path d="${g.path}" fill="${paint}" fill-rule="${g.windingRule === "EVENODD" ? "evenodd" : "nonzero"}"/>`));
  const body = [...paths(fills, ref(fill)), ...paths(strokes, ref(stroke))];
  if (!body.length) return null;
  const pad = stroke ? Math.ceil(num(n.strokeWeight, 1) * 2) : 0;
  const [a, b, c, d] = linear(n);
  const corners = [[-pad, -pad], [w + pad, -pad], [w + pad, h + pad], [-pad, h + pad]].map(([x, y]) => [a * x + b * y, c * x + d * y]);
  const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]);
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const vw = Math.max(1, round(Math.max(...xs) - minX)), vh = Math.max(1, round(Math.max(...ys) - minY));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${vw}" height="${vh}" viewBox="${round(minX)} ${round(minY)} ${vw} ${vh}">${defs.length ? `<defs>${defs.join("")}</defs>` : ""}<g transform="matrix(${a} ${c} ${b} ${d} 0 0)">${body.join("")}</g></svg>`;
  // Desplazamiento respecto a la caja del nodo (Figma da la caja sin el margen del borde).
  const inner = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => [a * x + b * y, c * x + d * y]);
  return { src: bytesToDataUrl(new TextEncoder().encode(svg), "image/svg+xml"), dx: round(minX - Math.min(...inner.map((p) => p[0]))), dy: round(minY - Math.min(...inner.map((p) => p[1]))), w: vw, h: vh };
}

const weightOf = (w: unknown): FontWeight => (Math.min(800, Math.max(300, Math.round(num(w, 400) / 100) * 100)) as FontWeight);

function textPatch(n: FigmaNode, note: Note, fonts: Set<string>): Partial<UiNode> {
  const s = n.style ?? {};
  const text = str(n.characters, "", 100_000).replace(/\u2028|\r\n?/g, "\n");
  const fontSize = num(s.fontSize, 16) || 16;
  const family = str(s.fontFamily, "Inter", 120);
  fonts.add(family);
  const lineHeight = num(s.lineHeightPx) > 0 ? round((num(s.lineHeightPx) / fontSize) * 1000) / 1000 : 1.2;
  const fontStack = (f: string) => `"${f.replace(/["\\;]/g, "")}", Inter, system-ui, sans-serif`;
  const out: Partial<UiNode> = {
    text, fontSize, fontFamily: fontStack(family), fontWeight: weightOf(s.fontWeight), lineHeight, letterSpacing: round(num(s.letterSpacing)),
    textAlign: s.textAlignHorizontal === "CENTER" ? "center" : s.textAlignHorizontal === "RIGHT" ? "right" : "left",
  };
  if (s.textAlignHorizontal === "JUSTIFIED") out.justify = "lines";
  if (s.textDecoration === "UNDERLINE") out.underline = true;
  if (s.textDecoration === "STRIKETHROUGH") out.strike = true;
  if (s.textCase === "UPPER") out.caps = "upper";
  else if (s.textCase === "SMALL_CAPS" || s.textCase === "SMALL_CAPS_FORCED") out.caps = "small";
  else if (s.textCase && s.textCase !== "ORIGINAL") note("«Minúsculas» y «Tipo título» no se aplican: queda el texto como se escribió.", n);
  if (num(s.paragraphSpacing) > 0) out.spaceAfter = num(s.paragraphSpacing);
  if (num(s.paragraphIndent) > 0) out.indentFirst = num(s.paragraphIndent);
  if ((s.textAlignVertical === "CENTER" || s.textAlignVertical === "BOTTOM") && s.textAutoResize !== "WIDTH_AND_HEIGHT" && s.textAutoResize !== "HEIGHT") note("La alineación vertical del texto no se importa (queda arriba).", n);
  if (list(n.lineTypes).some((t) => t && t !== "NONE")) note("Las viñetas y numeraciones de listas no se importan.", n);

  const runs: TextRun[] = [];
  const ids = list(n.characterStyleOverrides), table = n.styleOverrideTable ?? {};
  const styleRun = (o: any): Omit<TextRun, "start" | "end"> => {
    const r: Omit<TextRun, "start" | "end"> = {};
    if (o.fontFamily && o.fontFamily !== family) { r.fontFamily = fontStack(str(o.fontFamily, "", 120)); fonts.add(str(o.fontFamily, "", 120)); }
    if (o.fontSize && o.fontSize !== fontSize) r.fontSize = num(o.fontSize);
    if (o.fontWeight && weightOf(o.fontWeight) !== out.fontWeight) r.weight = weightOf(o.fontWeight);
    if (o.italic) r.italic = true;
    if (o.textDecoration === "UNDERLINE") r.underline = true;
    if (o.textDecoration === "STRIKETHROUGH") r.strike = true;
    if (typeof o.letterSpacing === "number" && o.letterSpacing !== s.letterSpacing) r.letterSpacing = round(o.letterSpacing);
    const solid = visiblePaints(o.fills).filter((p) => p.type === "SOLID").pop();
    if (solid) r.color = figmaColor(solid.color, num(solid.opacity, 1));
    return r;
  };
  for (let i = 0; i < Math.min(ids.length, text.length); ) {
    let j = i + 1;
    while (j < ids.length && ids[j] === ids[i]) j++;
    const o = ids[i] ? table[ids[i]] : null;
    const r = { ...(s.italic ? { italic: true } : {}), ...(o ? styleRun(o) : {}) };
    if (Object.keys(r).length) runs.push({ start: i, end: Math.min(j, text.length), ...r });
    i = j;
  }
  // La cursiva del texto entero va como tramo (cubre lo que no tiene estilo propio).
  if (s.italic) { const from = Math.min(ids.length, text.length); if (from < text.length) runs.push({ start: from, end: text.length, italic: true }); }
  if (runs.length) out.runs = runs;
  return out;
}

function autoLayoutOf(n: FigmaNode, note: Note): UiNode["layout"] {
  if (!n.layoutMode || n.layoutMode === "NONE") return null;
  const grid = n.layoutMode === "GRID";
  const align = (v: unknown) => (v === "CENTER" ? "center" : v === "MAX" ? "end" : "start") as "start" | "center" | "end";
  if (n.counterAxisAlignItems === "BASELINE") note("La alineación por línea base se importó como «al inicio».", n);
  if (n.itemReverseZIndex) note("El orden de apilado invertido del auto layout no se aplica.", n);
  return {
    dir: n.layoutMode === "HORIZONTAL" || grid ? "row" : "column",
    gap: grid ? num(n.gridColumnGap) : num(n.itemSpacing),
    padT: num(n.paddingTop), padR: num(n.paddingRight), padB: num(n.paddingBottom), padL: num(n.paddingLeft),
    primary: n.primaryAxisAlignItems === "SPACE_BETWEEN" ? "between" : align(n.primaryAxisAlignItems),
    counter: align(n.counterAxisAlignItems),
    ...(n.layoutWrap === "WRAP" ? { wrap: true, ...(typeof n.counterAxisSpacing === "number" ? { counterGap: n.counterAxisSpacing } : {}) } : {}),
    ...(grid ? { grid: { cols: Math.max(1, Math.round(num(n.gridColumnCount, 1))) }, counterGap: num(n.gridRowGap) } : {}),
  };
}

function gridsOf(n: FigmaNode): LayoutGrid[] {
  return list(n.layoutGrids).slice(0, 8).map((g): LayoutGrid => ({
    id: uid("g"), kind: g.pattern === "ROWS" ? "rows" : g.pattern === "COLUMNS" ? "columns" : "grid",
    count: Math.max(1, Math.min(200, num(g.count, 1))), size: num(g.sectionSize, 8), gutter: num(g.gutterSize), margin: num(g.offset),
    align: g.alignment === "MIN" ? "start" : g.alignment === "MAX" ? "end" : g.alignment === "CENTER" ? "center" : "stretch",
    color: figmaColor(g.color ?? { r: 1, a: 0.1 }), visible: g.visible !== false,
  }));
}

interface Ctx { note: Note; fonts: Set<string>; images: Map<string, Asset>; assets: Map<string, Asset>; used: Set<string> }

/** Propiedades de un nodo de Figma (sin hijos, id ni padre). `parent` null = suelto en la página. */
function convert(ctx: Ctx, n: FigmaNode, parent: FigmaNode | null): UiNode {
  const { note } = ctx;
  const box = boxOf(n), origin = parent ? boxOf(parent) : { x: 0, y: 0, w: 0, h: 0 };
  let x = box.x - origin.x, y = box.y - origin.y, w = box.w, h = box.h;
  const svg = needsSvg(n) ? svgOf(n, note) : null;
  if (turned(n) && !svg) {
    const sw = num(n.size?.x, w), sh = num(n.size?.y, h);
    x += (w - sw) / 2; y += (h - sh) / 2; w = sw; h = sh;
    note("Los giros y reflejos de marcos, textos e imágenes no se aplican.", n);
  }
  const base: Partial<UiNode> = {
    name: str(n.name, "Capa", 200), x: round(x), y: round(y), w: round(w), h: round(h),
    visible: n.visible !== false, locked: !!n.locked, opacity: Math.min(1, Math.max(0, num(n.opacity, 1))),
    constraints: { h: H[n.constraints?.horizontal] ?? "left", v: V[n.constraints?.vertical] ?? "top" },
    fill: null, stroke: null, strokeWidth: 0, effects: effectsOf(n, note),
  };
  if (n.blendMode && n.blendMode !== "NORMAL" && n.blendMode !== "PASS_THROUGH") note("Los modos de fusión no se importan.", n);
  if (n.isMask) note("Las máscaras no se importan: la capa queda visible.", n);

  const sizing = (v: unknown, fallback: boolean) => (v === "HUG" ? "hug" : v === "FILL" ? "fill" : v === "FIXED" ? "fixed" : fallback ? "fill" : "fixed");
  const parentDir = parent?.layoutMode;
  if (parentDir === "HORIZONTAL" || parentDir === "VERTICAL" || parentDir === "GRID" || (n.layoutMode && n.layoutMode !== "NONE")) {
    const row = parentDir === "HORIZONTAL";
    base.sizeW = sizing(n.layoutSizingHorizontal, parentDir && (row ? n.layoutGrow === 1 : n.layoutAlign === "STRETCH"));
    base.sizeH = sizing(n.layoutSizingVertical, parentDir && (row ? n.layoutAlign === "STRETCH" : n.layoutGrow === 1));
  }
  if (parentDir && parentDir !== "NONE" && n.layoutPositioning === "ABSOLUTE") note("La posición absoluta dentro de un auto layout no se conserva: la capa entra en la fila o columna.", n);
  if (parentDir === "GRID" && num(n.gridColumnSpan, 1) > 1) base.colSpan = Math.round(n.gridColumnSpan);
  if ([n.minWidth, n.maxWidth, n.minHeight, n.maxHeight].some((v) => typeof v === "number")) note("Los tamaños mínimos y máximos no se importan.", n);

  if (n.type === "TEXT") {
    const patch = textPatch(n, note, ctx.fonts);
    const resize = n.style?.textAutoResize;
    base.sizeW ??= resize === "WIDTH_AND_HEIGHT" ? "hug" : "fixed";
    base.sizeH ??= resize === "WIDTH_AND_HEIGHT" || resize === "HEIGHT" ? "hug" : "fixed";
    return newUiNode("text", { ...base, ...patch, fill: paintOf(n.fills, w, h, note, n) ?? "#000000" });
  }

  if (svg) {
    const asset = newAsset(svg.src, Math.ceil(svg.w), Math.ceil(svg.h), "image/svg+xml");
    ctx.assets.set(`svg:${n.id}`, asset);
    return newUiNode("image", { ...base, x: round(x + svg.dx), y: round(y + svg.dy), w: svg.w, h: svg.h, assetId: asset.id, fit: "fill" });
  }

  const stroke = paintOf(n.strokes, w, h, note, n);
  if (stroke) {
    base.stroke = stroke; base.strokeWidth = num(n.strokeWeight, 1);
    if (list(n.strokeDashes).length) note("Los bordes discontinuos se importan continuos.", n);
    if (n.individualStrokeWeights) note("Los bordes con grosor distinto por lado quedan con un solo grosor.", n);
  }
  const radii = list(n.rectangleCornerRadii);
  if (radii.length === 4 && radii.some((r) => r !== radii[0])) base.corners = radii.map((r) => Math.max(0, num(r))) as [number, number, number, number];
  base.radius = Math.max(0, num(n.cornerRadius, num(radii[0])));

  const image = imagePaint(n);
  const asset = image && ctx.images.get(image.imageRef);
  if (image && !asset) note("No se pudo descargar una imagen de relleno.", n);
  if (image && image.scaleMode === "TILE") note("Las imágenes en mosaico se importan como «cubrir».", n);
  if (image?.filters && Object.values(image.filters).some((v) => v)) note("Los ajustes de color de las imágenes no se aplican.", n);
  const fit: UiNode["fit"] = image?.scaleMode === "FIT" ? "contain" : image?.scaleMode === "STRETCH" ? "fill" : "cover";

  if (CONTAINERS.has(n.type)) {
    const layout = autoLayoutOf(n, note);
    if (n.layoutMode === "HORIZONTAL" || n.layoutMode === "VERTICAL") {
      // Archivos sin `layoutSizing*`: el ajuste al contenido se deduce de los ejes del auto layout.
      const row = n.layoutMode === "HORIZONTAL";
      if (!n.layoutSizingHorizontal && base.sizeW !== "fill" && (row ? n.primaryAxisSizingMode : n.counterAxisSizingMode) !== "FIXED") base.sizeW = "hug";
      if (!n.layoutSizingVertical && base.sizeH !== "fill" && (row ? n.counterAxisSizingMode : n.primaryAxisSizingMode) !== "FIXED") base.sizeH = "hug";
    }
    return newUiNode("frame", { ...base, fill: paintOf(n.fills ?? n.background, w, h, note, n), layout, clip: !!n.clipsContent, grids: gridsOf(n) });
  }

  if (image && asset) {
    ctx.used.add(image.imageRef);
    if (n.type === "ELLIPSE") base.radius = Math.min(w, h) / 2;
    return newUiNode("image", { ...base, assetId: asset.id, fit });
  }
  if (n.type === "ELLIPSE") return newUiNode("ellipse", { ...base, fill: paintOf(n.fills, w, h, note, n) });
  return newUiNode("rect", { ...base, fill: paintOf(n.fills, w, h, note, n) ?? (image ? "#d9d9e3" : null) });
}

const SKIPPED: Record<string, string> = {
  SLICE: "Los recortes de exportación (slices) se omiten.", CONNECTOR: "Los conectores de FigJam se omiten.", STICKY: "Las notas adhesivas de FigJam se omiten.",
  TABLE: "Las tablas de FigJam se omiten.", EMBED: "Los contenidos incrustados se omiten.", LINK_UNFURL: "Las vistas previas de enlaces se omiten.",
  WIDGET: "Los widgets se omiten.", MEDIA: "Los videos y GIF colocados se omiten.",
};

/** Último tramo del id: el nodo del componente del que sale un hijo de instancia (`I1:2;3:4` → `3:4`). */
const sourceId = (id: unknown) => String(id).split(";").pop()!.replace(/^I/, "");

const COMPARED = OVERRIDABLE.filter((k) => k !== "w" && k !== "h" && k !== "assetId");
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function importFigma(ui: UiData, file: FigmaFile, images: Map<string, Asset> = new Map()): FigmaImport {
  const doc = file.document;
  const canvases = list(doc?.children).filter((c) => c?.type === "CANVAS");
  if (!canvases.length) throw new Error("La respuesta de Figma no trae ninguna página.");

  const notices = new Map<string, FigmaNotice>();
  const seen = new Set<string>();
  const note: Note = (text, node) => {
    const e = notices.get(text) ?? { text, count: 0, examples: [] };
    const key = `${text}|${node?.id ?? ""}`;
    if (!seen.has(key)) {
      seen.add(key); e.count++;
      const name = str(node?.name, "", 80);
      if (name && e.examples.length < 3 && !e.examples.includes(name)) e.examples.push(name);
    }
    notices.set(text, e);
  };
  const ctx: Ctx = { note, fonts: new Set(), images, assets: new Map(), used: new Set() };

  const nodes: UiData["nodes"] = { ...ui.nodes };
  const components: UiData["components"] = { ...ui.components };
  const componentSets: UiData["componentSets"] = { ...ui.componentSets };
  const styles = { ...ui.styles, colors: { ...ui.styles.colors }, texts: { ...ui.styles.texts }, effects: { ...ui.styles.effects } };
  const counts = { pages: 0, layers: 0, components: 0, instances: 0, styles: 0, images: 0 };

  // Ids propuestos y componentes del archivo, antes de traducir: una instancia puede ir antes que su componente.
  const ids = new Map<string, string>();
  const masters = new Map<string, FigmaNode>();
  const compIds = new Map<string, string>();
  const index = (n: FigmaNode, d: number) => {
    if (!n || d > MAX_DEPTH) return;
    ids.set(n.id, uid("n"));
    if (n.type === "COMPONENT") { masters.set(n.id, n); compIds.set(n.id, uid("comp")); }
    for (const c of list(n.children)) index(c, d + 1);
  };
  for (const c of canvases) for (const n of list(c.children)) index(n, 0);

  const styleIds = new Map<string, string>();
  const linkStyles = (n: FigmaNode, out: UiNode) => {
    for (const [field, ref] of Object.entries<any>(n.styles ?? {})) {
      const meta = file.styles?.[ref];
      if (!meta) continue;
      const slot = field.replace(/s$/, "") as "fill" | "stroke" | "text" | "effect";
      const name = str(meta.name, "Estilo", 120);
      let id = styleIds.get(`${slot === "stroke" ? "fill" : slot}:${ref}`);
      if ((slot === "fill" || slot === "stroke") && meta.styleType === "FILL") {
        const value = slot === "fill" ? out.fill : out.stroke;
        if (!value) continue;
        if (!id) { id = uid("cs"); styles.colors[id] = { id, name, value }; styleIds.set(`fill:${ref}`, id); counts.styles++; }
      } else if (slot === "text" && out.type === "text") {
        if (!id) { id = uid("ts"); styles.texts[id] = { id, name, fontFamily: out.fontFamily, fontSize: out.fontSize, fontWeight: out.fontWeight, lineHeight: out.lineHeight, letterSpacing: out.letterSpacing }; styleIds.set(`text:${ref}`, id); counts.styles++; }
      } else if (slot === "effect") {
        if (!out.effects.length) continue;
        if (!id) { id = uid("es"); styles.effects[id] = { id, name, effects: out.effects }; styleIds.set(`effect:${ref}`, id); counts.styles++; }
      } else continue;
      out.styles = { ...out.styles, [slot]: id };
    }
  };

  /** Sobrescrituras de una instancia respecto a su componente; null si la estructura no coincide. */
  const diff = (inst: FigmaNode, master: FigmaNode): UiNode["overrides"] | null => {
    const out: Record<string, Record<string, unknown>> = {};
    const compare = (i: FigmaNode, m: FigmaNode, iParent: FigmaNode | null, mParent: FigmaNode | null, key: string, root: boolean) => {
      const a = convert(ctx, i, iParent), b = convert(ctx, m, mParent);
      if (a.type !== b.type) return false;
      linkStyles(i, a); linkStyles(m, b);
      const patch: Record<string, unknown> = {};
      for (const k of COMPARED) {
        if (root && (k === "name" || k === "visible" || k === "opacity" || k === "sizeW" || k === "sizeH")) continue;
        if (!same(a[k], b[k])) patch[k] = a[k] ?? (k === "runs" ? [] : null);
      }
      // Imágenes distintas (los SVG de figuras se regeneran en cada lectura: se comparan por su contenido).
      if (a.type === "image" && a.assetId !== b.assetId) {
        const src = (id: string | null) => [...ctx.assets.values(), ...images.values()].find((s) => s.id === id)?.src;
        if (src(a.assetId) !== src(b.assetId)) patch.assetId = a.assetId;
      }
      if (Object.keys(patch).length) out[key] = patch;
      return true;
    };
    const walk = (i: FigmaNode, m: FigmaNode, prefix: string): boolean => {
      const ic = list(i.children), mc = list(m.children);
      if (ic.length !== mc.length) return false;
      for (let k = 0; k < ic.length; k++) {
        const a = ic[k], b = mc[k], src = sourceId(b.id), our = ids.get(src) ?? ids.get(b.id);
        if (sourceId(a.id) !== src || !our || a.type !== b.type) return false;
        if (a.type === "INSTANCE" && a.componentId !== b.componentId) return false;
        if (!compare(a, b, i, m, prefix + our, false)) return false;
        if (!walk(a, b, a.type === "INSTANCE" ? `${prefix}${our}/` : prefix)) return false;
      }
      return true;
    };
    if (!compare(inst, master, null, null, ids.get(master.id)!, true)) return null;
    return walk(inst, master, "") ? (out as UiNode["overrides"]) : null;
  };

  const build = (n: FigmaNode, parent: FigmaNode | null, parentId: string | null, depth: number): string | null => {
    if (!n || depth > MAX_DEPTH) { if (n) note("Hay capas anidadas demasiado hondo que se omitieron.", n); return null; }
    if (!CONTAINERS.has(n.type) && !SHAPES.has(n.type) && n.type !== "TEXT") {
      note(SKIPPED[n.type] ?? "Hay capas de un tipo que no se reconoce y se omitieron.", n);
      return null;
    }
    const id = ids.get(n.id) ?? uid("n");
    const out = { ...convert(ctx, n, parent), id, parentId };
    linkStyles(n, out);
    if (list(n.interactions).length || n.transitionNodeID) note("Las interacciones de prototipo no se importan.", n);
    if (n.boundVariables && Object.keys(n.boundVariables).length) note("Las variables no se importan: queda el valor que tenían.", n);
    nodes[id] = out;
    counts.layers++;

    if (n.type === "INSTANCE") {
      const master = masters.get(n.componentId);
      const overrides = master ? diff(n, master) : null;
      if (master && overrides) {
        nodes[id] = { ...out, type: "instance", instanceOf: compIds.get(master.id)!, overrides, layout: null, fill: null, stroke: null, effects: [], styles: {}, grids: [] };
        counts.instances++;
        return id;
      }
      note(master ? "Una instancia que cambia la estructura de su componente se importó como marco suelto." : "Los componentes de otra biblioteca se importan como marcos sueltos.", n);
    }

    const children: string[] = [];
    // Un marco con imagen de fondo: la imagen entra como primera capa (salvo con auto layout, que la movería).
    const image = CONTAINERS.has(n.type) ? imagePaint(n) : null;
    const asset = image && images.get(image.imageRef);
    if (image && asset) {
      if (out.layout) note("La imagen de fondo de un marco con auto layout no se importa.", n);
      else {
        const bg = newUiNode("image", { name: "Fondo", parentId: id, w: out.w, h: out.h, assetId: asset.id, fit: image.scaleMode === "FIT" ? "contain" : "cover", constraints: { h: "leftright", v: "topbottom" }, radius: out.radius });
        nodes[bg.id] = bg; children.push(bg.id); ctx.used.add(image.imageRef); counts.layers++;
      }
    }
    for (const c of list(n.children)) { const k = build(c, n, id, depth + 1); if (k) children.push(k); }
    nodes[id] = { ...nodes[id], children };

    if (n.type === "COMPONENT") {
      const cid = compIds.get(n.id)!;
      const isVariant = parent?.type === "COMPONENT_SET";
      const variant: Record<string, string> = {};
      if (isVariant) for (const part of str(n.name).split(",")) { const i = part.indexOf("="); if (i > 0) variant[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
      const name = str(isVariant ? parent!.name : n.name, "Componente", 200);
      components[cid] = { id: cid, name, rootId: id, ...(isVariant ? { setId: `set_${ids.get(parent!.id)}`, variant } : {}) };
      nodes[id] = { ...nodes[id], componentId: cid };
      counts.components++;
      if (isVariant) {
        const sid = `set_${ids.get(parent!.id)}`;
        const set = componentSets[sid] ?? { id: sid, name, props: {} };
        const props = { ...set.props };
        for (const [k, v] of Object.entries(variant)) props[k] = props[k]?.includes(v) ? props[k] : [...(props[k] ?? []), v];
        componentSets[sid] = { ...set, props };
      }
    }
    return id;
  };

  const empty = ui.pages.every((p) => !p.roots.length);
  const pages = empty ? [] : [...ui.pages];
  let first = "";
  for (const canvas of canvases) {
    const roots: string[] = [];
    for (const n of list(canvas.children)) { const id = build(n, null, null, 0); if (id) roots.push(id); }
    const page = { id: uid("page"), name: str(canvas.name, "Página", 120), roots };
    pages.push(page); first ||= page.id; counts.pages++;
  }
  // Solo viajan los assets que quedaron en uso (las instancias descartan sus copias).
  const referenced = new Set<string>();
  for (const n of Object.values(nodes)) {
    if (n.assetId) referenced.add(n.assetId);
    for (const o of Object.values(n.overrides)) if (o.assetId) referenced.add(o.assetId);
  }
  const assets = [...ctx.assets.values(), ...images.values()].filter((a) => referenced.has(a.id));
  counts.images = [...images.values()].filter((a) => referenced.has(a.id)).length;

  return {
    ui: { ...ui, pages, nodes, components, componentSets, styles }, assets, pageId: first, counts,
    notices: [...notices.values()].sort((a, b) => b.count - a.count), fonts: [...ctx.fonts].sort(),
  };
}
