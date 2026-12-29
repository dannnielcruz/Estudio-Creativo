/**
 * Convierte una capa de texto en un trazado editable: toma los contornos del archivo de la tipografía y los coloca
 * donde el lienzo dibuja cada letra. El texto original se conserva oculto.
 */
import { parsePathData, transformSubpaths, newPathLayer, rectPath, type Subpath, type TextLayer, type PathLayer } from "@estudio/document";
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
import { runningInTauri } from "./platform";
import { fontString, pathGlyphs, textCenter, textMetrics } from "./render";

/** La Inter que trae la app (la fuente del sistema suele venir en un formato que no deja leer los contornos). */
const INTER = [[inter400, ext400], [inter400i, ext400i], [inter700, ext700], [inter700i, ext700i]];

export class TextToPathError extends Error {}

const parse = async (bytes: ArrayBuffer) => opentype.parse(bytes);
const fromUrl = async (url: string) => parse(await (await fetch(url)).arrayBuffer());

/** Fuentes donde buscar cada letra, en orden. */
async function faces(l: TextLayer): Promise<opentype.Font[]> {
  const family = primaryFamily(l.fontFamily) ?? "Inter";
  if (/^inter( variable)?$/i.test(family)) return Promise.all(INTER[(l.bold ? 2 : 0) + (l.italic ? 1 : 0)].map(fromUrl));
  const style = [l.bold && "negrita", l.italic && "cursiva"].filter(Boolean).join(" ");
  const missing = () => new TextToPathError(`No encontré el archivo de «${family}»${style ? ` (${style})` : ""} en este equipo, así que el texto no se puede convertir sin cambiar de forma.`);
  let font: opentype.Font;
  try {
    if (runningInTauri()) {
      const { invoke } = await import("@tauri-apps/api/core");
      const all = new Uint8Array(await invoke<ArrayBuffer>("font_file", { family, bold: l.bold, italic: l.italic }));
      font = await parse(all.slice(4).buffer);
    } else {
      const query = (window as unknown as { queryLocalFonts?: () => Promise<{ family: string; style: string; blob(): Promise<Blob> }[]> }).queryLocalFonts;
      const hit = (await query?.call(window))?.find((f) => f.family.toLowerCase() === family.toLowerCase() && /bold|negrita/i.test(f.style) === l.bold && /italic|oblique|cursiva/i.test(f.style) === l.italic);
      if (!hit) throw missing();
      font = await parse(await (await hit.blob()).arrayBuffer());
    }
  } catch {
    throw missing();
  }
  return [font];
}

interface Placed { ch: string; x: number; y: number; angle: number }

/** Dónde cae cada letra (origen en la línea base) y los subrayados, con las mismas medidas que el lienzo. */
function layout(l: TextLayer): { glyphs: Placed[]; underlines: Subpath[] } {
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.font = fontString(l);
  if (l.pathId) {
    const g = pathGlyphs(l);
    // Sobre un trazado, el lienzo centra cada letra en su punto.
    if (g) return { glyphs: g.glyphs.map((q) => { const a = (q.angle * Math.PI) / 180, half = ctx.measureText(q.ch).width / 2; return { ch: q.ch, x: q.x - Math.cos(a) * half, y: q.y - Math.sin(a) * half, angle: q.angle }; }), underlines: [] };
  }
  const m = textMetrics(l);
  ctx.textBaseline = "top";
  const top = -ctx.measureText("x").alphabeticBaseline;
  const baseline = Number.isFinite(top) && top > 0 ? top : l.fontSize * 0.9;
  const glyphs: Placed[] = [], underlines: Subpath[] = [];
  m.lines.forEach((t, i) => {
    const off = l.align === "center" ? (m.width - m.widths[i]) / 2 : l.align === "right" ? m.width - m.widths[i] : 0;
    const y = l.y + i * m.lh;
    let x = l.x + off, prefix = "";
    for (const ch of t) {
      glyphs.push({ ch, x: m.sp ? x : l.x + off + ctx.measureText(prefix).width, y: y + baseline, angle: 0 });
      x += ctx.measureText(ch).width + m.sp;
      prefix += ch;
    }
    if (l.underline && t) {
      const uy = y + l.fontSize * 1.02, ux = l.x + off;
      underlines.push(...rectPath(m.widths[i] - m.sp, Math.max(1, l.fontSize / 15), 0).map((s) => ({ ...s, nodes: s.nodes.map((n) => ({ ...n, x: n.x + ux, y: n.y + uy })) })));
    }
  });
  return { glyphs, underlines };
}

/** Trazado equivalente al texto, con la misma caja, color, mezcla, máscara y estilos. */
export async function textToPathLayer(l: TextLayer): Promise<PathLayer> {
  await document.fonts.load(fontString(l), l.text);
  const fonts = await faces(l);
  const { glyphs, underlines } = layout(l);
  const subs: Subpath[] = [...underlines];
  for (const g of glyphs) {
    if (!g.ch.trim()) continue;
    const font = fonts.find((f) => f.charToGlyphIndex(g.ch) > 0);
    if (!font) throw new TextToPathError(`La tipografía no tiene contornos para «${g.ch}», así que el texto no se convirtió.`);
    let part = parsePathData(font.charToGlyph(g.ch).getPath(g.x, g.y, l.fontSize).toPathData(3));
    if (g.angle) part = rotated(part, g.angle, g.x, g.y);
    subs.push(...part);
  }
  if (!subs.length) throw new TextToPathError("Este texto no tiene letras que convertir.");
  const turned = l.rotation && !l.pathId ? rotated(subs, l.rotation, textCenter(l).x, textCenter(l).y) : subs;
  return newPathLayer({
    name: `${l.name} (trazado)`, x: l.x, y: l.y, fill: l.color, opacity: l.opacity, blendMode: l.blendMode, groupId: l.groupId ?? null,
    ...(l.mask ? { mask: l.mask } : {}), ...(l.fx ? { fx: l.fx } : {}), ...(l.clip ? { clip: true } : {}),
    subpaths: transformSubpaths(turned, [1, 0, 0, 1, -l.x, -l.y]),
  });
}

function rotated(subs: Subpath[], degrees: number, cx: number, cy: number): Subpath[] {
  const a = (degrees * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return transformSubpaths(subs, [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy]);
}
