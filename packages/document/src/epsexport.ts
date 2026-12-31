/** Escribe EPS (PostScript nivel 3): curvas reales, degradados y texto con Helvetica. */
import { colorAlpha, gradientGeometry, isGradient, paintFallbackColor } from "./vector";
import { vectorItem } from "./pdfvector";
import { boundsOf, fmt, segmentCount, segmentPoints } from "./path";
import { activeOverlays } from "./layerfx";
import { activeWarp } from "./textwarp";
import type { Gradient, Paint, StudioDocument, Subpath, TextLayer } from "./types";

export interface EpsExportResult { text: string; notes: string[] }

const rgb = (c: string) => {
  const h = colorAlpha(c).color.replace("#", "");
  const full = h.length === 3 ? h.replace(/./g, (x) => x + x) : h;
  return [0, 2, 4].map((i) => fmt((parseInt(full.slice(i, i + 2), 16) || 0) / 255)).join(" ");
};
const pathOps = (subs: Subpath[]) => subs.filter((s) => s.nodes.length).map((s) => {
  let out = `${fmt(s.nodes[0].x)} ${fmt(s.nodes[0].y)} m\n`;
  for (let i = 0; i < segmentCount(s); i++) {
    const [a, b, c, d] = segmentPoints(s, i);
    const straight = a.x === b.x && a.y === b.y && c.x === d.x && c.y === d.y;
    out += straight ? `${fmt(d.x)} ${fmt(d.y)} l\n` : `${fmt(b.x)} ${fmt(b.y)} ${fmt(c.x)} ${fmt(c.y)} ${fmt(d.x)} ${fmt(d.y)} c\n`;
  }
  return out + (s.closed ? "h\n" : "");
}).join("");

function shading(g: Gradient, subs: Subpath[]): string {
  const geo = gradientGeometry(g, boundsOf(subs));
  const stops = [...g.stops].sort((a, b) => a.offset - b.offset);
  if (stops[0].offset > 0) stops.unshift({ ...stops[0], offset: 0 });
  if (stops[stops.length - 1].offset < 1) stops.push({ ...stops[stops.length - 1], offset: 1 });
  if (stops.length === 1) stops.push({ ...stops[0], offset: 1 });
  const fns = stops.slice(1).map((s, i) => `<< /FunctionType 2 /Domain [0 1] /C0 [${rgb(stops[i].color)}] /C1 [${rgb(s.color)}] /N 1 >>`);
  const fn = fns.length === 1 ? fns[0] : `<< /FunctionType 3 /Domain [0 1] /Functions [${fns.join(" ")}] /Bounds [${stops.slice(1, -1).map((s) => fmt(s.offset)).join(" ")}] /Encode [${fns.map(() => "0 1").join(" ")}] >>`;
  const coords = "r" in geo ? [geo.cx, geo.cy, 0, geo.cx, geo.cy, geo.r] : "x1" in geo ? [geo.x1, geo.y1, geo.x2, geo.y2] : [0, 0, 1, 0];
  return `<< /ShadingType ${"r" in geo ? 3 : 2} /ColorSpace /DeviceRGB /Coords [${coords.map(fmt).join(" ")}] /Function ${fn} /Extend [true true] >> shfill\n`;
}

const psString = (s: string) => [...s].map((ch) => {
  const c = ch.charCodeAt(0);
  if (ch === "(" || ch === ")" || ch === "\\") return "\\" + ch;
  if (c >= 32 && c < 127) return ch;
  return c < 256 ? "\\" + c.toString(8).padStart(3, "0") : "?";
}).join("");

function textOps(l: TextLayer): string {
  const font = `Helvetica${l.bold && l.italic ? "-BoldOblique" : l.bold ? "-Bold" : l.italic ? "-Oblique" : ""}`;
  const lh = l.fontSize * (l.lineHeight ?? 1.2);
  return l.text.split("\n").map((line, i) => {
    const shift = l.align === "center" ? "dup stringwidth pop 2 div neg 0 rmoveto " : l.align === "right" ? "dup stringwidth pop neg 0 rmoveto " : "";
    return `gsave /${font}-L1 findfont ${fmt(l.fontSize)} scalefont setfont ${rgb(l.color)} rg ${fmt(l.x)} ${fmt(l.y + l.fontSize * 0.8 + i * lh)} translate ${l.rotation ? `${fmt(l.rotation)} rotate ` : ""}1 -1 scale 0 0 m (${psString(line)}) ${shift}show grestore\n`;
  }).join("");
}

