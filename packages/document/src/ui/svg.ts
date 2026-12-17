import { fmt } from "../path";
import { gradientGeometry, isGradient } from "../vector";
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
  if (!isGradient(p)) return esc(p);
  const id = `${ctx.opts.idPrefix ?? "u"}g${++ctx.n}`;
  const geo = gradientGeometry(p, { x: 0, y: 0, width: w, height: h });
  const stops = p.stops.map((s) => `<stop offset="${fmt(s.offset)}" stop-color="${esc(s.color)}"/>`).join("");
  if ("r" in geo) ctx.defs.push(`<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${fmt(geo.cx)}" cy="${fmt(geo.cy)}" r="${fmt(geo.r)}">${stops}</radialGradient>`);
  else ctx.defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${fmt(geo.x1)}" y1="${fmt(geo.y1)}" x2="${fmt(geo.x2)}" y2="${fmt(geo.y2)}">${stops}</linearGradient>`);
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

function textMarkup(l: LNode): string {
  const n = l.node; const lh = n.fontSize * n.lineHeight;
  const anchor = n.textAlign === "center" ? "middle" : n.textAlign === "right" ? "end" : "start";
  const x = n.textAlign === "center" ? l.w / 2 : n.textAlign === "right" ? l.w : 0;
  const lines = l.lines ?? [n.text];
  const base = (lh - n.fontSize) / 2 + n.fontSize * 0.8;
  const tspans = lines.map((t, i) => `<tspan x="${fmt(x)}" y="${fmt(base + i * lh)}">${esc(t) || "&#8203;"}</tspan>`).join("");
  const fill = typeof n.fill === "string" ? n.fill : "#000";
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
  if (n.type === "text") inner = textMarkup(l);
  else if (n.type === "ellipse") inner = `<ellipse cx="${fmt(l.w / 2)}" cy="${fmt(l.h / 2)}" rx="${fmt(l.w / 2)}" ry="${fmt(l.h / 2)}" fill="${paint(n.fill, l.w, l.h, ctx)}"${stroke}/>`;
  else if (n.type === "image") {
    const src = n.assetId ? ctx.opts.assets?.[n.assetId]?.src : undefined;
    const par = n.fit === "contain" ? "xMidYMid meet" : n.fit === "fill" ? "none" : "xMidYMid slice";
    const cid = `${ctx.opts.idPrefix ?? "u"}c${++ctx.n}`;
    ctx.defs.push(`<clipPath id="${cid}"><rect width="${fmt(l.w)}" height="${fmt(l.h)}" rx="${fmt(r)}"/></clipPath>`);
    inner = (n.fill ? `<rect width="${fmt(l.w)}" height="${fmt(l.h)}" rx="${fmt(r)}" fill="${paint(n.fill, l.w, l.h, ctx)}"/>` : "")
      + (src ? `<image href="${esc(src)}" width="${fmt(l.w)}" height="${fmt(l.h)}" preserveAspectRatio="${par}" clip-path="url(#${cid})"/>` : `<rect width="${fmt(l.w)}" height="${fmt(l.h)}" rx="${fmt(r)}" fill="#e3e6ee"/>`)
      + (stroke ? `<rect width="${fmt(l.w)}" height="${fmt(l.h)}" rx="${fmt(r)}" fill="none"${stroke}/>` : "");
  } else {
    // rect y frame
    inner = `<rect width="${fmt(l.w)}" height="${fmt(l.h)}"${r ? ` rx="${fmt(r)}"` : ""} fill="${paint(n.fill, l.w, l.h, ctx)}"${stroke}/>`;
    if (n.type === "frame") {
      let kids = l.children.map((c) => renderNode(c, ctx, false)).join("");
      if (n.clip && kids) {
        const cid = `${ctx.opts.idPrefix ?? "u"}c${++ctx.n}`;
        ctx.defs.push(`<clipPath id="${cid}"><rect width="${fmt(l.w)}" height="${fmt(l.h)}"${r ? ` rx="${fmt(r)}"` : ""}/></clipPath>`);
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
