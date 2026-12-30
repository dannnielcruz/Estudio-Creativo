import { featureSettings, hasTypography } from "../typography";
import type { Row } from "../textruns";
import { runProps, runWeight, uiTypography } from "./textruns";
import { cornerRadii, roundRectD, shapePoints } from "./shape";
import { fmt } from "../path";
import { paintFallbackColor } from "../vector";
import { paintDef } from "../paintsvg";
import type { Paint } from "../types";
import { approxMeasurer, layoutRoot, type LNode, type Measurer } from "./layout";
import { gridGuides } from "./grids";
import type { Effect, UiData, UiNode } from "./types";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface UiSvgOptions {
  assets?: Record<string, { src: string }>;
  measurer?: Measurer;
  /** Dibuja las cuadrículas de diseño (solo en el lienzo, no al exportar). */
  showGrids?: boolean;
  /** Prefijo para ids internos (evita colisiones al combinar varios SVG). */
  idPrefix?: string;
}

interface Ctx { defs: string[]; n: number; opts: UiSvgOptions }

function paint(p: Paint | null, w: number, h: number, ctx: Ctx): string {
  if (!p) return "none";
  const id = `${ctx.opts.idPrefix ?? "u"}g${++ctx.n}`;
  const def = paintDef(p, { x: 0, y: 0, width: w, height: h }, id);
  if (!def) return esc(typeof p === "string" ? p : paintFallbackColor(p));
  ctx.defs.push(def);
  return `url(#${id})`;
}

function filterFor(effects: Effect[], ctx: Ctx): string {
  const fx = effects.filter((e) => e.kind === "blur" || (e.kind === "shadow" && !e.inner));
  if (!fx.length) return "";
  const id = `${ctx.opts.idPrefix ?? "u"}f${++ctx.n}`;
  const parts: string[] = []; let last = "SourceGraphic";
  fx.forEach((e, i) => {
    if (e.kind === "blur") { parts.push(`<feGaussianBlur in="${last}" stdDeviation="${fmt(e.radius / 2)}" result="b${i}"/>`); last = `b${i}`; }
    else {
      // sombra: se ensancha por spread, se desenfoca y se desplaza; el original va encima
      parts.push(`<feMorphology in="SourceAlpha" operator="${e.spread >= 0 ? "dilate" : "erode"}" radius="${fmt(Math.abs(e.spread))}" result="m${i}"/>`);
      parts.push(`<feGaussianBlur in="m${i}" stdDeviation="${fmt(e.blur / 2)}" result="g${i}"/>`);
      parts.push(`<feOffset in="g${i}" dx="${fmt(e.x)}" dy="${fmt(e.y)}" result="o${i}"/>`);
      parts.push(`<feFlood flood-color="${esc(colorOnly(e.color))}" flood-opacity="${fmt(alphaOf(e.color))}" result="c${i}"/>`);
      parts.push(`<feComposite in="c${i}" in2="o${i}" operator="in" result="s${i}"/>`);
      parts.push(`<feMerge result="r${i}"><feMergeNode in="s${i}"/><feMergeNode in="${last}"/></feMerge>`); last = `r${i}`;
    }
  });
  ctx.defs.push(`<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB">${parts.join("")}</filter>`);
  return ` filter="url(#${id})"`;
}

