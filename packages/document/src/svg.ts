import { activeWarp } from "./textwarp";
import { uid } from "./ids";
import { wrapText } from "./content/text";
import { baseStyle, layoutRuns, layoutText, type FullStyle, type MeasureRun } from "./textruns";
import { featureSettings, hasTypography } from "./typography";
import { activeOverlays, hasFx, overlayBox } from "./layerfx";
import { ellipsePath, fmt, linePath, multiply, parsePathData, pathToD, rectPath, transformSubpaths, boundsOf, anchor, type Matrix } from "./path";
import { colorAlpha, newPathLayer, paintFallbackColor, withStopAlpha } from "./vector";
import { paintDef } from "./paintsvg";
import { brushSubpaths } from "./brush";
import { layerStrokeOutline } from "./width";
import { repeatCopy, repeatCount } from "./repeater";
import type { TextLayer, Gradient, Layer, Paint, PathLayer, StudioDocument, Subpath } from "./types";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface SvgExportOptions {
  /** Exportar solo una mesa de trabajo (recorta con su caja). */
  artboardId?: string;
  /** Medidor de texto del lienzo; sin él, los anchos se estiman. */
  measure?: MeasureRun;
  /** Dibuja una capa de texto como imagen; SVG no puede deformar las letras. */
  rasterText?(layer: TextLayer): { src: string; x: number; y: number; width: number; height: number };
}

const estimate = (t: string, s: FullStyle) => t.length * (s.fontSize * 0.55 + s.letterSpacing);
/** Atributos de un tramo: solo lo que difiere del `<text>`. El subrayado va siempre por tramo. */
function runAttrs(l: TextLayer, s: FullStyle): string {
  return (s.fontFamily !== l.fontFamily ? ` font-family="${esc(s.fontFamily)}"` : "")
    + (s.fontSize !== l.fontSize ? ` font-size="${fmt(s.fontSize)}"` : "")
    + (s.bold !== l.bold ? ` font-weight="${s.bold ? 700 : 400}"` : "")
    + (s.italic !== l.italic ? ` font-style="${s.italic ? "italic" : "normal"}"` : "")
    + (s.color !== l.color ? ` fill="${esc(s.color)}"` : "")
    + (s.letterSpacing !== (l.letterSpacing ?? 0) ? ` letter-spacing="${fmt(s.letterSpacing)}"` : "")
    + (s.underline ? ` text-decoration="underline"` : "");
}

