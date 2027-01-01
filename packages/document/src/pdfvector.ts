import { activeWarp } from "./textwarp";
import { isRich } from "./textruns";
/**
 * PDF vectorial de una mesa de trabajo (una página). Trazados y formas salen como curvas reales (rellenos sólidos,
 * degradados lineales y radiales, bordes con guiones, remates y uniones, opacidad y mezcla). Lo que no es vector
 * (texto, imágenes, capas con máscara, recorte o estilos) se rasteriza por capa y se incrusta como imagen con transparencia.
 * Hecho a mano, sin dependencias; la compresión se inyecta. No es PDF/X.
 */
import { hasFx } from "./layerfx";
import { applyInks, inkFor } from "./inks";
import { CROP_MARK, pdfText, pdfXmp } from "./pdfx";
import { layerStrokeOutline } from "./width";
import { groupOf, groupIsPlain } from "./groups";
import { ellipsePath, rectPath, type Box } from "./path";
import { colorAlpha, gradientGeometry, hasStopAlpha, isGradient, isMesh, meshQuads, paintFallbackColor } from "./vector";
import { parseColor } from "./svg";
import type { BlendMode, Gradient, MeshPaint, Layer, Paint, PathLayer, StudioDocument, Subpath, TextLayer } from "./types";
import type { TTFont } from "./truetype";

export interface RasterPiece { x: number; y: number; width: number; height: number; rgba: Uint8ClampedArray; pxW: number; pxH: number }
export interface PdfVectorOptions {
  /** Mesa de trabajo a exportar; sin ella, el lienzo entero. */
  artboardId?: string;
  /** Varias páginas: cada una con su mesa y, si hace falta, su propio documento (capas de la página más las de su página maestra). Sustituye a `artboardId`. */
  pages?: { artboardId: string; doc?: StudioDocument }[];
  deflate(data: Uint8Array): Promise<Uint8Array>;
  /** Dibuja una capa sola (con sus efectos y máscara) en coordenadas del documento. */
  rasterize(layer: Layer): Promise<RasterPiece | null>;
  /** Tipografía (TrueType) de una capa de texto, para incrustarla y dejar el texto como texto real. Sin ella, o si devuelve null, el texto se rasteriza. */
  fontFor?(layer: TextLayer): Promise<TTFont | null>;
  /** Líneas y medidas del texto tal como lo dibuja la app (ajuste de línea, anchos, interlineado y línea base en px). */
  textLayout?(layer: TextLayer): { lines: string[]; widths: number[]; lh: number; sp: number; width: number; baseline: number };
  title?: string;
  now?: Date;
  /** Salida en CMYK para imprenta (ADR 0107). Sin esto, el PDF es RGB como siempre. */
  cmyk?: PdfCmykVector;
}
export interface PdfCmykVector {
  /** RGB (3 bytes por píxel) → CMYK (4 bytes, 255 = tinta completa), con el perfil o la aproximación. */
  convert(rgb: Uint8Array): Uint8Array;
  /** Perfil ICC CMYK: con él y con `print` el PDF sale como PDF/X-4. */
  icc?: Uint8Array;
  profileName?: string;
  /** Página para imprenta: sangrado (px del documento), marcas de corte y, para rellenar el sangrado, el dibujo plano con el borde prolongado. */
  print?: { bleedPx: number; marks: boolean; bleedImage?: { cmyk: Uint8Array; width: number; height: number } };
  /** Todo lo que hay hasta esta capa (incluida) va en una sola imagen: capas de ajuste, recortes y grupos con mezcla. */
  flatten?: { upTo: number; piece: RasterPiece };
}
export interface PdfVectorResult { bytes: Uint8Array; vectorLayers: number; rasterLayers: number; /** capas de texto como texto real */ textLayers?: number; notes: string[] }

/** Puntos de PDF por píxel de pantalla (96 px = 1 pulgada = 72 pt). */
export const PT_PER_PX = 0.75;
const enc = new TextEncoder();
const n = (v: number) => String(Math.round(v * 1000) / 1000);
const BM: Record<BlendMode, string> = {
  normal: "Normal", multiply: "Multiply", screen: "Screen", overlay: "Overlay", darken: "Darken", lighten: "Lighten",
  "color-dodge": "ColorDodge", "color-burn": "ColorBurn", "hard-light": "HardLight", "soft-light": "SoftLight",
  difference: "Difference", exclusion: "Exclusion", hue: "Hue", saturation: "Saturation", color: "Color", luminosity: "Luminosity",
};

