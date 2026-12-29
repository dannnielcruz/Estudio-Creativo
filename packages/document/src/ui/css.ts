import { charCss, uiTypography } from "./textruns";
import type { CharTypography } from "../typography";
import { textToHtml } from "./textruns";
import { shapePoints } from "./shape";
import { fmt } from "../path";
import { isGradient, paintFallbackColor } from "../vector";
import type { Paint } from "../types";
import type { LNode } from "./layout";
import { flattenLayout } from "./layout";
import type { Effect, UiNode } from "./types";

export type CssDecl = [string, string];

const px = (n: number) => `${fmt(Math.round(n * 100) / 100)}px`;
const JUSTIFY = { start: "flex-start", center: "center", end: "flex-end", between: "space-between" } as const;
const ALIGN = { start: "flex-start", center: "center", end: "flex-end" } as const;

export function paintCss(p: Paint | null): string | null {
  if (!p) return null;
  if (typeof p !== "string" && (p.type === "pattern" || p.type === "mesh")) return paintFallbackColor(p);
  if (!isGradient(p)) return p;
  // CSS no tiene "largo del degradado": el tamaño se traduce moviendo las paradas (el lineal crece desde el centro).
  const k = p.scale ?? 1, at = (o: number) => (p.type === "linear" ? 0.5 + (o - 0.5) * k : p.type === "radial" ? o * k : o);
  const stops = p.stops.map((s) => `${s.color} ${fmt(Math.round(at(s.offset) * 1e4) / 100)}%`).join(", ");
  if (p.type === "conic") return `conic-gradient(from ${fmt(p.angle)}deg, ${stops})`;
  return p.type === "radial" ? `radial-gradient(circle, ${stops})` : `linear-gradient(${fmt(p.angle + 90)}deg, ${stops})`;
}

export function effectsCss(effects: Effect[]): CssDecl[] {
  const out: CssDecl[] = [];
  const sh = effects.filter((e) => e.kind === "shadow") as Extract<Effect, { kind: "shadow" }>[];
  if (sh.length) out.push(["box-shadow", sh.map((e) => `${e.inner ? "inset " : ""}${px(e.x)} ${px(e.y)} ${px(e.blur)} ${px(e.spread)} ${e.color}`).join(", ")]);
  const bl = effects.find((e) => e.kind === "blur") as Extract<Effect, { kind: "blur" }> | undefined;
  if (bl) out.push(["filter", `blur(${px(bl.radius / 2)})`]);
  return out;
}

function padding(L: NonNullable<UiNode["layout"]>): string {
  const { padT: t, padR: r, padB: b, padL: l } = L;
  if (t === r && r === b && b === l) return px(t);
  if (t === b && l === r) return `${px(t)} ${px(r)}`;
  return `${px(t)} ${px(r)} ${px(b)} ${px(l)}`;
}