/** Exporta el documento como SVG. Texto, formas y trazados quedan como vectores; las imágenes se incrustan. */
export function exportSvg(doc: StudioDocument, opts: SvgExportOptions = {}): string {
  const ab = opts.artboardId ? doc.artboards.find((a) => a.id === opts.artboardId) : undefined;
  const vb = ab ?? { x: 0, y: 0, width: doc.width, height: doc.height };
  const defs: string[] = [];
  let gid = 0;

  const paint = (p: Paint | null, layer: PathLayer): string => {
    if (!p) return "none";
    const id = `g${++gid}`;
    const def = paintDef(p, boxOfSubpaths(layer.subpaths), id);
    if (!def) return typeof p === "string" ? p : paintFallbackColor(p);
    defs.push(def);
    return `url(#${id})`;
  };

  const common = (l: Layer) => {
    let a = "";
    if (l.opacity < 1) a += ` opacity="${fmt(l.opacity)}"`;
    if (l.blendMode !== "normal") a += ` style="mix-blend-mode:${l.blendMode}"`;
    return a;
  };

  const renderCore = (l: Layer): string => {
    if (l.repeater && repeatCount(l) > 1) {
      const one = renderCoreOne({ ...l, repeater: undefined } as Layer);
      let out = "";
      for (let i = repeatCount(l) - 1; i >= 0; i--) {
        const { matrix: m, opacity } = repeatCopy(l, i);
        out += i === 0 ? one : `<g transform="matrix(${m.map(fmt).join(" ")})"${opacity < 1 ? ` opacity="${fmt(opacity)}"` : ""}>${one}</g>`;
      }
      return `<g>${out}</g>`;
    }
    return renderCoreOne(l);
  };
  const renderCoreOne = (l: Layer): string => {
    if (!l.visible) return "";
    const tr = l.x || l.y ? ` transform="translate(${fmt(l.x)} ${fmt(l.y)})"` : "";
    if (l.kind === "path") {
      let a = ` d="${pathToD(l.subpaths)}" fill="${esc(paint(l.fill, l))}"`;
      if (l.fillRule === "evenodd") a += ` fill-rule="evenodd"`;
      if (l.brush && l.stroke) {
        const bd = pathToD(brushSubpaths(l));
        return `<g${tr}${common(l)}><path${a}/><path d="${bd}" fill="${esc(paint(l.stroke, l))}"/></g>`;
      }
      const variable = layerStrokeOutline(l);
      if (variable) return `<g${tr}${common(l)}><path${a}/><path d="${pathToD(variable)}" fill="${esc(paint(l.stroke, l))}"/></g>`;
      if (l.stroke && l.strokeWidth > 0) {
        a += ` stroke="${esc(paint(l.stroke, l))}" stroke-width="${fmt(l.strokeWidth)}"`;
        if (l.cap !== "butt") a += ` stroke-linecap="${l.cap}"`;
        if (l.join !== "miter") a += ` stroke-linejoin="${l.join}"`;
        if (l.join === "miter" && l.miterLimit !== 4) a += ` stroke-miterlimit="${fmt(l.miterLimit)}"`;
        if (l.dash.length) a += ` stroke-dasharray="${l.dash.map(fmt).join(" ")}"`;
      }
      return `<path${a}${tr}${common(l)}/>`;
    }
    if (l.kind === "shape") {
      const stroke = l.stroke && l.strokeWidth > 0 ? ` stroke="${esc(l.stroke)}" stroke-width="${fmt(l.strokeWidth)}" stroke-linecap="round"` : "";
      const fill = l.shape === "line" ? "none" : l.fill ?? "none";
      if (l.shape === "line") return `<line x1="${fmt(l.x)}" y1="${fmt(l.y)}" x2="${fmt(l.x + l.width)}" y2="${fmt(l.y + l.height)}" fill="none"${stroke}${common(l)}/>`;
      const x = l.x + Math.min(0, l.width), y = l.y + Math.min(0, l.height), w = Math.abs(l.width), h = Math.abs(l.height);
      if (l.shape === "ellipse") return `<ellipse cx="${fmt(x + w / 2)}" cy="${fmt(y + h / 2)}" rx="${fmt(w / 2)}" ry="${fmt(h / 2)}" fill="${esc(fill)}"${stroke}${common(l)}/>`;
      const r = l.radius > 0 ? ` rx="${fmt(Math.min(l.radius, w / 2, h / 2))}"` : "";
      return `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}"${r} fill="${esc(fill)}"${stroke}${common(l)}/>`;
    }
    if (l.kind === "text" && l.pathId) {
      const pl = doc.layers.find((x) => x.id === l.pathId);
      if (pl && pl.kind === "path") {
        const pid = `tp-${pl.id.replace(/[^A-Za-z0-9_-]/g, "")}`;
        if (!defs.some((d) => d.includes(`id="${pid}"`))) defs.push(`<path id="${pid}" d="${pathToD(pl.subpaths)}"${pl.x || pl.y ? ` transform="translate(${fmt(pl.x)} ${fmt(pl.y)})"` : ""}/>`);
        const anchor = l.align === "center" ? ` text-anchor="middle"` : l.align === "right" ? ` text-anchor="end"` : "";
        const inner = l.runs?.length ? layoutRuns({ ...l, text: l.text.replace(/\n/g, " ") }, estimate)[0].segments.map((s) => `<tspan${runAttrs(l, s.style)}>${esc(s.text)}</tspan>`).join("") : esc(l.text.replace(/\n/g, " "));
        return `<text font-family="${esc(l.fontFamily)}" font-size="${fmt(l.fontSize)}"${l.bold ? ` font-weight="700"` : ""}${l.italic ? ` font-style="italic"` : ""} fill="${esc(l.color)}"${anchor}${l.letterSpacing ? ` letter-spacing="${fmt(l.letterSpacing)}"` : ""}${common(l)}><textPath href="#${pid}" startOffset="${fmt(l.pathOffset ?? 0)}%">${inner}</textPath></text>`;
      }
    }
    if (l.kind === "text" && activeWarp(l) && opts.rasterText) {
      const img = opts.rasterText(l);
      return `<image x="${fmt(img.x)}" y="${fmt(img.y)}" width="${fmt(img.width)}" height="${fmt(img.height)}" href="${img.src}"${common({ ...l, fx: undefined })}/>`;
    }
    if (l.kind === "text" && hasTypography(l) || l.kind === "text" && l.runs?.some((r) => hasTypography(r) || r.align !== undefined)) return typeText(l as TextLayer);
    if (l.kind === "text" && l.runs?.length) return styledText(l);
    if (l.kind === "text") {
      const lines = l.boxWidth ? wrapText(l.text, l.fontSize, l.boxWidth, l.bold).split("\n") : l.text.split("\n");
      const anchorAttr = l.align === "center" ? ` text-anchor="middle"` : l.align === "right" ? ` text-anchor="end"` : "";
      const w = l.boxWidth ?? Math.max(...lines.map((t) => t.length)) * l.fontSize * 0.55;
      const x = l.x + (l.align === "center" ? w / 2 : l.align === "right" ? w : 0);
      const lh = l.fontSize * (l.lineHeight ?? 1.2);
      const tsp = lines.map((t, i) => `<tspan x="${fmt(x)}" dy="${i ? fmt(lh) : 0}">${esc(t)}</tspan>`).join("");
      return `<text x="${fmt(x)}" y="${fmt(l.y + l.fontSize)}" font-family="${esc(l.fontFamily)}" font-size="${fmt(l.fontSize)}"${l.bold ? ` font-weight="700"` : ""}${l.italic ? ` font-style="italic"` : ""} fill="${esc(l.color)}"${anchorAttr}${l.letterSpacing ? ` letter-spacing="${fmt(l.letterSpacing)}"` : ""}${l.underline ? ` text-decoration="underline"` : ""}${l.rotation ? ` transform="rotate(${fmt(l.rotation)} ${fmt(l.x + w / 2)} ${fmt(l.y + (lines.length * lh) / 2)})"` : ""}${common(l)}>${tsp}</text>`;
    }
    const asset = l.assetId ? doc.assets[l.assetId] : undefined;
    if (!asset) return "";
    return `<image x="${fmt(l.x)}" y="${fmt(l.y)}" width="${fmt(l.width)}" height="${fmt(l.height)}" href="${asset.src}" preserveAspectRatio="none"${common(l)}/>`;
  };

  /** Texto con varios estilos: una `<tspan>` por tramo; la primera de cada línea la coloca. */
  const styledText = (l: TextLayer): string => {
    const rows = layoutRuns(l, estimate);
    const w = l.boxWidth ?? Math.max(1, ...rows.map((r) => r.width));
    const x = l.x + (l.align === "center" ? w / 2 : l.align === "right" ? w : 0);
    const anchor = l.align === "center" ? ` text-anchor="middle"` : l.align === "right" ? ` text-anchor="end"` : "";
    let prev = 0, out = "";
    for (const row of rows) {
      const y = l.y + row.top + row.size;
      (row.segments.length ? row.segments : [{ text: "", style: baseStyle(l) }]).forEach((s, i) => {
        out += `<tspan${i ? "" : ` x="${fmt(x)}" dy="${prev ? fmt(y - prev) : 0}"`}${runAttrs(l, s.style)}>${esc(s.text)}</tspan>`;
      });
      prev = y;
    }
    const h = rows.reduce((n, r) => n + r.height, 0);
    return `<text x="${fmt(x)}" y="${fmt(l.y + (rows[0]?.size ?? l.fontSize))}" font-family="${esc(l.fontFamily)}" font-size="${fmt(l.fontSize)}"${l.bold ? ` font-weight="700"` : ""}${l.italic ? ` font-style="italic"` : ""} fill="${esc(l.color)}"${anchor}${l.letterSpacing ? ` letter-spacing="${fmt(l.letterSpacing)}"` : ""}${l.rotation ? ` transform="rotate(${fmt(l.rotation)} ${fmt(l.x + w / 2)} ${fmt(l.y + h / 2)})"` : ""}${common(l)}>${out}</text>`;
  };

  /** Con ajustes de tipografía cada trozo se coloca por separado: sangrías, justificación, escala y línea base. */
  const typeText = (l: TextLayer): string => {
    const box = layoutText(l, opts.measure ?? estimate);
    const runs = box.rows.map((row) => row.segments.map((s) => {
      const st = s.style, x = l.x + row.x + s.x, y = l.y + row.top + row.size * 0.9 + s.shift;
      const deco = [st.underline && "underline", st.strike && "line-through"].filter(Boolean).join(" ");
      const css = [st.features && `font-feature-settings: ${featureSettings(st.features)}`, !st.kerning && "font-kerning: none"].filter(Boolean).join("; ");
      const at = s.sx !== 1 || s.sy !== 1 ? ` transform="translate(${fmt(x)} ${fmt(y)}) scale(${fmt(s.sx)} ${fmt(s.sy)})"` : ` x="${fmt(x)}" y="${fmt(y)}"`;
      return `<text${at} font-family="${esc(st.fontFamily)}" font-size="${fmt(s.size)}" font-weight="${st.weight || (st.bold ? 700 : 400)}"${st.italic ? ` font-style="italic"` : ""}${st.letterSpacing + st.kern ? ` letter-spacing="${fmt(st.letterSpacing + st.kern)}"` : ""}${deco ? ` text-decoration="${deco}"` : ""}${css ? ` style="${esc(css)}"` : ""} fill="${esc(st.color)}" xml:space="preserve">${esc(s.text)}</text>`;
    }).join("")).join("");
    const turn = l.rotation ? ` transform="rotate(${fmt(l.rotation)} ${fmt(l.x + box.width / 2)} ${fmt(l.y + box.height / 2)})"` : "";
    return `<g${turn}${common(l)}>${runs}</g>`;
  };

  let fid = 0;
  const docBox = ` x="${fmt(vb.x)}" y="${fmt(vb.y)}" width="${fmt(vb.width)}" height="${fmt(vb.height)}"`;

  /** Filtro SVG con los estilos de capa (sombra, brillo, trazo), equivalente al render del lienzo. */
  const fxFilter = (l: Layer): string | null => {
    const fx = l.fx; if (!fx) return null;
    const id = `fx${++fid}`; const parts: string[] = []; const merge: string[] = [];
    const halo = (name: string, dx: number, dy: number, blur: number, color: string, opacity: number, twice: boolean) => {
      parts.push(`<feGaussianBlur in="SourceAlpha" stdDeviation="${fmt(Math.max(0, blur) / 2)}" result="${name}b"/><feOffset in="${name}b" dx="${fmt(dx)}" dy="${fmt(dy)}" result="${name}o"/>`
        + `<feFlood flood-color="${esc(color)}" flood-opacity="${fmt(Math.min(1, opacity))}"/><feComposite in2="${name}o" operator="in" result="${name}"/>`);
      merge.push(name); if (twice) merge.push(name);
    };
    if (fx.shadow?.enabled) halo("sh", fx.shadow.dx, fx.shadow.dy, fx.shadow.blur, fx.shadow.color, fx.shadow.opacity, false);
    if (fx.glow?.enabled) halo("gl", 0, 0, fx.glow.size, fx.glow.color, fx.glow.opacity, true);
    const st = fx.stroke?.enabled && fx.stroke.width > 0 ? fx.stroke : null;
    if (st && st.position === "outside") {
      parts.push(`<feMorphology in="SourceAlpha" operator="dilate" radius="${fmt(st.width)}" result="sto"/><feFlood flood-color="${esc(st.color)}" flood-opacity="${fmt(st.opacity)}"/><feComposite in2="sto" operator="in" result="stk"/>`);
      merge.push("stk");
    }
    merge.push("SourceGraphic");
    if (st && st.position === "inside") {
      parts.push(`<feMorphology in="SourceAlpha" operator="erode" radius="${fmt(st.width)}" result="ste"/><feComposite in="SourceAlpha" in2="ste" operator="out" result="sti"/><feFlood flood-color="${esc(st.color)}" flood-opacity="${fmt(st.opacity)}"/><feComposite in2="sti" operator="in" result="stk"/>`);
      merge.push("stk");
    }
    if (!parts.length) return null;
    defs.push(`<filter id="${id}" filterUnits="userSpaceOnUse"${docBox} color-interpolation-filters="sRGB">${parts.join("")}<feMerge>${merge.map((m) => `<feMergeNode in="${m}"/>`).join("")}</feMerge></filter>`);
    return id;
  };

  /** Máscara de capa (alfa de una imagen) como `<mask>` de tipo alfa. */
  const layerMask = (l: Layer): string | null => {
    const m = l.mask; if (!m || !m.enabled) return null;
    const asset = doc.assets[m.assetId];
    const id = `mk${++fid}`; const rx = l.x + m.x, ry = l.y + m.y;
    const ring = m.outside === 255
      ? `<path fill="#fff" fill-rule="evenodd" d="M${fmt(vb.x)} ${fmt(vb.y)}h${fmt(vb.width)}v${fmt(vb.height)}h${fmt(-vb.width)}zM${fmt(rx)} ${fmt(ry)}h${fmt(m.width)}v${fmt(m.height)}h${fmt(-m.width)}z"/>` : "";
    const img = asset ? `<image x="${fmt(rx)}" y="${fmt(ry)}" width="${fmt(m.width)}" height="${fmt(m.height)}" href="${asset.src}" preserveAspectRatio="none"/>` : "";
    defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse"${docBox} style="mask-type:alpha">${ring}${img}</mask>`);
    return id;
  };

  /** Superposiciones: cada una pinta un rectángulo recortado por el alfa del propio contenido. */
  const overlaid = (l: Layer, content: string): string => {
    const list = activeOverlays(l);
    if (!list.length) return content;
    const mid = `ov${++fid}`;
    defs.push(`<mask id="${mid}" maskUnits="userSpaceOnUse"${docBox} style="mask-type:alpha">${content}</mask>`);
    const box = overlayBox(l);
    return content + list.map((o) => {
      let fill = o.paint as string;
      if (typeof o.paint !== "string") { const id = `ovg${++fid}`; defs.push(paintDef(o.paint, box, id)!); fill = `url(#${id})`; }
      return `<g mask="url(#${mid})"><rect x="${fmt(vb.x)}" y="${fmt(vb.y)}" width="${fmt(vb.width)}" height="${fmt(vb.height)}" fill="${esc(fill)}" opacity="${fmt(o.opacity)}"/></g>`;
    }).join("");
  };

  /** Capa con su máscara, estilos, opacidad y mezcla, en ese orden (como en el lienzo). */
  const render = (l: Layer): string => {
    if (!l.visible) return "";
    const mk = layerMask(l); const fid2 = hasFx(l) ? fxFilter(l) : null;
    if (!mk && !fid2 && !activeOverlays(l).length) return renderCore(l);
    let out = renderCore({ ...l, opacity: 1, blendMode: "normal" });
    if (mk) out = `<g mask="url(#${mk})">${out}</g>`;
    out = overlaid(l, out);
    if (fid2) out = `<g filter="url(#${fid2})">${out}</g>`;
    return `<g${common(l)}>${out}</g>`;
  };

  /** Forma de una capa base como recorte para las capas que se le recortan (`clip`). */
  const clipSource = (b: Layer): string => {
    const cid = `cp${++fid}`;
    if (b.kind === "raster") {
      const asset = b.assetId ? doc.assets[b.assetId] : undefined;
      defs.push(`<mask id="${cid}" maskUnits="userSpaceOnUse"${docBox} style="mask-type:alpha">${asset ? `<image x="${fmt(b.x)}" y="${fmt(b.y)}" width="${fmt(b.width)}" height="${fmt(b.height)}" href="${asset.src}" preserveAspectRatio="none"/>` : ""}</mask>`);
      return `mask="url(#${cid})"`;
    }
    const shape = renderCore({ ...b, visible: true, opacity: 1, blendMode: "normal" })
      .replace(/ (fill|stroke)="[^"]*"/g, "").replace(/ style="[^"]*"/g, "");
    defs.push(`<clipPath id="${cid}">${shape}</clipPath>`);
    return `clip-path="url(#${cid})"`;
  };

  /** Dibuja una lista de capas; las que tienen `clip` se recortan a la forma de la capa base que tienen debajo. */
  const renderStack = (layers: Layer[]): string => {
    let out = ""; let i = 0;
    while (i < layers.length) {
      const l = layers[i]; i++;
      const clipped: Layer[] = [];
      while (i < layers.length && layers[i].clip) clipped.push(layers[i++]);
      out += render(l);
      if (clipped.length && l.visible) {
        const inner = clipped.map(render).join("");
        if (inner) out += `<g ${clipSource(l)}>${inner}</g>`;
      }
    }
    return out;
  };

  // Agrupa capas consecutivas que comparten groupId.
  const body: string[] = [];
  let i = 0;
  while (i < doc.layers.length) {
    const l = doc.layers[i];
    if (l.groupId) {
      const members: Layer[] = [];
      while (i < doc.layers.length && doc.layers[i].groupId === l.groupId) members.push(doc.layers[i++]);
      body.push(`<g id="${esc(l.groupId)}">${renderStack(members)}</g>`);
    } else {
      const run: Layer[] = [l]; i++;
      while (i < doc.layers.length && doc.layers[i].clip && !doc.layers[i].groupId) run.push(doc.layers[i++]);
      body.push(renderStack(run));
    }
  }
  const bg = doc.background ? `<rect x="${fmt(vb.x)}" y="${fmt(vb.y)}" width="${fmt(vb.width)}" height="${fmt(vb.height)}" fill="${esc(doc.background)}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(vb.width)}" height="${fmt(vb.height)}" viewBox="${fmt(vb.x)} ${fmt(vb.y)} ${fmt(vb.width)} ${fmt(vb.height)}">`
    + (defs.length ? `<defs>${defs.join("")}</defs>` : "") + bg + body.join("") + `</svg>`;
}