export function rgbOf(c: string): [number, number, number] {
  const h = (parseColor(c) ?? "#000000").replace("#", "");
  const f = h.length === 3 ? h.split("").map((x) => x + x).join("") : h.slice(0, 6).padEnd(6, "0");
  return [parseInt(f.slice(0, 2), 16) / 255, parseInt(f.slice(2, 4), 16) / 255, parseInt(f.slice(4, 6), 16) / 255];
}
const rg = (c: string) => rgbOf(c).map(n).join(" ");
const hex2 = (v: number) => Math.round(v).toString(16).padStart(2, "0");

/** Operadores de PDF para dibujar los subtrazados (sin pintar). */
export function pathOps(subs: Subpath[], dx = 0, dy = 0): string {
  let s = "";
  for (const sp of subs) {
    const nodes = sp.nodes; if (!nodes.length) continue;
    s += `${n(nodes[0].x + dx)} ${n(nodes[0].y + dy)} m `;
    const seg = (a: Subpath["nodes"][number], b: Subpath["nodes"][number]) => {
      if (!a.outX && !a.outY && !b.inX && !b.inY) return `${n(b.x + dx)} ${n(b.y + dy)} l `;
      return `${n(a.x + a.outX + dx)} ${n(a.y + a.outY + dy)} ${n(b.x + b.inX + dx)} ${n(b.y + b.inY + dy)} ${n(b.x + dx)} ${n(b.y + dy)} c `;
    };
    for (let i = 1; i < nodes.length; i++) s += seg(nodes[i - 1], nodes[i]);
    if (sp.closed && nodes.length > 1) {
      const last = nodes[nodes.length - 1], first = nodes[0];
      if (last.outX || last.outY || first.inX || first.inY) s += seg(last, first);
      s += "h ";
    }
  }
  return s;
}

function boundsOfSubs(subs: Subpath[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const sp of subs) for (const a of sp.nodes) for (const [px, py] of [[a.x, a.y], [a.x + a.outX, a.y + a.outY], [a.x + a.inX, a.y + a.inY]]) { x0 = Math.min(x0, px); y0 = Math.min(y0, py); x1 = Math.max(x1, px); y1 = Math.max(y1, py); }
  return x0 === Infinity ? { x: 0, y: 0, width: 1, height: 1 } : { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };
}

interface VectorItem { subs: Subpath[]; fill: Paint | null; stroke: Paint | null; strokeWidth: number; dash: number[]; cap: PathLayer["cap"]; join: PathLayer["join"]; miter: number; evenodd: boolean; /** contorno del trazo de ancho variable: se rellena con el color del borde */ outline?: Subpath[] }

/** Trazado equivalente de una capa vectorial (en coordenadas del documento), o null si no es vectorial pura. */
export function vectorItem(l: Layer): VectorItem | null {
  if (l.mask || l.clip || hasFx(l)) return null;
  if (l.repeater) return null; // el repetidor se rasteriza
  // Cónico o borde con paradas transparentes: el PDF no los dibuja como vector sin perder la transparencia.
  if ((l.kind === "path" || l.kind === "shape") && ((typeof l.fill === "object" && l.fill?.type === "conic" && hasStopAlpha(l.fill)) || hasStopAlpha(l.stroke))) return null;
  if (l.kind === "path" && l.brush) return null; // el pincel de arte se rasteriza
  if (l.kind === "path") {
    const move = (subs: Subpath[]) => subs.map((s) => ({ closed: s.closed, nodes: s.nodes.map((a) => ({ ...a, x: a.x + l.x, y: a.y + l.y })) }));
    const variable = layerStrokeOutline(l);
    return { subs: move(l.subpaths), fill: l.fill, stroke: l.stroke, strokeWidth: l.strokeWidth, dash: l.dash, cap: l.cap, join: l.join, miter: l.miterLimit, evenodd: l.fillRule === "evenodd" , ...(variable ? { outline: move(variable) } : {}) };
  }
  if (l.kind === "shape") {
    const x = l.x + Math.min(0, l.width), y = l.y + Math.min(0, l.height), w = Math.abs(l.width), h = Math.abs(l.height);
    const base = { stroke: l.stroke, strokeWidth: l.strokeWidth, dash: [] as number[], join: "miter" as const, miter: 4, evenodd: false };
    if (l.shape === "line") return { ...base, subs: [{ closed: false, nodes: [{ x: l.x, y: l.y, inX: 0, inY: 0, outX: 0, outY: 0 }, { x: l.x + l.width, y: l.y + l.height, inX: 0, inY: 0, outX: 0, outY: 0 }] }], fill: null, cap: "round" };
    const subs = (l.shape === "ellipse" ? ellipsePath(w, h) : rectPath(w, h, Math.min(l.radius, w / 2, h / 2))).map((s) => ({ closed: s.closed, nodes: s.nodes.map((a) => ({ ...a, x: a.x + x, y: a.y + y })) }));
    return { ...base, subs, fill: l.fill, cap: "round" };
  }
  return null;
}