export function encodeEps(doc: StudioDocument, artboardId?: string): EpsExportResult {
  const ab = artboardId ? doc.artboards.find((a) => a.id === artboardId) : doc.artboards[0];
  const box = ab ?? { x: 0, y: 0, width: doc.width, height: doc.height };
  const k = 0.75, W = box.width * k, H = box.height * k;
  const notes = new Set<string>();
  let out = `%!PS-Adobe-3.0 EPSF-3.0\n%%Creator: Estudio Creativo\n%%BoundingBox: 0 0 ${Math.ceil(W)} ${Math.ceil(H)}\n%%HiResBoundingBox: 0 0 ${fmt(W)} ${fmt(H)}\n%%LanguageLevel: 3\n%%EndComments\n`;
  out += "%%BeginProlog\n/m {moveto} bind def /l {lineto} bind def /c {curveto} bind def /h {closepath} bind def /rg {setrgbcolor} bind def\n";
  for (const f of ["Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Helvetica-BoldOblique"]) out += `/${f} findfont dup length dict begin {1 index /FID ne {def} {pop pop} ifelse} forall /Encoding ISOLatin1Encoding def currentdict end /${f}-L1 exch definefont pop\n`;
  out += "%%EndProlog\n";
  out += `gsave\n[${fmt(k)} 0 0 ${fmt(-k)} ${fmt(-box.x * k)} ${fmt((box.y + box.height) * k)}] concat\n${fmt(box.x)} ${fmt(box.y)} ${fmt(box.width)} ${fmt(box.height)} rectclip\n`;
  const fill = (p: Paint, subs: Subpath[], evenodd: boolean) => {
    if (isGradient(p) && p.type !== "conic") return `gsave newpath\n${pathOps(subs)}${evenodd ? "eoclip" : "clip"} newpath\n${shading(p, subs)}grestore\n`;
    if (typeof p !== "string") notes.add(p.type === "pattern" ? "los motivos salen con color sólido" : p.type === "mesh" ? "las mallas salen con color sólido" : "el degradado cónico sale con color sólido");
    return `${rgb(paintFallbackColor(p))} rg newpath\n${pathOps(subs)}${evenodd ? "eofill" : "fill"}\n`;
  };
  if (doc.background) out += `${rgb(doc.background)} rg ${fmt(box.x)} ${fmt(box.y)} ${fmt(box.width)} ${fmt(box.height)} rectfill\n`;
  for (const l of doc.layers) {
    if (!l.visible) continue;
    if (l.opacity < 1 || l.blendMode !== "normal") notes.add("EPS no admite transparencia ni modos de mezcla");
    if (l.kind === "text") { if (activeWarp(l)) notes.add("el texto deformado sale recto"); out += textOps(l); notes.add("el texto usa Helvetica"); continue; }
    const v = vectorItem(l);
    if (!v) { notes.add(l.kind === "raster" ? "las imágenes no se incluyen" : "las capas con efectos, máscara, repetidor o pincel no se incluyen"); continue; }
    if (activeOverlays(l).length) notes.add("las superposiciones no se incluyen");
    if (v.fill) out += fill(v.fill, v.subs, v.evenodd);
    if (v.outline && v.stroke) out += fill(v.stroke, v.outline, false);
    else if (v.stroke && v.strokeWidth > 0) {
      if (typeof v.stroke !== "string") notes.add("los bordes con degradado salen con color sólido");
      out += `${rgb(paintFallbackColor(v.stroke))} rg ${fmt(v.strokeWidth)} setlinewidth ${{ butt: 0, round: 1, square: 2 }[v.cap]} setlinecap ${{ miter: 0, round: 1, bevel: 2 }[v.join]} setlinejoin ${fmt(Math.max(1, v.miter))} setmiterlimit [${v.dash.map(fmt).join(" ")}] 0 setdash newpath\n${pathOps(v.subs)}stroke\n`;
    }
  }
  return { text: out + "grestore\nshowpage\n%%EOF\n", notes: [...notes] };
}