const boxOfSubpaths = (s: Subpath[]) => { const b = boundsOf(s); return { x: b.x, y: b.y, width: b.width, height: b.height }; };

// ===================== Importación =====================

export interface SvgImportResult {
  width: number; height: number;
  layers: PathLayer[];
  /** Elementos que no se pudieron convertir (texto, imágenes, filtros…). */
  skipped: string[];
}

interface Style { fill: Paint | null; stroke: Paint | null; strokeWidth: number; opacity: number; fillRule: "nonzero" | "evenodd";
  cap: PathLayer["cap"]; join: PathLayer["join"]; dash: number[]; miterLimit: number }

const NAMED: Record<string, string> = {
  black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00", orange: "#ffa500",
  purple: "#800080", gray: "#808080", grey: "#808080", pink: "#ffc0cb", cyan: "#00ffff", magenta: "#ff00ff", lime: "#00ff00",
  navy: "#000080", teal: "#008080", maroon: "#800000", silver: "#c0c0c0", brown: "#a52a2a", gold: "#ffd700",
};

export function parseColor(v: string): string | null {
  const s = v.trim().toLowerCase();
  if (!s || s === "none" || s === "transparent") return null;
  if (s === "currentcolor") return "#000000";
  if (/^#[0-9a-f]{3}$/.test(s)) return "#" + s.slice(1).split("").map((c) => c + c).join("");
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{8}$/.test(s)) return s.slice(0, 7);
  const m = /^rgba?\(([^)]+)\)/.exec(s);
  if (m) {
    const p = m[1].split(/[\s,\/]+/).filter(Boolean).slice(0, 3).map((x) => x.endsWith("%") ? Math.round(parseFloat(x) * 2.55) : Math.round(parseFloat(x)));
    if (p.length === 3 && p.every((n) => Number.isFinite(n))) return "#" + p.map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0")).join("");
  }
  return NAMED[s] ?? null;
}