/** Función de un degradado (tramos exponenciales cosidos): `value` da los componentes de cada parada. */
function gradientFunction(g: Gradient, value: (color: string) => string = (c) => rg(colorAlpha(c).color)): string {
  const stops = [...g.stops].sort((a, b) => a.offset - b.offset);
  if (stops.length === 1) stops.push({ ...stops[0], offset: 1 });
  const fns: string[] = [], bounds: number[] = [];
  // Fuera de la primera y la última parada el color se mantiene (igual que en el lienzo).
  if (stops[0].offset > 0) stops.unshift({ ...stops[0], offset: 0 });
  if (stops[stops.length - 1].offset < 1) stops.push({ ...stops[stops.length - 1], offset: 1 });
  for (let i = 0; i < stops.length - 1; i++) {
    fns.push(`<< /FunctionType 2 /Domain [0 1] /C0 [${value(stops[i].color)}] /C1 [${value(stops[i + 1].color)}] /N 1 >>`);
    if (i > 0) bounds.push(Math.min(1, Math.max(0, stops[i].offset)));
  }
  if (fns.length === 1) return fns[0];
  const enc2 = fns.map(() => "0 1").join(" ");
  return `<< /FunctionType 3 /Domain [0 1] /Functions [${fns.join(" ")}] /Bounds [${bounds.map(n).join(" ")}] /Encode [${enc2}] >>`;
}

