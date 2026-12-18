import { uid } from "./ids";
import { ellipsePath, fmt, linePath, multiply, parsePathData, pathToD, rectPath, transformSubpaths, boundsOf, anchor, type Matrix } from "./path";
import { gradientGeometry, isGradient, newPathLayer } from "./vector";
import type { Gradient, Layer, Paint, PathLayer, StudioDocument, Subpath } from "./types";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface SvgExportOptions {
  /** Exportar solo una mesa de trabajo (recorta con su caja). */
  artboardId?: string;
}

/** Exporta el documento como SVG. Texto, formas y trazados quedan como vectores; las imágenes se incrustan. */
export function exportSvg(doc: StudioDocument, opts: SvgExportOptions = {}): string {
  const ab = opts.artboardId ? doc.artboards.find((a) => a.id === opts.artboardId) : undefined;
  const vb = ab ?? { x: 0, y: 0, width: doc.width, height: doc.height };
  const defs: string[] = [];
  let gid = 0;

  const paint = (p: Paint | null, layer: PathLayer): string => {
    if (!p) return "none";
    if (!isGradient(p)) return p;
    const id = `g${++gid}`;
    const box = boxOfSubpaths(layer.subpaths);
    const geo = gradientGeometry(p, box);
    const stops = p.stops.map((s) => `<stop offset="${fmt(s.offset)}" stop-color="${esc(s.color)}"/>`).join("");
    if ("r" in geo) defs.push(`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${fmt(geo.cx)}" cy="${fmt(geo.cy)}" r="${fmt(geo.r)}">${stops}</radialGradient>`);
    else defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${fmt(geo.x1)}" y1="${fmt(geo.y1)}" x2="${fmt(geo.x2)}" y2="${fmt(geo.y2)}">${stops}</linearGradient>`);
    return `url(#${id})`;
  };

  const common = (l: Layer) => {
    let a = "";
    if (l.opacity < 1) a += ` opacity="${fmt(l.opacity)}"`;
    if (l.blendMode !== "normal") a += ` style="mix-blend-mode:${l.blendMode}"`;
    return a;
  };

  const render = (l: Layer): string => {
    if (!l.visible) return "";
    const tr = l.x || l.y ? ` transform="translate(${fmt(l.x)} ${fmt(l.y)})"` : "";
    if (l.kind === "path") {
      let a = ` d="${pathToD(l.subpaths)}" fill="${esc(paint(l.fill, l))}"`;
      if (l.fillRule === "evenodd") a += ` fill-rule="evenodd"`;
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
        return `<text font-family="${esc(l.fontFamily)}" font-size="${fmt(l.fontSize)}"${l.bold ? ` font-weight="700"` : ""}${l.italic ? ` font-style="italic"` : ""} fill="${esc(l.color)}"${anchor}${l.letterSpacing ? ` letter-spacing="${fmt(l.letterSpacing)}"` : ""}${common(l)}><textPath href="#${pid}" startOffset="${fmt(l.pathOffset ?? 0)}%">${esc(l.text.replace(/\n/g, " "))}</textPath></text>`;
      }
    }
    if (l.kind === "text") {
      const lines = l.text.split("\n");
      const anchorAttr = l.align === "center" ? ` text-anchor="middle"` : l.align === "right" ? ` text-anchor="end"` : "";
      const w = Math.max(...lines.map((t) => t.length)) * l.fontSize * 0.55;
      const x = l.x + (l.align === "center" ? w / 2 : l.align === "right" ? w : 0);
      const lh = l.fontSize * (l.lineHeight ?? 1.2);
      const tsp = lines.map((t, i) => `<tspan x="${fmt(x)}" dy="${i ? fmt(lh) : 0}">${esc(t)}</tspan>`).join("");
      return `<text x="${fmt(x)}" y="${fmt(l.y + l.fontSize)}" font-family="${esc(l.fontFamily)}" font-size="${fmt(l.fontSize)}"${l.bold ? ` font-weight="700"` : ""}${l.italic ? ` font-style="italic"` : ""} fill="${esc(l.color)}"${anchorAttr}${l.letterSpacing ? ` letter-spacing="${fmt(l.letterSpacing)}"` : ""}${l.underline ? ` text-decoration="underline"` : ""}${l.rotation ? ` transform="rotate(${fmt(l.rotation)} ${fmt(l.x + w / 2)} ${fmt(l.y + (lines.length * lh) / 2)})"` : ""}${common(l)}>${tsp}</text>`;
    }
    const asset = l.assetId ? doc.assets[l.assetId] : undefined;
    if (!asset) return "";
    return `<image x="${fmt(l.x)}" y="${fmt(l.y)}" width="${fmt(l.width)}" height="${fmt(l.height)}" href="${asset.src}" preserveAspectRatio="none"${common(l)}/>`;
  };

  // Agrupa capas consecutivas que comparten groupId.
  const body: string[] = [];
  let i = 0;
  while (i < doc.layers.length) {
    const l = doc.layers[i];
    if (l.groupId) {
      const members: Layer[] = [];
      while (i < doc.layers.length && doc.layers[i].groupId === l.groupId) members.push(doc.layers[i++]);
      body.push(`<g id="${esc(l.groupId)}">${members.map(render).join("")}</g>`);
    } else { body.push(render(l)); i++; }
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
        return { offset: Math.max(0, Math.min(1, off.endsWith("%") ? parseFloat(off) / 100 : parseFloat(off) || 0)), color: parseColor(st["stop-color"] ?? s.attrs["stop-color"] ?? "#000") ?? "#000000" };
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