interface Node { tag: string; attrs: Record<string, string>; children: Node[]; }

function parseXml(text: string): Node {
  const root: Node = { tag: "#root", attrs: {}, children: [] };
  const stack: Node[] = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([a-zA-Z_][\w:.-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (!m[2]) continue;
    if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
    const attrs: Record<string, string> = {};
    const ar = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g; let a: RegExpExecArray | null;
    while ((a = ar.exec(m[3]))) attrs[a[1]] = (a[2] ?? a[3] ?? "").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
    const node: Node = { tag: m[2].replace(/^.*:/, ""), attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!m[4]) stack.push(node);
  }
  return root;
}

export function parseTransform(t: string | undefined): Matrix {
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  if (!t) return m;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g; let r: RegExpExecArray | null;
  while ((r = re.exec(t))) {
    const v = r[2].split(/[\s,]+/).filter(Boolean).map(parseFloat);
    let n: Matrix | null = null;
    switch (r[1]) {
      case "matrix": if (v.length === 6) n = v as Matrix; break;
      case "translate": n = [1, 0, 0, 1, v[0] || 0, v[1] || 0]; break;
      case "scale": n = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0]; break;
      case "rotate": {
        const a = ((v[0] || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), cx = v[1] || 0, cy = v[2] || 0;
        n = [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy]; break;
      }
      case "skewX": n = [1, 0, Math.tan(((v[0] || 0) * Math.PI) / 180), 1, 0, 0]; break;
      case "skewY": n = [1, Math.tan(((v[0] || 0) * Math.PI) / 180), 0, 1, 0, 0]; break;
    }
    if (n) m = multiply(m, n);
  }
  return m;
}

const num = (v: string | undefined, d = 0) => { const n = parseFloat(v ?? ""); return Number.isFinite(n) ? n : d; };

/** Convierte un SVG a capas de trazado editables. Soporta path, rect, circle, ellipse, line, polyline, polygon, grupos, transformaciones y degradados. */
export function parseSvg(text: string): SvgImportResult {
  const root = parseXml(text);
  const svg = root.children.find((c) => c.tag === "svg");
  if (!svg) throw new Error("El archivo no es un SVG válido.");
  const vbRaw = (svg.attrs.viewBox ?? "").split(/[\s,]+/).map(parseFloat);
  const vb = vbRaw.length === 4 && vbRaw.every(Number.isFinite) ? vbRaw : null;
  const width = num(svg.attrs.width, vb ? vb[2] : 512) || (vb ? vb[2] : 512);
  const height = num(svg.attrs.height, vb ? vb[3] : 512) || (vb ? vb[3] : 512);
  const base: Matrix = vb ? [width / vb[2], 0, 0, height / vb[3], -vb[0] * (width / vb[2]), -vb[1] * (height / vb[3])] : [1, 0, 0, 1, 0, 0];

  const grads = new Map<string, Gradient>();
  const collectGrads = (n: Node) => {
    if ((n.tag === "linearGradient" || n.tag === "radialGradient") && n.attrs.id) {
      let src = n;
      const ref = (n.attrs.href ?? n.attrs["xlink:href"] ?? "").replace("#", "");
      const stops = (n.children.some((c) => c.tag === "stop") ? n : findById(root, ref) ?? n).children.filter((c) => c.tag === "stop");
      const parsed = stops.map((s) => {
        const st = styleOf(s.attrs);
        const off = (s.attrs.offset ?? "0").trim();
        const raw = (st["stop-color"] ?? s.attrs["stop-color"] ?? "#000").trim();
        const op = (st["stop-opacity"] ?? s.attrs["stop-opacity"] ?? "1").trim();
        const alpha = (op.endsWith("%") ? parseFloat(op) / 100 : parseFloat(op));
        const color = withStopAlpha(parseColor(raw) ?? "#000000", colorAlpha(raw).alpha * (Number.isFinite(alpha) ? alpha : 1));
        return { offset: Math.max(0, Math.min(1, off.endsWith("%") ? parseFloat(off) / 100 : parseFloat(off) || 0)), color };
      });
      src = n;
      let angle = 0;
      if (n.tag === "linearGradient") {
        angle = (Math.atan2(num(src.attrs.y2, 0) - num(src.attrs.y1, 0), (src.attrs.x2 ? num(src.attrs.x2) : 1) - num(src.attrs.x1, 0)) * 180) / Math.PI;
      }
      if (parsed.length >= 2) grads.set(n.attrs.id, { type: n.tag === "radialGradient" ? "radial" : "linear", angle: Math.round(angle), stops: parsed });
    }
    n.children.forEach(collectGrads);
  };
  collectGrads(svg);

  const layers: PathLayer[] = [];
  const skipped: string[] = [];
  const baseStyle: Style = { fill: "#000000", stroke: null, strokeWidth: 1, opacity: 1, fillRule: "nonzero", cap: "butt", join: "miter", dash: [], miterLimit: 4 };

  const resolvePaint = (v: string | undefined, fallback: Paint | null): Paint | null => {
    if (v === undefined) return fallback;
    const u = /url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/.exec(v);
    if (u) return grads.get(u[1]) ?? parseColor(v.replace(/url\([^)]*\)/, "").trim()) ?? fallback;
    return parseColor(v);
  };

  const walk = (n: Node, st: Style, m: Matrix, gid: string | null) => {
    if (["defs", "linearGradient", "radialGradient", "clipPath", "mask", "style", "title", "desc", "metadata", "symbol", "pattern", "filter"].includes(n.tag)) return;
    const css = styleOf(n.attrs);
    const get = (k: string) => css[k] ?? n.attrs[k];
    const cur: Style = { ...st };
    const fillV = get("fill"), strokeV = get("stroke");
    cur.fill = resolvePaint(fillV, st.fill);
    cur.stroke = resolvePaint(strokeV, st.stroke);
    if (get("stroke-width") !== undefined) cur.strokeWidth = num(get("stroke-width"), 1);
    if (get("opacity") !== undefined) cur.opacity = st.opacity * Math.max(0, Math.min(1, num(get("opacity"), 1)));
    if (get("fill-rule") === "evenodd") cur.fillRule = "evenodd";
    const cap = get("stroke-linecap"); if (cap === "round" || cap === "square" || cap === "butt") cur.cap = cap;
    const join = get("stroke-linejoin"); if (join === "round" || join === "bevel" || join === "miter") cur.join = join;
    const da = get("stroke-dasharray"); if (da !== undefined) cur.dash = da === "none" ? [] : da.split(/[\s,]+/).map(parseFloat).filter((x) => Number.isFinite(x));
    if (get("stroke-miterlimit") !== undefined) cur.miterLimit = num(get("stroke-miterlimit"), 4);
    const mm = multiply(m, parseTransform(n.attrs.transform));

    const emit = (subs: Subpath[], name: string) => {
      if (!subs.length) return;
      const t = transformSubpaths(subs, mm);
      const b = boundsOf(t);
      const scale = Math.sqrt(Math.abs(mm[0] * mm[3] - mm[1] * mm[2])) || 1;
      const x = b.x, y = b.y;
      const fillP = cur.fill, strokeP = cur.stroke;
      layers.push(newPathLayer({
        name, x, y, subpaths: transformSubpaths(t, [1, 0, 0, 1, -x, -y]),
        fill: fillP, stroke: strokeP, strokeWidth: strokeP ? cur.strokeWidth * scale : 0,
        opacity: cur.opacity, fillRule: cur.fillRule, cap: cur.cap, join: cur.join, dash: cur.dash.map((d) => d * scale), miterLimit: cur.miterLimit,
        groupId: gid,
      }));
    };

    const a = n.attrs;
    switch (n.tag) {
      case "svg": case "g": case "a": case "switch": {
        const group = n.tag === "g" && n.children.length > 1 ? (gid ?? uid("group")) : gid;
        const before = layers.length;
        for (const c of n.children) walk(c, cur, n.tag === "svg" ? m : mm, group);
        if (group && group !== gid && layers.length - before < 2) for (const l of layers.slice(before)) l.groupId = gid;
        break;
      }
      case "path": emit(parsePathData(a.d ?? ""), a.id || "Trazado"); break;
      case "rect": {
        const w = num(a.width), h = num(a.height);
        if (w > 0 && h > 0) emit(transformSubpaths(rectPath(w, h, Math.max(num(a.rx), num(a.ry))), [1, 0, 0, 1, num(a.x), num(a.y)]), a.id || "Rectángulo");
        break;
      }
      case "circle": { const r = num(a.r); if (r > 0) emit(transformSubpaths(ellipsePath(r * 2, r * 2), [1, 0, 0, 1, num(a.cx) - r, num(a.cy) - r]), a.id || "Círculo"); break; }
      case "ellipse": { const rx = num(a.rx), ry = num(a.ry); if (rx > 0 && ry > 0) emit(transformSubpaths(ellipsePath(rx * 2, ry * 2), [1, 0, 0, 1, num(a.cx) - rx, num(a.cy) - ry]), a.id || "Elipse"); break; }
      case "line": {
        const sub = transformSubpaths(linePath(num(a.x2) - num(a.x1), num(a.y2) - num(a.y1)), [1, 0, 0, 1, num(a.x1), num(a.y1)]);
        if (!cur.stroke) cur.stroke = "#000000";
        cur.fill = null; emit(sub, a.id || "Línea"); break;
      }
      case "polyline": case "polygon": {
        const v = (a.points ?? "").split(/[\s,]+/).filter(Boolean).map(parseFloat).filter((x) => Number.isFinite(x));
        const nodes = []; for (let i = 0; i + 1 < v.length; i += 2) nodes.push(anchor(v[i], v[i + 1]));
        if (nodes.length >= 2) {
          emit([{ closed: n.tag === "polygon", nodes }], a.id || (n.tag === "polygon" ? "Polígono" : "Polilínea"));
        }
        break;
      }
      default: skipped.push(n.tag);
    }
  };
  walk(svg, baseStyle, base, null);
  return { width: Math.round(width), height: Math.round(height), layers, skipped: [...new Set(skipped)] };
}