export async function encodePdfVector(doc0: StudioDocument, o: PdfVectorOptions): Promise<PdfVectorResult> {
  const parts: Uint8Array[] = []; const offsets: number[] = []; let pos = 0; let next = 3; // 1 catálogo, 2 páginas
  const push = (b: Uint8Array | string) => { const u = typeof b === "string" ? enc.encode(b) : b; parts.push(u); pos += u.length; };
  const objs: { id: number; dict: string; stream?: Uint8Array }[] = [];
  const add = (dict: string, stream?: Uint8Array): number => { const id = next++; objs.push({ id, dict, stream }); return id; };
  const notes: string[] = [];
  let vectorLayers = 0, rasterLayers = 0, textLayers = 0;
  const hex4 = (v: number) => v.toString(16).padStart(4, "0");
  const pageIds: number[] = [];
  const cm = o.cmyk;
  const note = (m: string) => { if (!notes.includes(m)) notes.push(m); };
  // Color → componentes CMYK: la tinta apuntada si la hay; si no, la conversión.
  const converted = new Map<string, number[]>();
  const convertHex = (hex: string): number[] => {
    let v = converted.get(hex);
    if (!v) { v = Array.from(cm!.convert(Uint8Array.from(rgbOf(hex), (x) => Math.round(x * 255))), (x) => x / 255); converted.set(hex, v); }
    return v;
  };
  const hexOf = (c: string) => "#" + rgbOf(c).map((v) => hex2(v * 255)).join("");
  const comps = (c: string): string => {
    if (!cm) return rg(c);
    const ink = inkFor(doc0.print, hexOf(c));
    return (ink ? [ink.c, ink.m, ink.y, ink.k].map((v) => v / 100) : convertHex(hexOf(c))).map(n).join(" ");
  };
  const spots = new Map<string, { name: string; id: number }>();
  /** Operador de color de relleno o de borde. Las tintas planas van como `Separation` con su equivalente CMYK. */
  const paintOp = (c: string, stroke: boolean): string => {
    if (!cm) return `${rg(c)} ${stroke ? "RG" : "rg"}`;
    const ink = inkFor(doc0.print, hexOf(c));
    if (!ink?.spot) return `${comps(c)} ${stroke ? "K" : "k"}`;
    let s = spots.get(ink.spot);
    if (!s) {
      const safe = Array.from(enc.encode(ink.spot), (b) => (b > 32 && b < 127 && !"#()<>[]{}/%".includes(String.fromCharCode(b)) ? String.fromCharCode(b) : `#${hex2(b)}`)).join("");
      const id = add(`[/Separation /${safe} /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [${[ink.c, ink.m, ink.y, ink.k].map((v) => n(v / 100)).join(" ")}] /N 1 >>]`);
      s = { name: `/CS${spots.size + 1}`, id }; spots.set(ink.spot, s);
    }
    return stroke ? `${s.name} CS 1 SCN` : `${s.name} cs 1 scn`;
  };
  /** Imagen con transparencia: datos de color (RGB o CMYK) y alfa aparte. `black`: es texto o forma rasterizada. */
  const addImage = async (piece: RasterPiece, black: boolean): Promise<number> => {
    const px = piece.pxW * piece.pxH; const rgb = new Uint8Array(px * 3), a = new Uint8Array(px);
    for (let i = 0; i < px; i++) { rgb[i * 3] = piece.rgba[i * 4]; rgb[i * 3 + 1] = piece.rgba[i * 4 + 1]; rgb[i * 3 + 2] = piece.rgba[i * 4 + 2]; a[i] = piece.rgba[i * 4 + 3]; }
    const color = cm ? applyInks(cm.convert(rgb), piece.rgba, doc0.print, { black, tolerance: black ? 2 : 0 }) : rgb;
    if (cm && Object.values(doc0.print?.inks ?? {}).some((i) => i.spot)) note("En las imágenes, las tintas planas salen con su equivalente en cuatricromía.");
    const maskId = add(`/Type /XObject /Subtype /Image /Width ${piece.pxW} /Height ${piece.pxH} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`, await o.deflate(a));
    return add(`/Type /XObject /Subtype /Image /Width ${piece.pxW} /Height ${piece.pxH} /ColorSpace /${cm ? "DeviceCMYK" : "DeviceRGB"} /BitsPerComponent 8 /SMask ${maskId} 0 R /Filter /FlateDecode`, await o.deflate(color));
  };

  const buildPage = async (doc: StudioDocument, abId: string | undefined) => {
  const ab = abId ? doc.artboards.find((a) => a.id === abId) : undefined;
  const box = ab ?? { x: 0, y: 0, width: doc.width, height: doc.height };
  const print = cm?.print;
  const k = doc.setup?.dpi ? 72 / doc.setup.dpi : print ? 72 / 300 : PT_PER_PX;
  const TW = box.width * k, TH = box.height * k; // tamaño final
  const bleed = print ? Math.max(0, print.bleedPx) * k : 0;
  const S = print ? bleed + (print.marks ? CROP_MARK.gap + CROP_MARK.len + CROP_MARK.pad : 0) : 0; // margen de la página
  const PW = TW + 2 * S, PH = TH + 2 * S;
  const gstates = new Map<string, string>(); const xobjects: string[] = []; const shadings: string[] = [];
  const gs = (opacity: number, blend: BlendMode): string | null => {
    if (opacity >= 1 && blend === "normal") return null;
    const key = `${n(opacity)}|${blend}`;
    if (!gstates.has(key)) gstates.set(key, `/GS${gstates.size + 1}`);
    return gstates.get(key)!;
  };
  const fonts = new Map<TTFont, { name: string; id: number; used: Map<number, number> }>();
  let c = "";
  const bPx = bleed / k;
  if (print && bleed > 0) {
    // Primero el borde prolongado, solo fuera del tamaño final; lo que de verdad sobresale se dibuja encima.
    const img = print.bleedImage;
    if (img) {
      const id = add(`/Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceCMYK /BitsPerComponent 8 /Filter /FlateDecode`, await o.deflate(img.cmyk));
      xobjects.push(`/Im${id} ${id} 0 R`);
      c += `q ${n(S - bleed)} ${n(S - bleed)} ${n(TW + 2 * bleed)} ${n(TH + 2 * bleed)} re ${n(S)} ${n(S)} ${n(TW)} ${n(TH)} re W* n ${n(TW + 2 * bleed)} 0 0 ${n(TH + 2 * bleed)} ${n(S - bleed)} ${n(S - bleed)} cm /Im${id} Do Q\n`;
    }
  }
  // recorte al sangrado (con marcas, el dibujo no puede invadirlas)
  if (print) c += `q ${n(S - bleed)} ${n(S - bleed)} ${n(TW + 2 * bleed)} ${n(TH + 2 * bleed)} re W n\n`;
  c += `${n(k)} 0 0 ${n(-k)} ${n(S - box.x * k)} ${n(S + (box.y + box.height) * k)} cm\n`;
  // el fondo llega al sangrado solo si no hay borde prolongado (que ya lo incluye y no se debe tapar)
  const grow = print?.bleedImage ? 0 : bPx;
  if (doc.background) c += `q ${paintOp(doc.background, false)} ${n(box.x - grow)} ${n(box.y - grow)} ${n(box.width + 2 * grow)} ${n(box.height + 2 * grow)} re f Q\n`;

  const effective = (l: Layer): { visible: boolean; opacity: number } => {
    let opacity = l.opacity, visible = l.visible;
    if (l.groupId) { const g = groupOf(doc, l.groupId); if (!g.visible) visible = false; opacity *= g.opacity; if (!groupIsPlain(g) && g.blendMode !== "normal") notes.push(`El modo de mezcla del grupo «${g.name}» no se aplica en el PDF.`); }
    return { visible, opacity };
  };

  const softMasks: string[] = [];
  const paintShading = (g: Gradient, subs: Subpath[], evenodd: boolean) => {
    const geo = gradientGeometry(g, boundsOfSubs(subs));
    const shading = (space: string, fn: string) => "cx" in geo
      ? add(`<< /ShadingType 3 /ColorSpace /${space} /Coords [${n(geo.cx)} ${n(geo.cy)} 0 ${n(geo.cx)} ${n(geo.cy)} ${n((geo as { r: number }).r)}] /Function ${fn} /Extend [true true] >>`)
      : add(`<< /ShadingType 2 /ColorSpace /${space} /Coords [${n(geo.x1)} ${n(geo.y1)} ${n(geo.x2)} ${n(geo.y2)}] /Function ${fn} /Extend [true true] >>`);
    if (cm && g.stops.some((s) => inkFor(doc0.print, hexOf(colorAlpha(s.color).color))?.spot)) note("En los degradados, las tintas planas salen con su equivalente en cuatricromía.");
    const id = shading(cm ? "DeviceCMYK" : "DeviceRGB", gradientFunction(g, (x) => comps(colorAlpha(x).color)));
    shadings.push(`/Sh${id} ${id} 0 R`);
    let mask = "";
    if (hasStopAlpha(g)) {
      // Máscara suave: el mismo degradado en grises (blanco = opaco) recorta la transparencia de cada parada.
      const gray = shading("DeviceGray", gradientFunction(g, (c) => n(colorAlpha(c).alpha)));
      const form = add(`<< /Type /XObject /Subtype /Form /BBox [${n(box.x)} ${n(box.y)} ${n(box.x + box.width)} ${n(box.y + box.height)}] /Group << /S /Transparency /CS /DeviceGray >> /Resources << /Shading << /Sh${gray} ${gray} 0 R >> >> /Length ${`/Sh${gray} sh`.length} >>\nstream\n/Sh${gray} sh\nendstream`);
      const name = `/GM${softMasks.length + 1}`;
      softMasks.push(`${name} << /Type /ExtGState /SMask << /Type /Mask /S /Luminosity /G ${form} 0 R >> >>`);
      mask = `${name} gs `;
    }
    return `q ${pathOps(subs)}${evenodd ? "W*" : "W"} n ${mask}/Sh${id} sh Q\n`;
  };
  // La malla va como cuadriláteros de color liso recortados a la forma (sin transparencia por punto).
  const paintMesh = (m: MeshPaint, subs: Subpath[], evenodd: boolean) => {
    const b = boundsOfSubs(subs);
    const quads = meshQuads(m).map(({ pts, rgba }) => {
      const color = comps(`#${rgba.slice(0, 3).map(hex2).join("")}`);
      return `${color} ${cm ? "k" : "rg"} ${color} ${cm ? "K" : "RG"} ${pts.map((q, i) => `${n(b.x + q.x * b.width)} ${n(b.y + q.y * b.height)} ${i ? "l" : "m"}`).join(" ")} h B`;
    }).join("\n");
    return `q ${pathOps(subs)}${evenodd ? "W*" : "W"} n 0.7 w\n${quads}\nQ\n`;
  };
  const solid = (p: Paint | null): string | null => (p == null ? null : typeof p !== "string" && p.type === "pattern" ? paintFallbackColor(p) : isMesh(p) ? paintFallbackColor(p) : isGradient(p) ? p.stops[Math.floor(p.stops.length / 2)]?.color ?? "#000000" : p);

  const flatDone = cm?.flatten;
  if (flatDone) {
    const piece = flatDone.piece; const id = await addImage(piece, false); rasterLayers++;
    xobjects.push(`/Im${id} ${id} 0 R`);
    c += `q ${n(piece.width)} 0 0 ${n(-piece.height)} ${n(piece.x)} ${n(piece.y + piece.height)} cm /Im${id} Do Q\n`;
  }

  for (const [index, l] of doc.layers.entries()) {
    if (flatDone && index <= flatDone.upTo) continue;
    const { visible, opacity } = effective(l);
    if (!visible) continue;
    const g = gs(opacity, l.blendMode);
    const v0 = vectorItem(l);
    // El PDF no admite motivos ni degradado cónico: salen con un color sólido (se avisa).
    const flat = (p: Paint | null): string | Gradient | MeshPaint | null => {
      if (p && typeof p !== "string" && (p.type === "pattern" || p.type === "conic")) { const m = `El ${p.type === "pattern" ? "motivo" : "degradado cónico"} de «${l.name}» sale con un color sólido en el PDF.`; if (!notes.includes(m)) notes.push(m); return paintFallbackColor(p); }
      return p as string | Gradient | MeshPaint | null;
    };
    const v = v0 ? { ...v0, fill: flat(v0.fill), stroke: flat(v0.stroke) } : v0;
    if (v && v.subs.length) {
      vectorLayers++;
      c += `q ${g ? `${g} gs ` : ""}\n`;
      const hasStroke = !v.outline && !!v.stroke && v.strokeWidth > 0;
      if (isGradient(v.fill)) c += paintShading(v.fill, v.subs, v.evenodd);
      if (isMesh(v.fill)) c += paintMesh(v.fill, v.subs, v.evenodd);
      const solidFill = isGradient(v.fill) || isMesh(v.fill) ? null : v.fill;
      if (solidFill) c += `${paintOp(solidFill, false)}\n`;
      if (hasStroke) {
        if (isGradient(v.stroke) || isMesh(v.stroke)) notes.push(`El borde con degradado de «${l.name}» sale con un color sólido.`);
        c += `${paintOp(solid(v.stroke)!, true)} ${n(v.strokeWidth)} w ${{ butt: 0, round: 1, square: 2 }[v.cap]} J ${{ miter: 0, round: 1, bevel: 2 }[v.join]} j ${n(v.miter)} M ${v.dash.length ? `[${v.dash.map(n).join(" ")}] 0 d` : "[] 0 d"}\n`;
      }
      const ops = pathOps(v.subs);
      if (solidFill && hasStroke) c += `${ops}${v.evenodd ? "B*" : "B"}\n`;
      else if (solidFill) c += `${ops}${v.evenodd ? "f*" : "f"}\n`;
      else if (hasStroke) c += `${ops}S\n`;
      if (v.outline && v.stroke) {
        if (isGradient(v.stroke)) c += paintShading(v.stroke, v.outline, false);
        else {
          if (isMesh(v.stroke)) notes.push(`El borde con malla de «${l.name}» sale con un color sólido.`);
          c += `${paintOp(solid(v.stroke)!, false)}\n${pathOps(v.outline)}f\n`;
        }
      }
      c += "Q\n";
      continue;
    }
    // Texto real: se incrusta la tipografía y el texto queda seleccionable y escalable.
    if (l.kind === "text" && !l.pathId && !activeWarp(l) && !isRich(l) && (l.antialias ?? "smooth") === "smooth" && o.fontFor && o.textLayout && !l.mask && !l.clip && !hasFx(l)) {
      const font = await o.fontFor(l);
      if (font && font.embeddable) {
        const lay = o.textLayout(l);
        const cps = lay.lines.map((t) => [...t].map((ch) => ch.codePointAt(0)!));
        if (cps.every((line) => line.every((cp) => font.glyphFor(cp) > 0))) {
          let f = fonts.get(font);
          if (!f) { f = { name: `F${fonts.size + 1}`, id: next++, used: new Map() }; fonts.set(font, f); }
          c += `q ${g ? `${g} gs ` : ""}${paintOp(l.color, false)}\n`;
          if (l.rotation) {
            const ex = Math.max(1, ...lay.widths), cx = l.x + (lay.width || ex) / 2, cy = l.y + (lay.lh * lay.lines.length) / 2, a = (l.rotation * Math.PI) / 180;
            c += `1 0 0 1 ${n(cx)} ${n(cy)} cm ${n(Math.cos(a))} ${n(Math.sin(a))} ${n(-Math.sin(a))} ${n(Math.cos(a))} 0 0 cm 1 0 0 1 ${n(-cx)} ${n(-cy)} cm\n`;
          }
          lay.lines.forEach((t, i) => {
            if (!t) return;
            const off = l.align === "center" ? (lay.width - lay.widths[i]) / 2 : l.align === "right" ? lay.width - lay.widths[i] : 0;
            const y = l.y + i * lay.lh;
            let h = "";
            for (const cp of cps[i]) { const gid = font.glyphFor(cp); f!.used.set(gid, cp); h += hex4(gid); }
            c += `BT /${f.name} ${n(l.fontSize)} Tf ${n(lay.sp)} Tc 1 0 0 -1 ${n(l.x + off)} ${n(y + lay.baseline)} Tm <${h}> Tj ET\n`;
            if (l.underline) c += `${n(l.x + off)} ${n(y + l.fontSize * 1.02)} ${n(Math.max(1, lay.widths[i] - lay.sp))} ${n(Math.max(1, l.fontSize / 15))} re f\n`;
          });
          c += "Q\n"; textLayers++; continue;
        }
      }
    }
    // No vectorial: se rasteriza la capa sola.
    const piece = await o.rasterize(l);
    if (!piece || piece.pxW < 1 || piece.pxH < 1) continue;
    rasterLayers++;
    const imgId = await addImage(piece, l.kind === "text" || l.kind === "shape" || l.kind === "path");
    xobjects.push(`/Im${imgId} ${imgId} 0 R`);
    c += `q ${g ? `${g} gs ` : ""}${n(piece.width)} 0 0 ${n(-piece.height)} ${n(piece.x)} ${n(piece.y + piece.height)} cm /Im${imgId} Do Q\n`;
  }

  const fontRes: string[] = [];
  for (const [font, f] of fonts) {
    const file = add(`/Length1 ${font.bytes.length} /Filter /FlateDecode`, await o.deflate(font.bytes));
    const bn = `${String.fromCharCode(65 + (f.id % 26))}ESTUD+${font.postScriptName}`.slice(0, 60);
    const sc = 1000 / font.unitsPerEm;
    const desc = add(`<< /Type /FontDescriptor /FontName /${bn} /Flags 4 /FontBBox [${font.bbox.map((v) => Math.round(v * sc)).join(" ")}] /ItalicAngle ${n(font.italicAngle)} /Ascent ${Math.round(font.ascender * sc)} /Descent ${Math.round(font.descender * sc)} /CapHeight ${Math.round(font.capHeight * sc)} /StemV 80 /FontFile2 ${file} 0 R >>`);
    const gids = [...f.used.keys()].sort((a, b) => a - b);
    const widths = gids.map((gid) => `${gid} [${Math.round(font.advance(gid) * sc)}]`).join(" ");
    const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${bn} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap /Identity /DW 0 /W [${widths}] >>`);
    const u16 = (cp: number) => cp > 0xffff ? hex4(0xd800 + ((cp - 0x10000) >> 10)) + hex4(0xdc00 + ((cp - 0x10000) & 0x3ff)) : hex4(cp);
    let cm = "/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n";
    for (let i = 0; i < gids.length; i += 100) { const chunk = gids.slice(i, i + 100); cm += `${chunk.length} beginbfchar\n${chunk.map((gid) => `<${hex4(gid)}> <${u16(f.used.get(gid)!)}>`).join("\n")}\nendbfchar\n`; }
    cm += "endcmap CMapName currentdict /CMap defineresource pop end end";
    const tu = add("/Filter /FlateDecode", await o.deflate(enc.encode(cm)));
    // el objeto reservado al reservar la fuente es el Type0
    objs.push({ id: f.id, dict: `<< /Type /Font /Subtype /Type0 /BaseFont /${bn} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${tu} 0 R >>` });
    fontRes.push(`/${f.name} ${f.id} 0 R`);
  }
  if (print) {
    c += "Q\n";
    if (print.marks) {
      // marcas en negro de registro (todas las tintas), fuera del sangrado; en coordenadas de página
      const off = bleed + CROP_MARK.gap, L = CROP_MARK.len, lines: string[] = [];
      for (const [cx, sx] of [[S, -1], [S + TW, 1]] as const) for (const [cy, sy] of [[S, -1], [S + TH, 1]] as const) {
        lines.push(`${n(cx + sx * off)} ${n(cy)} m ${n(cx + sx * (off + L))} ${n(cy)} l S`);
        lines.push(`${n(cx)} ${n(cy + sy * off)} m ${n(cx)} ${n(cy + sy * (off + L))} l S`);
      }
      c += `q 1 1 1 1 K 0.25 w ${lines.join(" ")} Q\n`;
    }
  }
  const content = await o.deflate(enc.encode(c));
  const gsDict = [...gstates].map(([k, name]) => { const [op, bl] = k.split("|"); return `${name} << /Type /ExtGState /ca ${op} /CA ${op} /BM /${BM[bl as BlendMode]} >>`; }).join(" ");
  const contentId = add("/Filter /FlateDecode", content);
  const pid = add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(PW)} ${n(PH)}]${print ? ` /TrimBox [${n(S)} ${n(S)} ${n(S + TW)} ${n(S + TH)}] /BleedBox [${n(S - bleed)} ${n(S - bleed)} ${n(S + TW + bleed)} ${n(S + TH + bleed)}]` : ""}${cm ? " /Group << /S /Transparency /CS /DeviceCMYK >>" : ""} /Resources << ${spots.size ? `/ColorSpace << ${[...spots.values()].map((s) => `${s.name} ${s.id} 0 R`).join(" ")} >> ` : ""}/ExtGState << ${[gsDict, ...softMasks].join(" ")} >> /XObject << ${xobjects.join(" ")} >> /Shading << ${shadings.join(" ")} >> /Font << ${fontRes.join(" ")} >> >> /Contents ${contentId} 0 R >>`);
  pageIds.push(pid);
  };

  const pagesIn = o.pages?.length ? o.pages : [{ artboardId: o.artboardId as string, doc: undefined }];
  for (const p of pagesIn) await buildPage(p.doc ?? doc0, p.artboardId);
  const doc = doc0;
  const now = o.now ?? new Date();
  const p2 = (v: number) => String(v).padStart(2, "0");
  const date = `(D:${now.getUTCFullYear()}${p2(now.getUTCMonth() + 1)}${p2(now.getUTCDate())}${p2(now.getUTCHours())}${p2(now.getUTCMinutes())}${p2(now.getUTCSeconds())}Z)`;
  const title = (o.title || doc.name || "Sin título").replace(/[^\x20-\x7e]/g, "?").replace(/[\\()]/g, "\\$&");
  // PDF/X-4: intención de salida con el perfil, metadatos XMP y Trapped. Sin perfil no se declara.
  const x4 = !!cm?.print && !!cm.icc?.length;
  let catalog = "<< /Type /Catalog /Pages 2 0 R >>";
  if (x4) {
    const iccId = add("/N 4 /Alternate /DeviceCMYK /Filter /FlateDecode", await o.deflate(cm!.icc!));
    const cond = pdfText(cm!.profileName || "Perfil CMYK");
    const intent = add(`<< /Type /OutputIntent /S /GTS_PDFX /OutputConditionIdentifier ${cond} /OutputCondition ${cond} /Info ${cond} /RegistryName (http://www.color.org) /DestOutputProfile ${iccId} 0 R >>`);
    const meta = add("/Type /Metadata /Subtype /XML", pdfXmp(o.title || doc.name || "Sin título", now, true));
    catalog = `<< /Type /Catalog /Pages 2 0 R /Metadata ${meta} 0 R /OutputIntents [${intent} 0 R] >>`;
  }
  const infoId = add(`<< /Title (${title}) /Producer (Estudio Creativo) /Creator (Estudio Creativo) /CreationDate ${date}${x4 ? ` /ModDate ${date} /Trapped /False /GTS_PDFXVersion (PDF/X-4)` : ""} >>`);

  const write = (id: number, dict: string, stream?: Uint8Array) => {
    offsets[id] = pos; push(`${id} 0 obj\n`);
    if (stream) { push(`<< ${dict} /Length ${stream.length} >>\nstream\n`); push(stream); push("\nendstream\nendobj\n"); } else push(`${dict}\nendobj\n`);
  };
  push(x4 ? "%PDF-1.6\n%\xE2\xE3\xCF\xD3\n" : "%PDF-1.5\n%\xE2\xE3\xCF\xD3\n");
  write(1, catalog);
  write(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);
  for (const ob of objs) write(ob.id, ob.dict, ob.stream);
  const xref = pos, total = next;
  let t = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) t += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  const fileId = x4 ? Array.from(crypto.getRandomValues(new Uint8Array(16)), hex2).join("") : "";
  t += `trailer\n<< /Size ${total} /Root 1 0 R /Info ${infoId} 0 R${x4 ? ` /ID [<${fileId}> <${fileId}>]` : ""} >>\nstartxref\n${xref}\n%%EOF\n`;
  push(t);
  const out = new Uint8Array(pos); let off = 0; for (const p of parts) { out.set(p, off); off += p.length; }
  return { bytes: out, vectorLayers, rasterLayers, textLayers, notes: [...new Set(notes)] };
}
