/**
 * PDF / AI → capas editables. Recorre la lista de órdenes de dibujo de una página (pdf.js) y la convierte en
 * trazados, textos e imágenes. Es puro: las imágenes y las fuentes se piden por fuera.
 */
import type { Anchor, BlendMode, Layer, PathLayer, Subpath, TextLayer } from "./types";
import { newPathLayer } from "./vector";
import { newTextLayer } from "./document";

export type Matrix = [number, number, number, number, number, number];
export interface PdfImage { ref: unknown; x: number; y: number; width: number; height: number; rotation: number; opacity: number }
/** Lo que sale de una página, en orden de dibujo. `width` de un texto = avance que tenía en el PDF. */
export type PdfItem = { kind: "layer"; layer: Layer; width?: number } | { kind: "image"; image: PdfImage };
export interface PdfPageResult { items: PdfItem[]; skipped: Set<"recorte" | "degradado" | "patron" | "mascara"> }
export interface PdfSource {
  fnArray: ArrayLike<number>;
  argsArray: any[];
  /** Códigos de `pdfjs.OPS`. */
  OPS: Record<string, number>;
  /** De coordenadas del PDF a píxeles de la mesa (el `viewport.transform`). */
  transform: Matrix;
  fontName?: (ref: string) => string | undefined;
}

const mul = (m: Matrix, n: ArrayLike<number>): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m: Matrix, x: number, y: number) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;

const hex = (args: any[]): string => {
  if (typeof args[0] === "string") return args[0];
  return "#" + args.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
};

const BLEND: Record<string, BlendMode> = { multiply: "multiply", screen: "screen", overlay: "overlay", darken: "darken", lighten: "lighten", "color-dodge": "color-dodge", "color-burn": "color-burn", "hard-light": "hard-light", "soft-light": "soft-light", difference: "difference", exclusion: "exclusion", hue: "hue", saturation: "saturation", color: "color", luminosity: "luminosity" };

/** Órdenes de un trazado de pdf.js: 0 mover, 1 recta, 2 curva, 3 cuadrática, 4 cerrar. */
export function pdfSubpaths(data: ArrayLike<number>, m: Matrix): Subpath[] {
  const out: Subpath[] = [];
  let nodes: Anchor[] = [];
  const flush = (closed: boolean) => {
    // Un cierre que repite el primer punto sobra: se funde con él conservando su tirador de entrada.
    if (closed && nodes.length > 1) {
      const a = nodes[0], z = nodes[nodes.length - 1];
      if (Math.hypot(a.x - z.x, a.y - z.y) < 0.01) { a.inX = z.inX; a.inY = z.inY; nodes.pop(); }
    }
    if (nodes.length > 1) out.push({ closed, nodes });
    nodes = [];
  };
  const node = (x: number, y: number): Anchor => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 });
  let start = { x: 0, y: 0 };
  const current = () => { if (!nodes.length) nodes.push(node(start.x, start.y)); return nodes[nodes.length - 1]; };
  for (let i = 0; i < data.length;) {
    const op = data[i++];
    if (op === 0) { flush(false); start = apply(m, data[i++], data[i++]); nodes.push(node(start.x, start.y)); }
    else if (op === 1) { current(); const p = apply(m, data[i++], data[i++]); nodes.push(node(p.x, p.y)); }
    else if (op === 2) {
      const a = current();
      const c1 = apply(m, data[i++], data[i++]), c2 = apply(m, data[i++], data[i++]), p = apply(m, data[i++], data[i++]);
      a.outX = c1.x - a.x; a.outY = c1.y - a.y;
      nodes.push({ x: p.x, y: p.y, inX: c2.x - p.x, inY: c2.y - p.y, outX: 0, outY: 0 });
    } else if (op === 3) {
      const a = current();
      const c = apply(m, data[i++], data[i++]), p = apply(m, data[i++], data[i++]);
      a.outX = ((c.x - a.x) * 2) / 3; a.outY = ((c.y - a.y) * 2) / 3;
      nodes.push({ x: p.x, y: p.y, inX: ((c.x - p.x) * 2) / 3, inY: ((c.y - p.y) * 2) / 3, outX: 0, outY: 0 });
    } else if (op === 4) flush(true);
    else break;
  }
  flush(false);
  return out;
}

