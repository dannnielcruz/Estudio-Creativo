/**
 * Convierte una capa de texto en un trazado editable: toma los contornos del archivo de la tipografía y los coloca
 * donde el lienzo dibuja cada letra. El texto original se conserva oculto.
 */
import { setFont } from "./canvasFont";
import { activeWarp, textWarpFunction, warpSubpaths, baseStyle, isRich, type RunSegment, parsePathData, transformSubpaths, newPathLayer, rectPath, extractFace, type FullStyle, type Subpath, type TextLayer, type PathLayer } from "@estudio/document";
import opentype from "opentype.js";
import inter400 from "@fontsource/inter/files/inter-latin-400-normal.woff?url";
import inter400i from "@fontsource/inter/files/inter-latin-400-italic.woff?url";
import inter700 from "@fontsource/inter/files/inter-latin-700-normal.woff?url";
import inter700i from "@fontsource/inter/files/inter-latin-700-italic.woff?url";
import ext400 from "@fontsource/inter/files/inter-latin-ext-400-normal.woff?url";
import ext400i from "@fontsource/inter/files/inter-latin-ext-400-italic.woff?url";
import ext700 from "@fontsource/inter/files/inter-latin-ext-700-normal.woff?url";
import ext700i from "@fontsource/inter/files/inter-latin-ext-700-italic.woff?url";
import { primaryFamily } from "./pdfFonts";
import { storedFont } from "./projectFonts";
import { runningInTauri } from "./platform";
import { applyRunFont, pathGlyphs, runAscent, textCenter, textMetrics, textRows } from "./render";

/** La Inter que trae la app (la fuente del sistema suele venir en un formato que no deja leer los contornos). */
const INTER = [[inter400, ext400], [inter400i, ext400i], [inter700, ext700], [inter700i, ext700i]];

export class TextToPathError extends Error {}

/**
 * Las capas piden «Inter», pero la que trae la app se llama «Inter Variable»: sin Inter instalada en el equipo, el lienzo
 * dibuja una letra de respaldo y el trazado (que sí usa Inter) no puede verse igual.
 */
export function canvasSubstitutesInter(l: TextLayer): boolean {
  const styles = [baseStyle(l), ...(isRich(l) ? textRows(l).flatMap((r) => r.segments.map((s) => s.style)) : [])];
  if (!styles.some((s) => /^inter$/i.test(primaryFamily(s.fontFamily) ?? ""))) return false;
  const ctx = document.createElement("canvas").getContext("2d")!;
  const width = (font: string) => (setFont(ctx, `100px ${font}`), ctx.measureText("Hamburgefonstiv 0123").width);
  return ["monospace", "serif"].every((generic) => width(`Inter, ${generic}`) === width(generic));
}

const parse = async (bytes: ArrayBuffer) => opentype.parse(bytes);
const fromUrl = async (url: string) => parse(await (await fetch(url)).arrayBuffer());

/** Fuentes donde buscar cada letra, en orden. */
async function faces(l: Pick<FullStyle, "fontFamily" | "bold" | "italic">): Promise<opentype.Font[]> {
  const family = primaryFamily(l.fontFamily) ?? "Inter";
  if (/^inter( variable)?$/i.test(family)) return Promise.all(INTER[(l.bold ? 2 : 0) + (l.italic ? 1 : 0)].map(fromUrl));
  const style = [l.bold && "negrita", l.italic && "cursiva"].filter(Boolean).join(" ");
  const missing = () => new TextToPathError(`No encontré el archivo de «${family}»${style ? ` (${style})` : ""} en este equipo, así que el texto no se puede convertir sin cambiar de forma.`);
  // La del equipo; si no la tiene, la que viajó dentro del proyecto.
  const bytes = (await installed(family, l.bold, l.italic)) ?? (await storedFont({ family, bold: l.bold, italic: l.italic }))?.bytes;
  if (!bytes) throw missing();
  try { return [await parse(bytes.slice().buffer)]; } catch { throw missing(); }
}

async function installed(family: string, bold: boolean, italic: boolean): Promise<Uint8Array | null> {
  try {
    if (runningInTauri()) {
      const { invoke } = await import("@tauri-apps/api/core");
      const all = new Uint8Array(await invoke<ArrayBuffer>("font_file", { family, bold, italic }));
      // De una colección `.ttc` se saca solo la cara pedida.
      return extractFace(all.subarray(4), new DataView(all.buffer, all.byteOffset, 4).getUint32(0, true));
    }
    const query = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string; style: string; blob(): Promise<Blob> }[]> }).queryLocalFonts;
    const hit = (await query?.call(window))?.find((f) => f.family.toLowerCase() === family.toLowerCase() && /bold|negrita/i.test(f.style) === bold && /italic|oblique|cursiva/i.test(f.style) === italic);
    return hit ? new Uint8Array(await (await hit.blob()).arrayBuffer()) : null;
  } catch { return null; }
}

