/**
 * Convierte una capa de texto en un trazado editable: toma los contornos del archivo de la tipografía y los coloca
 * donde el lienzo dibuja cada letra. El texto original se conserva oculto.
 */
import { setFont } from "./canvasFont";
import { baseStyle, parsePathData, transformSubpaths, newPathLayer, rectPath, extractFace, type FullStyle, type Subpath, type TextLayer, type PathLayer } from "@estudio/document";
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
import { pathGlyphs, runAscent, runFont, textCenter, textMetrics, textRows } from "./render";

/** La Inter que trae la app (la fuente del sistema suele venir en un formato que no deja leer los contornos). */
const INTER = [[inter400, ext400], [inter400i, ext400i], [inter700, ext700], [inter700i, ext700i]];

export class TextToPathError extends Error {}

/**
 * Las capas piden «Inter», pero la que trae la app se llama «Inter Variable»: sin Inter instalada en el equipo, el lienzo
 * dibuja una letra de respaldo y el trazado (que sí usa Inter) no puede verse igual.
 */
export function canvasSubstitutesInter(l: TextLayer): boolean {
  const styles = [baseStyle(l), ...(l.runs?.length ? textRows(l).flatMap((r) => r.segments.map((s) => s.style)) : [])];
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

interface Placed { ch: string; x: number; y: number; angle: number; style: FullStyle }
interface Underline { color: string; subs: Subpath[] }

const bar = (x: number, y: number, w: number, h: number): Subpath[] => rectPath(w, h, 0).map((s) => ({ ...s, nodes: s.nodes.map((n) => ({ ...n, x: n.x + x, y: n.y + y })) }));

/** Dónde cae cada letra (origen en la línea base) y los subrayados, con las mismas medidas que el lienzo. */
function layout(l: TextLayer): { glyphs: Placed[]; underlines: Underline[] } {
  const ctx = document.createElement("canvas").getContext("2d")!;
  if (l.pathId) {
    const g = pathGlyphs(l);
    // Sobre un trazado, el lienzo centra cada letra en su punto.
    if (g) return {
      underlines: [],
      glyphs: (g.glyphs as (typeof g.glyphs[number] & { style?: FullStyle })[]).map((q) => {
        const style = q.style ?? baseStyle(l);
        setFont(ctx, runFont(style));
        const a = (q.angle * Math.PI) / 180, half = ctx.measureText(q.ch).width / 2;
        return { ch: q.ch, x: q.x - Math.cos(a) * half, y: q.y - Math.sin(a) * half, angle: q.angle, style };
      }),
    };
  }
  const m = textMetrics(l);
  // Con un solo estilo las líneas salen de `textMetrics`; con varios, de los mismos tramos que dibuja el lienzo.
  const rows = l.runs?.length
    ? textRows(l)
    : m.lines.map((t, i) => ({ width: m.widths[i], baseline: i * m.lh + runAscent(baseStyle(l)), segments: [{ text: t, style: baseStyle(l), x: 0, width: m.widths[i] }] }));
  const glyphs: Placed[] = [], underlines: Underline[] = [];
  for (const row of rows) {
    const off = l.align === "center" ? (m.width - row.width) / 2 : l.align === "right" ? m.width - row.width : 0;
    const y = l.y + row.baseline;
    for (const s of row.segments) {
      const x0 = l.x + off + s.x, sp = s.style.letterSpacing;
      setFont(ctx, runFont(s.style));
      let x = x0, prefix = "";
      for (const ch of s.text) {
        glyphs.push({ ch, x: sp ? x : x0 + ctx.measureText(prefix).width, y, angle: 0, style: s.style });
        x += ctx.measureText(ch).width + sp;
        prefix += ch;
      }
      if (s.style.underline && s.text) underlines.push({ color: s.style.color, subs: bar(x0, y - runAscent(s.style) + s.style.fontSize * 1.02, s.width - sp, Math.max(1, s.style.fontSize / 15)) });
    }
  }
  return { glyphs, underlines };
}

/** Trazados equivalentes al texto (uno por color), con la misma caja, mezcla, máscara y estilos. */
export async function textToPathLayers(l: TextLayer): Promise<PathLayer[]> {
  const { glyphs, underlines } = layout(l);
  const loaded = new Map<string, Promise<opentype.Font[]>>();
  const byColor = new Map<string, Subpath[]>();
  const add = (color: string, subs: Subpath[]) => byColor.set(color, [...(byColor.get(color) ?? []), ...subs]);
  for (const u of underlines) add(u.color, u.subs);
  for (const g of glyphs) {
    if (!g.ch.trim()) continue;
    const key = `${g.style.fontFamily}|${g.style.bold}|${g.style.italic}`;
    let fonts = loaded.get(key);
    if (!fonts) loaded.set(key, (fonts = faces(g.style)));
    const font = (await fonts).find((f) => f.charToGlyphIndex(g.ch) > 0);
    if (!font) throw new TextToPathError(`La tipografía no tiene contornos para «${g.ch}», así que el texto no se convirtió.`);
    let part = parsePathData(font.charToGlyph(g.ch).getPath(g.x, g.y, g.style.fontSize).toPathData(3));
    if (g.angle) part = rotated(part, g.angle, g.x, g.y);
    add(g.style.color, part);
  }
  if (!byColor.size) throw new TextToPathError("Este texto no tiene letras que convertir.");
  const center = textCenter(l);
  return [...byColor].map(([color, subs], i) => {
    const turned = l.rotation && !l.pathId ? rotated(subs, l.rotation, center.x, center.y) : subs;
    return newPathLayer({
      name: `${l.name} (trazado${byColor.size > 1 ? ` ${i + 1}` : ""})`, x: l.x, y: l.y, fill: color, opacity: l.opacity, blendMode: l.blendMode, groupId: l.groupId ?? null,
      ...(l.mask ? { mask: l.mask } : {}), ...(l.fx ? { fx: l.fx } : {}), ...(l.clip ? { clip: true } : {}),
      subpaths: transformSubpaths(turned, [1, 0, 0, 1, -l.x, -l.y]),
    });
  });
}

function rotated(subs: Subpath[], degrees: number, cx: number, cy: number): Subpath[] {
  const a = (degrees * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return transformSubpaths(subs, [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy]);
}