/** Pone el origen de la capa en la esquina de sus nodos. */
function atOrigin(subpaths: Subpath[]) {
  let x = Infinity, y = Infinity;
  for (const s of subpaths) for (const n of s.nodes) { x = Math.min(x, n.x); y = Math.min(y, n.y); }
  x = Math.round(x * 100) / 100; y = Math.round(y * 100) / 100;
  return { x, y, subpaths: subpaths.map((s) => ({ closed: s.closed, nodes: s.nodes.map((n) => ({ ...n, x: n.x - x, y: n.y - y })) })) };
}

/** Familia, negrita y cursiva a partir del nombre PostScript («ABCDEF+Helvetica-BoldOblique»). */
export function pdfFont(name: string | undefined) {
  const clean = (name ?? "").replace(/^[A-Z]{6}\+/, "");
  const family = clean.split(/[-,]/)[0].replace(/(PSMT|PS|MT)$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/["\\]/g, "").trim();
  const mono = /courier|mono|consol/i.test(clean), serif = !/sans/i.test(clean) && /times|serif|roman|georgia|garamond|minion|book/i.test(clean);
  const generic = mono ? "monospace" : serif ? "serif" : "sans-serif";
  return { fontFamily: family ? `'${family}', ${generic}` : generic, bold: /bold|black|heavy/i.test(clean), italic: /italic|oblique/i.test(clean) };
}

interface State {
  ctm: Matrix; fill: string | null; stroke: string | null; fillAlpha: number; strokeAlpha: number; groupAlpha: number; blend: BlendMode;
  lineWidth: number; cap: PathLayer["cap"]; join: PathLayer["join"]; miter: number; dash: number[];
  font: string; size: number; leading: number; charSpacing: number; wordSpacing: number; hScale: number; rise: number; textMode: number;
  textMatrix: Matrix; x: number; y: number; lineX: number; lineY: number;
}

export function pdfPageToLayers(src: PdfSource): PdfPageResult {
  const { OPS } = src;
  const name: Record<number, string> = {};
  for (const [k, v] of Object.entries(OPS)) name[v] = k;
  const items: PdfItem[] = [];
  const skipped: PdfPageResult["skipped"] = new Set();
  let s: State = {
    ctm: src.transform, fill: "#000000", stroke: "#000000", fillAlpha: 1, strokeAlpha: 1, groupAlpha: 1, blend: "normal",
    lineWidth: 1, cap: "butt", join: "miter", miter: 10, dash: [],
    font: "", size: 0, leading: 0, charSpacing: 0, wordSpacing: 0, hScale: 1, rise: 0, textMode: 0,
    textMatrix: [1, 0, 0, 1, 0, 0], x: 0, y: 0, lineX: 0, lineY: 0,
  };
  const stack: State[] = [];
  const push = () => stack.push({ ...s });
  const pop = () => { const p = stack.pop(); if (p) s = p; };
  /** Último texto añadido, para unir los pedazos de una misma línea. */
  let last: { item: { layer: TextLayer; width: number }; endX: number; endY: number; size: number } | null = null;

  const path = (paint: string, data: ArrayLike<number> | null | undefined) => {
    if (!data || paint === "endPath") return;
    const fills = /fill/i.test(paint), strokes = /stroke/i.test(paint);
    const closes = /^close/.test(paint);
    let subpaths = pdfSubpaths(data, s.ctm);
    if (closes) subpaths = subpaths.map((p) => ({ ...p, closed: true }));
    if (!subpaths.length) return;
    const k = scaleOf(s.ctm);
    const fill = fills ? s.fill : null, stroke = strokes ? s.stroke : null;
    if (!fill && !stroke) return;
    const make = (f: string | null, st: string | null, alpha: number) => {
      const o = atOrigin(subpaths);
      const layer = newPathLayer({
        ...o, fill: f, stroke: st, name: "Trazado", opacity: alpha * s.groupAlpha, blendMode: s.blend,
        strokeWidth: st ? Math.round(Math.max(0.5, s.lineWidth * k) * 100) / 100 : 0, cap: s.cap, join: s.join, miterLimit: s.miter,
        dash: st ? s.dash.map((d) => d * k) : [], fillRule: /eo/i.test(paint) ? "evenodd" : "nonzero",
      });
      items.push({ kind: "layer", layer });
    };
    last = null;
    if (fill && stroke && s.fillAlpha !== s.strokeAlpha) { make(fill, null, s.fillAlpha); make(null, stroke, s.strokeAlpha); }
    else make(fill, stroke, fill ? s.fillAlpha : s.strokeAlpha);
  };

  const showText = (glyphs: any[]) => {
    const size = s.size, hs = s.hScale;
    let text = "", advance = 0;
    for (const g of glyphs) {
      if (typeof g === "number") { const d = (-g * size) / 1000; advance += d; if (d > size * 0.18 && text && !text.endsWith(" ")) text += " "; continue; }
      if (!g) continue;
      text += g.unicode ?? "";
      advance += (g.width * size) / 1000 + s.charSpacing + (g.isSpace ? s.wordSpacing : 0);
    }
    const tm = mul(mul(s.ctm, s.textMatrix), [1, 0, 0, 1, s.x, s.y + s.rise]);
    s.x += advance * hs;
    const mode = s.textMode & 3;
    const color = mode === 1 ? s.stroke : s.fill;
    if (mode === 3 || !color || !text.trim()) return;
    const ux = Math.hypot(tm[0], tm[1]) || 1, fontSize = Math.hypot(tm[2], tm[3]) * Math.abs(size);
    if (fontSize < 0.5) return;
    const angle = Math.atan2(tm[1], tm[0]), cos = Math.cos(angle), sin = Math.sin(angle);
    const width = Math.abs(advance) * hs * ux;
    const bx = tm[4], by = tm[5], end = { x: bx + cos * width, y: by + sin * width };
    const font = pdfFont(src.fontName?.(s.font) ?? s.font);
    const rotation = Math.round((angle * 180) / Math.PI * 100) / 100;
    const opacity = (mode === 1 ? s.strokeAlpha : s.fillAlpha) * s.groupAlpha;
    if (last) {
      const l = last.item.layer;
      const dx = bx - last.endX, dy = by - last.endY, along = dx * cos + dy * sin, across = -dx * sin + dy * cos;
      if (Math.abs(across) < fontSize * 0.1 && along > -fontSize * 0.3 && along < fontSize * 0.6 && Math.abs(last.size - fontSize) < 0.1
        && l.color === color && l.fontFamily === font.fontFamily && l.bold === font.bold && l.italic === font.italic && (l.rotation ?? 0) === rotation && l.opacity === opacity) {
        l.text += (along > fontSize * 0.15 && !l.text.endsWith(" ") && !text.startsWith(" ") ? " " : "") + text;
        l.name = l.text.slice(0, 40);
        const before = last.item.width;
        last.item.width = before + Math.max(0, along) + width;
        // El centro de giro se mueve con el ancho: la esquina se recalcula desde el inicio de la línea.
        const grow = last.item.width - before;
        l.x += ((cos - 1) * grow) / 2; l.y += (sin * grow) / 2;
        last.endX = end.x; last.endY = end.y;
        return;
      }
    }
    // La capa gira alrededor de su centro: se busca la esquina que deja la línea base en su sitio.
    const cx = bx + (cos * width) / 2 + sin * fontSize * 0.2, cy = by + (sin * width) / 2 - cos * fontSize * 0.2;
    const layer = newTextLayer({
      x: cx - width / 2, y: cy - fontSize * 0.6, text, name: text.slice(0, 40), fontSize: Math.round(fontSize * 100) / 100, ...font, color, opacity, blendMode: s.blend,
      ...(rotation ? { rotation } : {}),
    });
    const item = { kind: "layer" as const, layer, width };
    items.push(item);
    last = { item, endX: end.x, endY: end.y, size: fontSize };
  };

  const image = (ref: unknown) => {
    const tl = apply(s.ctm, 0, 1), tr = apply(s.ctm, 1, 1), bl = apply(s.ctm, 0, 0);
    const width = Math.hypot(tr.x - tl.x, tr.y - tl.y), height = Math.hypot(bl.x - tl.x, bl.y - tl.y);
    const angle = Math.atan2(tr.y - tl.y, tr.x - tl.x);
    const cx = (tr.x + bl.x) / 2, cy = (tr.y + bl.y) / 2;
    last = null;
    items.push({ kind: "image", image: { ref, x: cx - width / 2, y: cy - height / 2, width, height, rotation: Math.round((angle * 180) / Math.PI * 100) / 100, opacity: s.fillAlpha * s.groupAlpha } });
  };

  for (let i = 0; i < src.fnArray.length; i++) {
    const op = name[src.fnArray[i]], a = src.argsArray[i] ?? [];
    switch (op) {
      case "save": push(); break;
      case "restore": pop(); break;
      case "transform": s.ctm = mul(s.ctm, a); break;
      case "paintFormXObjectBegin": push(); if (a[0]) s.ctm = mul(s.ctm, a[0]); break;
      case "paintFormXObjectEnd": pop(); break;
      case "beginGroup": push(); s.groupAlpha *= s.fillAlpha; s.fillAlpha = 1; s.strokeAlpha = 1; break;
      case "endGroup": pop(); break;
      case "setLineWidth": s.lineWidth = a[0]; break;
      case "setLineCap": s.cap = (["butt", "round", "square"] as const)[a[0]] ?? "butt"; break;
      case "setLineJoin": s.join = (["miter", "round", "bevel"] as const)[a[0]] ?? "miter"; break;
      case "setMiterLimit": s.miter = a[0]; break;
      case "setDash": s.dash = [...(a[0] ?? [])]; break;
      case "setGState":
        for (const [key, value] of a[0] ?? []) {
          if (key === "ca") s.fillAlpha = value;
          else if (key === "CA") s.strokeAlpha = value;
          else if (key === "LW") s.lineWidth = value;
          else if (key === "BM") s.blend = BLEND[String(value).toLowerCase()] ?? "normal";
          else if (key === "Font") { s.font = value[0]; s.size = value[1]; }
        }
        break;
      case "setFillRGBColor": s.fill = hex(a); break;
      case "setStrokeRGBColor": s.stroke = hex(a); break;
      case "setFillColorN": s.fill = "#808080"; skipped.add("patron"); break;
      case "setStrokeColorN": s.stroke = "#808080"; skipped.add("patron"); break;
      case "setFillTransparent": s.fill = null; break;
      case "setStrokeTransparent": s.stroke = null; break;
      case "constructPath": path(name[a[0]] ?? "", a[1]?.[0]); break;
      case "clip": case "eoClip": skipped.add("recorte"); break;
      case "shadingFill": skipped.add("degradado"); break;
      case "beginText": s.textMatrix = [1, 0, 0, 1, 0, 0]; s.x = s.y = s.lineX = s.lineY = 0; break;
      case "setFont": s.font = a[0]; s.size = a[1]; break;
      case "setTextMatrix": { const m = a.length === 6 ? a : a[0]; s.textMatrix = [m[0], m[1], m[2], m[3], m[4], m[5]]; s.x = s.y = s.lineX = s.lineY = 0; break; }
      case "moveText": s.x = s.lineX += a[0]; s.y = s.lineY += a[1]; break;
      case "setLeading": s.leading = -a[0]; break;
      case "setLeadingMoveText": s.leading = a[1]; s.x = s.lineX += a[0]; s.y = s.lineY += a[1]; break;
      case "nextLine": s.x = s.lineX; s.y = s.lineY += s.leading; break;
      case "setCharSpacing": s.charSpacing = a[0]; break;
      case "setWordSpacing": s.wordSpacing = a[0]; break;
      case "setHScale": s.hScale = a[0] / 100; break;
      case "setTextRise": s.rise = a[0]; break;
      case "setTextRenderingMode": s.textMode = a[0]; break;
      case "showText": case "showSpacedText": showText(a[0]); break;
      case "paintImageXObject": image(a[0]); break;
      case "paintInlineImageXObject": image(a[0]); break;
      case "paintImageMaskXObject": case "paintImageMaskXObjectGroup": case "paintSolidColorImageMask": skipped.add("mascara"); break;
    }
  }
  return { items, skipped };
}