interface Placed { ch: string; x: number; y: number; angle: number; style: FullStyle; size: number; sx: number; sy: number; /** Posición de la letra contando los saltos de línea (máquina de escribir). */ at?: number }
interface Underline { color: string; subs: Subpath[] }

const bar = (x: number, y: number, w: number, h: number): Subpath[] => rectPath(w, h, 0).map((s) => ({ ...s, nodes: s.nodes.map((n) => ({ ...n, x: n.x + x, y: n.y + y })) }));

/** Dónde cae cada letra (origen en la línea base), los subrayados y los tachados, con las mismas medidas que el lienzo. */
function layout(l: TextLayer): { glyphs: Placed[]; underlines: Underline[] } {
  const ctx = document.createElement("canvas").getContext("2d")!;
  const plain = (style: FullStyle) => ({ style, size: style.fontSize, sx: 1, sy: 1 });
  if (l.pathId) {
    const g = pathGlyphs(l);
    // Sobre un trazado, el lienzo centra cada letra en su punto.
    if (g) return {
      underlines: [],
      glyphs: (g.glyphs as (typeof g.glyphs[number] & { seg?: RunSegment })[]).map((q) => {
        const seg = q.seg ?? plain(baseStyle(l)), shift = q.seg?.shift ?? 0;
        applyRunFont(ctx, seg.style, seg.size);
        const a = (q.angle * Math.PI) / 180, half = (ctx.measureText(q.ch).width * seg.sx) / 2;
        return { ch: q.ch, x: q.x - Math.cos(a) * half - Math.sin(a) * shift, y: q.y - Math.sin(a) * half + Math.cos(a) * shift, angle: q.angle, style: seg.style, size: seg.size, sx: seg.sx, sy: seg.sy };
      }),
    };
  }
  const m = textMetrics(l);
  // Sin ajustes las líneas salen de `textMetrics`; si no, de los mismos tramos que dibuja el lienzo.
  const rows = isRich(l)
    ? textRows(l)
    : m.lines.map((t, i) => ({
      x: l.align === "center" ? (m.width - m.widths[i]) / 2 : l.align === "right" ? m.width - m.widths[i] : 0, baseline: i * m.lh + runAscent(baseStyle(l)),
      segments: [{ ...plain(baseStyle(l)), text: t, x: 0, width: m.widths[i], shift: 0 }],
    }));
  const glyphs: Placed[] = [], underlines: Underline[] = [];
  let at = 0;
  for (const [n, row] of rows.entries()) {
    if (n) at++;
    for (const s of row.segments) {
      const x0 = l.x + row.x + s.x, y = l.y + row.baseline + s.shift, sp = s.style.letterSpacing + s.style.kern;
      applyRunFont(ctx, s.style, s.size);
      let x = 0, prefix = "";
      for (const ch of s.text) {
        glyphs.push({ ch, x: x0 + (sp ? x : ctx.measureText(prefix).width) * s.sx, y, angle: 0, style: s.style, size: s.size, sx: s.sx, sy: s.sy, at: at++ });
        x += ctx.measureText(ch).width + sp;
        prefix += ch;
      }
      if (!s.text) continue;
      const length = s.width - sp * s.sx, thickness = Math.max(1, s.size / 15) * s.sy;
      if (s.style.underline) underlines.push({ color: s.style.color, subs: bar(x0, y + (s.size * 1.02 - runAscent({ ...s.style, fontSize: s.size })) * s.sy, length, thickness) });
      if (s.style.strike) underlines.push({ color: s.style.color, subs: bar(x0, y - s.size * 0.28 * s.sy, length, thickness) });
    }
  }
  return { glyphs, underlines };
}

/** Trazados equivalentes al texto (uno por color), con la misma caja, mezcla, máscara y estilos. */
export async function textToPathLayers(l: TextLayer): Promise<PathLayer[]> {
  return (await outline(l, false)).layers.map((o) => o.layer);
}

/** Un trazado por letra con su posición en el texto (-1 = subrayados), para escribirlas una a una. */
export async function textToGlyphLayers(l: TextLayer): Promise<{ layers: { layer: PathLayer; index: number }[]; total: number }> {
  return outline(l, true);
}