/** Declaraciones CSS de un nodo según su posición en el layout. */
export function cssDecls(l: LNode, parent: LNode | null): CssDecl[] {
  const n = l.node; const d: CssDecl[] = [];
  const pl = parent?.node.layout ?? null;
  const row = pl?.dir === "row";
  d.push(["box-sizing", "border-box"]);
  // tamaño
  const wFill = n.sizeW === "fill", hFill = n.sizeH === "fill";
  if (pl?.grid) {
    if (n.sizeW === "fixed") d.push(["width", px(l.w)]); else if (n.sizeW === "hug") d.push(["width", "fit-content"]); else d.push(["justify-self", "stretch"]);
    if (n.sizeH === "fixed") d.push(["height", px(l.h)]); else if (n.sizeH === "hug") d.push(["height", "fit-content"]); else d.push(["align-self", "stretch"]);
    if ((n.colSpan ?? 1) > 1) d.push(["grid-column", `span ${Math.min(24, Math.round(n.colSpan!))}`]);
    d.push(["min-width", "0"]);
  } else if (pl) {
    if (n.sizeW === "fixed") d.push(["width", px(l.w)]); else if (n.sizeW === "hug") d.push(["width", "fit-content"]);
    if (n.sizeH === "fixed") d.push(["height", px(l.h)]); else if (n.sizeH === "hug") d.push(["height", "fit-content"]);
    if ((row && wFill) || (!row && hFill)) { d.push(["flex", "1 1 0"]); d.push(["min-width", "0"]); }
    if ((row && hFill) || (!row && wFill)) d.push(["align-self", "stretch"]);
  } else {
    d.push(["width", wFill ? "100%" : n.sizeW === "hug" && n.type !== "frame" ? "fit-content" : px(l.w)]);
    d.push(["height", hFill ? "100%" : n.sizeH === "hug" && n.type !== "frame" ? "fit-content" : px(l.h)]);
  }
  if (parent && !pl) { d.push(["position", "absolute"]); d.push(["left", px(l.x)]); d.push(["top", px(l.y)]); }
  else if (n.type === "frame" && !n.layout && l.children.length) d.push(["position", "relative"]);
  if (n.type !== "frame" || pl || parent) d.push(["flex-shrink", "0"]);
  // auto layout
  if (n.type === "frame" && n.layout) {
    const L = n.layout;
    if (L.grid) {
      d.push(["display", "grid"], ["grid-template-columns", `repeat(${Math.max(1, Math.min(24, Math.round(L.grid.cols)))}, minmax(0, 1fr))`]);
      const rg = L.counterGap ?? L.gap;
      if (L.gap || rg) d.push(["gap", rg === L.gap ? px(L.gap) : `${px(rg)} ${px(L.gap)}`]);
    } else d.push(["display", "flex"], ["flex-direction", L.dir]);
    if (!L.grid && L.wrap) d.push(["flex-wrap", "wrap"], ["align-content", "flex-start"]);
    if (!L.grid && (L.gap || (L.wrap && L.counterGap !== undefined && L.counterGap !== L.gap))) {
      if (L.wrap && L.counterGap !== undefined && L.counterGap !== L.gap) d.push(["row-gap", px(L.dir === "row" ? L.counterGap : L.gap)], ["column-gap", px(L.dir === "row" ? L.gap : L.counterGap)]);
      else d.push(["gap", px(L.gap)]);
    }
    if (L.padT || L.padR || L.padB || L.padL) d.push(["padding", padding(L)]);
    if (L.grid) {
      d.push(["justify-items", L.primary === "start" || L.primary === "between" ? "start" : ALIGN[L.primary]], ["align-items", ALIGN[L.counter]]);
    } else {
      if (L.primary !== "start") d.push(["justify-content", JUSTIFY[L.primary]]);
      if (L.counter !== "start") d.push(["align-items", ALIGN[L.counter]]);
    }
  }
  // apariencia
  if (n.type === "text") {
    d.push(["font-family", n.fontFamily], ["font-size", px(n.fontSize)], ["font-weight", String(n.fontWeight)]);
    d.push(["line-height", fmt(Math.round(n.lineHeight * 100) / 100)]);
    if (n.letterSpacing) d.push(["letter-spacing", px(n.letterSpacing)]);
    if (n.justify && n.justify !== "none") {
      d.push(["text-align", "justify"]);
      const last = n.justify === "all" ? "justify" : n.textAlign;
      if (last !== "left") d.push(["text-align-last", last]);
    } else if (n.textAlign !== "left") d.push(["text-align", n.textAlign]);
    const { weight: _w, ...chars } = uiTypography(n) as CharTypography;
    for (const decl of charCss(chars)) d.push(decl);
    const deco = [n.underline && "underline", n.strike && "line-through"].filter(Boolean).join(" ");
    if (deco) d.push(["text-decoration", deco]);
    if (n.indentFirst) d.push(["text-indent", px(n.indentFirst)]);
    if (n.indentLeft) d.push(["padding-left", px(n.indentLeft)]);
    if (n.indentRight) d.push(["padding-right", px(n.indentRight)]);
    if (n.hyphenate) d.push(["hyphens", "auto"]);
    const c = paintCss(n.fill); if (c && !isGradient(n.fill)) d.push(["color", c]);
    d.push(["margin", n.spaceBefore || n.spaceAfter ? `${px(n.spaceBefore ?? 0)} 0 ${px(n.spaceAfter ?? 0)}` : "0"]);
  } else {
    const bg = paintCss(n.fill); if (bg) d.push([isGradient(n.fill) ? "background" : "background-color", bg]);
    if (n.type === "image") d.push(["object-fit", n.fit === "fill" ? "fill" : n.fit]);
  }
  if (n.stroke && n.strokeWidth > 0 && !isGradient(n.stroke)) d.push(["border", `${px(n.strokeWidth)} solid ${n.stroke}`]);
  if (n.type === "rect" && n.shape) {
    // En CSS la forma se recorta; el borde no sigue el contorno (en SVG sí).
    const pct = (v: number, total: number) => `${fmt(Math.round((v / Math.max(1, total)) * 10000) / 100)}%`;
    d.push(["clip-path", `polygon(${shapePoints(n.shape, l.w, l.h).map(([x, y]) => `${pct(x, l.w)} ${pct(y, l.h)}`).join(", ")})`]);
  } else if (n.type === "ellipse") d.push(["border-radius", "50%"]); else if (n.corners) d.push(["border-radius", n.corners.map(px).join(" ")]); else if (n.radius) d.push(["border-radius", px(n.radius)]);
  d.push(...effectsCss(n.effects));
  if (n.opacity < 1) d.push(["opacity", fmt(Math.round(n.opacity * 100) / 100)]);
  if (n.clip) d.push(["overflow", "hidden"]);
  return d;
}