function findById(n: Node, id: string): Node | null {
  if (!id) return null;
  if (n.attrs.id === id) return n;
  for (const c of n.children) { const r = findById(c, id); if (r) return r; }
  return null;
}

function styleOf(attrs: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (attrs.style ?? "").split(";")) {
    const i = part.indexOf(":");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

/** Inserta capas importadas centradas en la mesa activa del documento. */
export function placeImportedLayers(doc: StudioDocument, imp: SvgImportResult, target?: { x: number; y: number; width: number; height: number }): StudioDocument {
  const t = target ?? { x: 0, y: 0, width: doc.width, height: doc.height };
  const s = Math.min(1, t.width / imp.width, t.height / imp.height);
  const dx = t.x + (t.width - imp.width * s) / 2, dy = t.y + (t.height - imp.height * s) / 2;
  const ids = new Map<string, string>();
  const layers = imp.layers.map((l) => {
    const sub = s === 1 ? l.subpaths : transformSubpaths(l.subpaths, [s, 0, 0, s, 0, 0]);
    const g = l.groupId ? (ids.get(l.groupId) ?? (ids.set(l.groupId, uid("group")), ids.get(l.groupId)!)) : null;
    return { ...l, id: uid("layer"), x: l.x * s + dx, y: l.y * s + dy, subpaths: sub, strokeWidth: l.strokeWidth * s, dash: l.dash.map((d) => d * s), groupId: g } as Layer;
  });
  return { ...doc, layers: [...doc.layers, ...layers], updatedAt: Date.now() };
}