async function outline(l: TextLayer, perGlyph: boolean): Promise<{ layers: { layer: PathLayer; index: number }[]; total: number }> {
  const { glyphs, underlines } = layout(l);
  const loaded = new Map<string, Promise<opentype.Font[]>>();
  const byColor = new Map<string, Subpath[]>();
  const each: { color: string; subs: Subpath[]; index: number }[] = [];
  const add = (color: string, subs: Subpath[], index = -1) => {
    if (perGlyph) each.push({ color, subs, index });
    else byColor.set(color, [...(byColor.get(color) ?? []), ...subs]);
  };
  for (const u of underlines) add(u.color, u.subs);
  let total = 0;
  for (const [i, g] of glyphs.entries()) {
    // Sobre un trazado las letras no llevan salto de línea: cuenta su orden.
    const index = g.at ?? i;
    total = Math.max(total, index + 1);
    if (!g.ch.trim()) continue;
    const bold = g.style.weight ? g.style.weight >= 600 : g.style.bold;
    const key = `${g.style.fontFamily}|${bold}|${g.style.italic}`;
    let fonts = loaded.get(key);
    if (!fonts) loaded.set(key, (fonts = faces({ ...g.style, bold })));
    const font = (await fonts).find((f) => f.charToGlyphIndex(g.ch) > 0);
    if (!font) throw new TextToPathError(`La tipografía no tiene contornos para «${g.ch}», así que el texto no se convirtió.`);
    let part = parsePathData(font.charToGlyph(g.ch).getPath(0, 0, g.size).toPathData(3));
    part = transformSubpaths(part, [g.sx, 0, 0, g.sy, g.x, g.y]);
    if (g.angle) part = rotated(part, g.angle, g.x, g.y);
    add(g.style.color, part, index);
  }
  const groups = perGlyph ? each : [...byColor].map(([color, subs]) => ({ color, subs, index: 0 }));
  if (!groups.length) throw new TextToPathError("Este texto no tiene letras que convertir.");
  const center = textCenter(l);
  const warp = activeWarp(l), m = textMetrics(l), box = { x: l.x, y: l.y, width: m.width, height: m.height };
  const layers = groups.map(({ color, subs, index }, i) => {
    const bent = warp ? warpSubpaths(subs, textWarpFunction(warp, box)) : subs;
    const turned = l.rotation && !l.pathId ? rotated(bent, l.rotation, center.x, center.y) : bent;
    const layer = newPathLayer({
      name: `${l.name} (trazado${groups.length > 1 ? ` ${i + 1}` : ""})`, x: l.x, y: l.y, fill: color, opacity: l.opacity, blendMode: l.blendMode, groupId: l.groupId ?? null,
      ...(l.mask ? { mask: l.mask } : {}), ...(l.fx ? { fx: l.fx } : {}), ...(l.clip ? { clip: true } : {}),
      subpaths: transformSubpaths(turned, [1, 0, 0, 1, -l.x, -l.y]),
    });
    return { layer, index };
  });
  return { layers, total };
}

/** Contornos de un tramo de una sola línea: `x` es su borde izquierdo y `y` la línea base. Devuelve también su ancho. */
export async function outlineRun(st: { fontFamily: string; bold: boolean; italic: boolean; size: number }, text: string, x: number, y: number, spacing = 0, sx = 1, sy = 1): Promise<{ subpaths: Subpath[]; width: number }> {
  const fonts = await faces(st);
  const ctx = document.createElement("canvas").getContext("2d")!;
  setFont(ctx, `${st.italic ? "italic " : ""}${st.bold ? 700 : 400} ${st.size}px ${st.fontFamily}`);
  const subpaths: Subpath[] = [];
  let at = 0, prefix = "", width = 0;
  for (const ch of text) {
    const left = spacing ? at : ctx.measureText(prefix).width;
    at += ctx.measureText(ch).width + spacing;
    prefix += ch;
    width = (spacing ? at : ctx.measureText(prefix).width) * sx;
    if (!ch.trim()) continue;
    const font = fonts.find((f) => f.charToGlyphIndex(ch) > 0);
    if (!font) throw new TextToPathError(`La tipografía no tiene contornos para «${ch}».`);
    subpaths.push(...transformSubpaths(parsePathData(font.charToGlyph(ch).getPath(0, 0, st.size).toPathData(3)), [sx, 0, 0, sy, x + left * sx, y]));
  }
  return { subpaths, width };
}

function rotated(subs: Subpath[], degrees: number, cx: number, cy: number): Subpath[] {
  const a = (degrees * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return transformSubpaths(subs, [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy]);
}