export const cssText = (decls: CssDecl[], indent = ""): string => decls.map(([k, v]) => `${indent}${k}: ${v};`).join("\n");

export function parentOf(root: LNode, id: string): LNode | null {
  for (const l of flattenLayout(root)) if (l.children.some((c) => c.id === id)) return l;
  return null;
}

/** Distancias (px) de un nodo a los bordes de su padre. */
export function distancesToParent(l: LNode, parent: LNode | null): { left: number; top: number; right: number; bottom: number } | null {
  if (!parent) return null;
  return { left: l.x, top: l.y, right: parent.w - (l.x + l.w), bottom: parent.h - (l.y + l.h) };
}

const slug = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "nodo";

/** HTML + CSS de un frame completo (para copiar a un proyecto). */
export function frameToCode(root: LNode): { html: string; css: string } {
  const used = new Map<string, number>();
  const cls = (n: UiNode) => { const b = slug(n.name); const k = (used.get(b) ?? 0) + 1; used.set(b, k); return k === 1 ? b : `${b}-${k}`; };
  const rules: string[] = []; const lines: string[] = [];
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const walk = (l: LNode, parent: LNode | null, depth: number) => {
    const n = l.node; if (!n.visible) return;
    const c = cls(n); const pad = "  ".repeat(depth);
    rules.push(`.${c} {\n${cssText(cssDecls(l, parent), "  ")}\n}`);
    if (n.type === "text") { lines.push(`${pad}<p class="${c}">${textToHtml(n)}</p>`); return; }
    if (n.type === "image") { lines.push(`${pad}<img class="${c}" src="${n.assetId ? `assets/${slug(n.name)}.png` : ""}" alt="${esc(n.name)}">`); return; }
    const kids = l.children.filter((k) => k.node.visible);
    if (!kids.length) { lines.push(`${pad}<div class="${c}"></div>`); return; }
    lines.push(`${pad}<div class="${c}">`); kids.forEach((k) => walk(k, l, depth + 1)); lines.push(`${pad}</div>`);
  };
  walk(root, null, 0);
  return { html: lines.join("\n"), css: rules.join("\n\n") };
}