/** Descompone #rrggbbaa / rgba() en color + opacidad para feFlood. */
export function colorOnly(c: string): string { return /^#[0-9a-f]{8}$/i.test(c) ? c.slice(0, 7) : /^rgba\(/i.test(c) ? c.replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/i, "rgb($1,$2,$3)") : c; }
export function alphaOf(c: string): number {
  if (/^#[0-9a-f]{8}$/i.test(c)) return parseInt(c.slice(7, 9), 16) / 255;
  const m = /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)/i.exec(c); return m ? Number(m[1]) : 1;
}

const uiTypographic = (n: UiNode) => !!n.underline || hasTypography(uiTypography(n)) || !!n.runs?.some((r) => hasTypography(r) || r.align !== undefined);

/** Con ajustes de tipografía cada trozo se coloca por separado: sangrías, justificación, escala y línea base. */
function typeMarkup(n: UiNode, rows: Row[], fill: string): string {
  return rows.map((row) => {
    const base = row.top + (row.height - row.size) / 2 + row.size * 0.8;
    return row.segments.map((s) => {
      const st = s.style, x = row.x + s.x, y = base + s.shift;
      const deco = [st.underline && "underline", st.strike && "line-through"].filter(Boolean).join(" ");
      const css = [st.features && `font-feature-settings: ${featureSettings(st.features)}`, !st.kerning && "font-kerning: none"].filter(Boolean).join("; ");
      const scaled = s.sx !== 1 || s.sy !== 1;
      return `<text${scaled ? ` transform="translate(${fmt(x)} ${fmt(y)}) scale(${fmt(s.sx)} ${fmt(s.sy)})"` : ` x="${fmt(x)}" y="${fmt(y)}"`} font-family="${esc(st.fontFamily)}" font-size="${fmt(s.size)}" font-weight="${st.weight || runWeight(n.fontWeight, st.bold)}"${st.italic ? ` font-style="italic"` : ""}${st.letterSpacing + st.kern ? ` letter-spacing="${fmt(st.letterSpacing + st.kern)}"` : ""}${deco ? ` text-decoration="${deco}"` : ""}${css ? ` style="${esc(css)}"` : ""} fill="${esc(st.color === "#000000" && typeof n.fill !== "string" ? fill : st.color)}" xml:space="preserve">${esc(s.text)}</text>`;
    }).join("");
  }).join("");
}

function textMarkup(l: LNode): string {
  const n = l.node; const lh = n.fontSize * n.lineHeight;
  const anchor = n.textAlign === "center" ? "middle" : n.textAlign === "right" ? "end" : "start";
  const x = n.textAlign === "center" ? l.w / 2 : n.textAlign === "right" ? l.w : 0;
  const lines = l.lines ?? [n.text];
  const base = (lh - n.fontSize) / 2 + n.fontSize * 0.8;
  const fill = typeof n.fill === "string" ? n.fill : "#000";
  if (l.rows && uiTypographic(n)) return typeMarkup(n, l.rows, fill);
  const tspans = l.rows ? l.rows.map((row) => {
    const y = row.top + (row.height - row.size) / 2 + row.size * 0.8;
    if (!row.segments.length) return `<tspan x="${fmt(x)}" y="${fmt(y)}">&#8203;</tspan>`;
    return row.segments.map((s, i) => {
      // Solo lo que cambia frente al nodo; el primero de la línea la coloca.
      const own = runProps(n, s.style).map(([k, v]) => ` ${k === "color" ? "fill" : k}="${esc(k === "font-size" || k === "letter-spacing" ? v.replace("px", "") : v)}"`).join("");
      return `<tspan${i ? "" : ` x="${fmt(x)}" y="${fmt(y)}"`}${own}>${esc(s.text)}</tspan>`;
    }).join("");
  }).join("") : lines.map((t, i) => `<tspan x="${fmt(x)}" y="${fmt(base + i * lh)}">${esc(t) || "&#8203;"}</tspan>`).join("");
  return `<text font-family="${esc(n.fontFamily)}" font-size="${fmt(n.fontSize)}" font-weight="${n.fontWeight}"${n.letterSpacing ? ` letter-spacing="${fmt(n.letterSpacing)}"` : ""} text-anchor="${anchor}" fill="${esc(fill)}" xml:space="preserve">${tspans}</text>`;
}

function renderNode(l: LNode, ctx: Ctx, absolute: boolean): string {
  const n: UiNode = l.node; if (!n.visible) return "";
  const x = absolute ? l.ax : l.x, y = absolute ? l.ay : l.y;
  let attrs = x || y ? ` transform="translate(${fmt(x)} ${fmt(y)})"` : "";
  if (n.opacity < 1) attrs += ` opacity="${fmt(n.opacity)}"`;
  const filter = filterFor(n.effects, ctx);
  const stroke = n.stroke && n.strokeWidth > 0 ? ` stroke="${paint(n.stroke, l.w, l.h, ctx)}" stroke-width="${fmt(n.strokeWidth)}"` : "";
  const r = Math.min(n.radius, Math.min(l.w, l.h) / 2);
  let inner = "";
  /** Rectángulo de la caja con el radio (o los radios) del nodo. */
  const box = (extra: string) => n.corners
    ? `<path d="${roundRectD(l.w, l.h, cornerRadii(n, l.w, l.h))}"${extra}/>`
    : `<rect width="${fmt(l.w)}" height="${fmt(l.h)}"${r ? ` rx="${fmt(r)}"` : ""}${extra}/>`;
  if (n.type === "rect" && n.shape) inner = `<polygon points="${shapePoints(n.shape, l.w, l.h).map(([px, py]) => `${fmt(px)},${fmt(py)}`).join(" ")}" fill="${paint(n.fill, l.w, l.h, ctx)}"${stroke}/>`;
  else if (n.type === "text") inner = textMarkup(l);
  else if (n.type === "ellipse") inner = `<ellipse cx="${fmt(l.w / 2)}" cy="${fmt(l.h / 2)}" rx="${fmt(l.w / 2)}" ry="${fmt(l.h / 2)}" fill="${paint(n.fill, l.w, l.h, ctx)}"${stroke}/>`;
  else if (n.type === "image") {
    const src = n.assetId ? ctx.opts.assets?.[n.assetId]?.src : undefined;
    const par = n.fit === "contain" ? "xMidYMid meet" : n.fit === "fill" ? "none" : "xMidYMid slice";
    const cid = `${ctx.opts.idPrefix ?? "u"}c${++ctx.n}`;
    ctx.defs.push(`<clipPath id="${cid}">${box("")}</clipPath>`);
    inner = (n.fill ? box(` fill="${paint(n.fill, l.w, l.h, ctx)}"`) : "")
      + (src ? `<image href="${esc(src)}" width="${fmt(l.w)}" height="${fmt(l.h)}" preserveAspectRatio="${par}" clip-path="url(#${cid})"/>` : box(` fill="#e3e6ee"`))
      + (stroke ? box(` fill="none"${stroke}`) : "");
  } else {
    // rect y frame
    inner = box(` fill="${paint(n.fill, l.w, l.h, ctx)}"${stroke}`);
    if (n.type === "frame") {
      let kids = l.children.map((c) => renderNode(c, ctx, false)).join("");
      if (n.clip && kids) {
        const cid = `${ctx.opts.idPrefix ?? "u"}c${++ctx.n}`;
        ctx.defs.push(`<clipPath id="${cid}">${box("")}</clipPath>`);
        kids = `<g clip-path="url(#${cid})">${kids}</g>`;
      }
      let grids = "";
      if (ctx.opts.showGrids) for (const g of n.grids) if (g.visible) grids += `<g fill="${esc(g.color)}" fill-opacity="${g.kind === "grid" ? 0.35 : 0.12}" pointer-events="none">${gridGuides(g, l.w, l.h).map((q) => `<rect x="${fmt(q.x)}" y="${fmt(q.y)}" width="${fmt(q.w)}" height="${fmt(q.h)}"/>`).join("")}</g>`;
      inner += kids + grids;
    }
  }
  return `<g data-id="${esc(l.id)}"${attrs}${filter}>${inner}</g>`;
}

/** Markup de varios frames de nivel superior ya con layout (en coordenadas absolutas del lienzo). */
export function renderLayouts(layouts: LNode[], opts: UiSvgOptions = {}): { defs: string; body: string } {
  const ctx: Ctx = { defs: [], n: 0, opts };
  const body = layouts.map((l) => renderNode(l, ctx, true)).join("");
  return { defs: ctx.defs.join(""), body };
}

export interface FrameSvg { svg: string; width: number; height: number }

/** SVG independiente de un frame (se usa para exportar SVG y PNG, y para el reproductor). */
export function renderFrameSvg(ui: UiData, frameId: string, opts: UiSvgOptions & { scale?: number; background?: string | null } = {}): FrameSvg | null {
  const l = layoutRoot(ui, frameId, opts.measurer ?? approxMeasurer); if (!l) return null;
  return renderFrameLayout(l, opts);
}

/** SVG de un frame cuyo layout ya está calculado. */
export function renderFrameLayout(l: LNode, opts: UiSvgOptions & { scale?: number; background?: string | null } = {}): FrameSvg {
  // se dibuja en el origen
  const moved = shift(l, -l.ax, -l.ay);
  const ctx: Ctx = { defs: [], n: 0, opts };
  const body = renderNode(moved, ctx, true);
  const w = Math.max(1, Math.round(l.w)), h = Math.max(1, Math.round(l.h)); const s = opts.scale ?? 1;
  const bg = opts.background ? `<rect width="${w}" height="${h}" fill="${esc(opts.background)}"/>` : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(w * s)}" height="${fmt(h * s)}" viewBox="0 0 ${w} ${h}">${ctx.defs.length ? `<defs>${ctx.defs.join("")}</defs>` : ""}${bg}${body}</svg>`;
  return { svg, width: w, height: h };
}

function shift(l: LNode, dx: number, dy: number): LNode {
  return { ...l, ax: l.ax + dx, ay: l.ay + dy, children: l.children.map((c) => shift(c, dx, dy)) };
}
