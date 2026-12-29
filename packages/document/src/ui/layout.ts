import { applyConstraints, rootOf, updateNode } from "./model";
import { resolveNode, type RNode } from "./components";
import { layoutText, type Row } from "../textruns";
import type { Typography } from "../typography";
import type { TextRun } from "../types";
import { runWeight, uiRich, uiStyled } from "./textruns";
import type { UiData, UiNode } from "./types";

// ---------- Medición de texto ----------

export interface TextSpec extends Typography { text: string; fontFamily: string; fontSize: number; fontWeight: number; lineHeight: number; letterSpacing: number; textAlign?: "left" | "center" | "right"; underline?: boolean; italic?: boolean; runs?: TextRun[] }
export interface TextMeasure { w: number; h: number; lines: string[]; /** Solo en textos con estilos por tramo: líneas con sus trozos. */ rows?: Row[] }
export interface Measurer { text(n: TextSpec, maxW?: number): TextMeasure }
export type WidthFn = (s: string, n: TextSpec) => number;

/** Ancho aproximado sin necesidad de fuentes (pruebas y exportación fuera del navegador). */
export const approxWidth: WidthFn = (s, n) => s.length * n.fontSize * (n.fontWeight >= 600 ? 0.58 : 0.54) + s.length * n.letterSpacing;

export function createMeasurer(width: WidthFn = approxWidth): Measurer {
  return {
    text(n, maxW) {
      const lh = n.fontSize * n.lineHeight;
      if (uiRich({ ...n, fill: "#000000", textAlign: n.textAlign ?? "left" })) {
        const styled = { ...uiStyled({ ...n, fill: "#000000", textAlign: n.textAlign ?? "left" }), boxWidth: maxW };
        const box = layoutText(styled, (s, st) => width(s, {
          text: s, fontFamily: st.fontFamily, fontSize: st.fontSize, lineHeight: n.lineHeight,
          fontWeight: st.weight || runWeight(n.fontWeight, st.bold), letterSpacing: st.letterSpacing + st.kern, italic: st.italic, features: st.features, kerning: st.kerning,
        }));
        const w = maxW && maxW > 0 ? Math.max(0, ...box.rows.map((r) => r.width)) : box.width;
        return { w: Math.ceil(w), h: Math.max(lh, box.height), lines: box.rows.map((r) => r.segments.map((s) => s.text).join("")), rows: box.rows };
      }
      const lines: string[] = [];
      for (const para of (n.text ?? "").split("\n")) {
        if (maxW === undefined || maxW <= 0) { lines.push(para); continue; }
        const words = para.split(/(\s+)/).filter((x) => x.length);
        let cur = "";
        for (const w of words) {
          const trial = cur + w;
          if (cur && width(trial.trimEnd(), n) > maxW + 0.01) { lines.push(cur.trimEnd()); cur = w.trimStart(); } else cur = trial;
        }
        lines.push(cur.trimEnd());
      }
      if (!lines.length) lines.push("");
      const w = Math.max(0, ...lines.map((l) => width(l, n)));
      return { w: Math.ceil(w), h: Math.max(lh, lines.length * lh), lines };
    },
  };
}
export const approxMeasurer: Measurer = createMeasurer();

const textSpec = (n: UiNode): TextSpec => n;

// ---------- Resultado ----------

export interface LNode {
  id: string;
  rn: RNode;
  node: UiNode;
  /** Relativo al padre */
  x: number; y: number; w: number; h: number;
  /** Absoluto (coordenadas del lienzo) */
  ax: number; ay: number;
  children: LNode[];
  lines?: string[];
  rows?: Row[];
}

// ---------- Tamaños naturales ----------

interface Item { c: RNode; x: number; y: number; w: number; h: number }
interface Arranged { w: number; h: number; items: Item[] }

const visibleKids = (rn: RNode) => rn.children.filter((c) => c.node.visible);

function natural(rn: RNode, m: Measurer, fw?: number, fh?: number): { w: number; h: number } {
  const n = rn.node;
  if (n.type === "text") {
    const wDecl = fw ?? (n.sizeW === "fixed" ? n.w : undefined);
    const me = m.text(textSpec(n), wDecl);
    const w = wDecl ?? me.w;
    const h = fh ?? (n.sizeH === "fixed" ? n.h : me.h);
    return { w, h };
  }
  if (n.type === "frame" && n.layout) {
    const a = arrange(rn, m, fw ?? (n.sizeW === "fixed" ? n.w : null), fh ?? (n.sizeH === "fixed" ? n.h : null));
    return { w: a.w, h: a.h };
  }
  if (n.type === "frame") {
    let w = fw ?? n.w, h = fh ?? n.h;
    if ((n.sizeW === "hug" && fw === undefined) || (n.sizeH === "hug" && fh === undefined)) {
      let bw = 0, bh = 0;
      for (const c of visibleKids(rn)) { const s = natural(c, m); bw = Math.max(bw, c.node.x + s.w); bh = Math.max(bh, c.node.y + s.h); }
      if (n.sizeW === "hug" && fw === undefined) w = bw;
      if (n.sizeH === "hug" && fh === undefined) h = bh;
    }
    return { w, h };
  }
  return { w: fw ?? n.w, h: fh ?? n.h };
}

/** Calcula tamaños y posiciones de los hijos de un frame con auto layout. W/H null = ajustar al contenido. */
function arrange(rn: RNode, m: Measurer, W: number | null, H: number | null): Arranged {
  const L = rn.node.layout!; const row = L.dir === "row";
  const kids = visibleKids(rn); const n = kids.length;
  const padH = L.padL + L.padR, padV = L.padT + L.padB;
  const iw = W === null ? null : Math.max(0, W - padH), ih = H === null ? null : Math.max(0, H - padV);
  const mainAvail = row ? iw : ih; let counterAvail = row ? ih : iw;
  if (L.grid) return arrangeGrid(rn, m, W, H, kids);
  if (L.wrap && mainAvail !== null && n > 0) return arrangeWrap(rn, m, W, H, kids, mainAvail, counterAvail);
  const fillMain = (k: RNode) => (row ? k.node.sizeW : k.node.sizeH) === "fill" && mainAvail !== null;
  const fillCounter = (k: RNode) => (row ? k.node.sizeH : k.node.sizeW) === "fill";
  const mains: (number | null)[] = new Array(n).fill(null); const counters: number[] = new Array(n).fill(0);

  if (row) {
    kids.forEach((k, i) => { mains[i] = fillMain(k) ? null : natural(k, m).w; });
  } else {
    // columna: primero los anchos (contador), luego las alturas (principal)
    kids.forEach((k, i) => { counters[i] = fillCounter(k) && counterAvail !== null ? counterAvail : natural(k, m).w; });
    if (counterAvail === null) { counterAvail = Math.max(0, ...counters); kids.forEach((k, i) => { if (fillCounter(k)) counters[i] = counterAvail!; }); }
    kids.forEach((k, i) => { mains[i] = fillMain(k) ? null : natural(k, m, counters[i]).h; });
  }
  const flexN = mains.filter((v) => v === null).length;
  const fixedSum = mains.reduce<number>((a, v) => a + (v ?? 0), 0);
  const gapsTotal = L.gap * Math.max(0, n - 1);
  if (flexN && mainAvail !== null) { const each = Math.max(0, mainAvail - fixedSum - gapsTotal) / flexN; for (let i = 0; i < n; i++) if (mains[i] === null) mains[i] = each; }
  for (let i = 0; i < n; i++) if (mains[i] === null) mains[i] = natural(kids[i], m)[row ? "w" : "h"];
  const mainTotal = (mains as number[]).reduce((a, v) => a + v, 0) + gapsTotal;

  if (row) {
    kids.forEach((k, i) => { counters[i] = fillCounter(k) && counterAvail !== null ? counterAvail : natural(k, m, mains[i]!).h; });
    if (counterAvail === null) { counterAvail = Math.max(0, ...counters); kids.forEach((k, i) => { if (fillCounter(k)) counters[i] = counterAvail!; }); }
  }
  const mainDim = mainAvail ?? mainTotal; const counterDim = counterAvail ?? 0;
  const leftover = Math.max(0, mainDim - mainTotal);
  let pos = L.primary === "center" ? leftover / 2 : L.primary === "end" ? leftover : 0;
  const gap = L.primary === "between" && n > 1 ? L.gap + leftover / (n - 1) : L.gap;
  const items: Item[] = [];
  kids.forEach((k, i) => {
    const ms = mains[i]!, cs = counters[i];
    const co = L.counter === "center" ? (counterDim - cs) / 2 : L.counter === "end" ? counterDim - cs : 0;
    items.push(row ? { c: k, x: L.padL + pos, y: L.padT + co, w: ms, h: cs } : { c: k, x: L.padL + co, y: L.padT + pos, w: cs, h: ms });
    pos += ms + gap;
  });
  return { w: W ?? (row ? mainDim : counterDim) + padH, h: H ?? (row ? counterDim : mainDim) + padV, items };
}

/** Cuadrícula: columnas iguales; los hijos se colocan por filas (con `colSpan`). Sin ancho fijo, la columna mide lo que el hijo más ancho. */
function arrangeGrid(rn: RNode, m: Measurer, W: number | null, H: number | null, kids: RNode[]): Arranged {
  const L = rn.node.layout!; const cols = Math.max(1, Math.min(24, Math.round(L.grid?.cols ?? 2)));
  const padH = L.padL + L.padR, padV = L.padT + L.padB; const rgap = L.counterGap ?? L.gap;
  const iw = W === null ? null : Math.max(0, W - padH);
  const spanOf = (k: RNode) => Math.max(1, Math.min(cols, Math.round(k.node.colSpan ?? 1)));
  let colW: number;
  if (iw !== null) colW = Math.max(0, (iw - L.gap * (cols - 1)) / cols);
  else colW = Math.max(0, ...kids.map((k) => { const s = spanOf(k); return (natural(k, m).w - L.gap * (s - 1)) / s; }));
  const cell = (s: number) => colW * s + L.gap * (s - 1);
  // posiciones en filas
  const rows: { k: RNode; col: number; span: number }[][] = []; let cur: { k: RNode; col: number; span: number }[] = []; let c = 0;
  for (const k of kids) {
    const span = spanOf(k);
    if (c + span > cols) { rows.push(cur); cur = []; c = 0; }
    cur.push({ k, col: c, span }); c += span;
  }
  if (cur.length) rows.push(cur);
  const items: Item[] = []; let y = L.padT; let maxRight = 0;
  rows.forEach((row, ri) => {
    const wOf = (e: { k: RNode; span: number }) => (e.k.node.sizeW === "fill" ? cell(e.span) : Math.min(cell(e.span), natural(e.k, m).w));
    const rowH = Math.max(0, ...row.map((e) => (e.k.node.sizeH === "fill" ? 0 : natural(e.k, m, wOf(e)).h)));
    for (const e of row) {
      const w = wOf(e); const h = e.k.node.sizeH === "fill" ? rowH : natural(e.k, m, w).h;
      const free = cell(e.span) - w; const fx = L.primary === "center" ? free / 2 : L.primary === "end" ? free : 0;
      const fy = L.counter === "center" ? (rowH - h) / 2 : L.counter === "end" ? rowH - h : 0;
      const x = L.padL + e.col * (colW + L.gap) + fx;
      items.push({ c: e.k, x, y: y + fy, w, h }); maxRight = Math.max(maxRight, x + w);
    }
    y += rowH + (ri < rows.length - 1 ? rgap : 0);
  });
  const contentW = iw !== null ? iw : Math.max(0, maxRight - L.padL);
  return { w: W ?? contentW + padH, h: H ?? y - L.padT + padV, items };
}

/** Auto layout con ajuste de línea: reparte los hijos en líneas que caben en el eje principal. */
function arrangeWrap(rn: RNode, m: Measurer, W: number | null, H: number | null, kids: RNode[], mainAvail: number, counterAvail: number | null): Arranged {
  const L = rn.node.layout!; const row = L.dir === "row";
  const padH = L.padL + L.padR, padV = L.padT + L.padB;
  const cgap = L.counterGap ?? L.gap;
  const mains = kids.map((k) => Math.min(mainAvail, natural(k, m)[row ? "w" : "h"]));
  // Empaquetar en líneas
  const lines: number[][] = []; let cur: number[] = []; let used = 0;
  kids.forEach((_, i) => {
    const add = (cur.length ? L.gap : 0) + mains[i];
    if (cur.length && used + add > mainAvail + 0.01) { lines.push(cur); cur = []; used = 0; }
    used += (cur.length ? L.gap : 0) + mains[i]; cur.push(i);
  });
  if (cur.length) lines.push(cur);
  const counters = kids.map((k, i) => natural(k, m, row ? mains[i] : undefined, row ? undefined : mains[i])[row ? "h" : "w"]);
  const lineCounter = lines.map((ln) => Math.max(0, ...ln.map((i) => counters[i])));
  const counterTotal = lineCounter.reduce((a, v) => a + v, 0) + cgap * Math.max(0, lines.length - 1);
  const items: Item[] = [];
  let cpos = 0;
  lines.forEach((ln, li) => {
    const lm = ln.reduce((a, i) => a + mains[i], 0) + L.gap * (ln.length - 1);
    const leftover = Math.max(0, mainAvail - lm);
    let pos = L.primary === "center" ? leftover / 2 : L.primary === "end" ? leftover : 0;
    const gap = L.primary === "between" && ln.length > 1 ? L.gap + leftover / (ln.length - 1) : L.gap;
    for (const i of ln) {
      const stretch = (row ? kids[i].node.sizeH : kids[i].node.sizeW) === "fill";
      const cs = stretch ? lineCounter[li] : counters[i];
      const co = L.counter === "center" ? (lineCounter[li] - cs) / 2 : L.counter === "end" ? lineCounter[li] - cs : 0;
      items.push(row ? { c: kids[i], x: L.padL + pos, y: L.padT + cpos + co, w: mains[i], h: cs } : { c: kids[i], x: L.padL + cpos + co, y: L.padT + pos, w: cs, h: mains[i] });
      pos += mains[i] + gap;
    }
    cpos += lineCounter[li] + cgap;
  });
  const counterDim = counterAvail ?? counterTotal;
  return { w: W ?? (row ? mainAvail : counterDim) + padH, h: H ?? (row ? counterDim : mainAvail) + padV, items };
}

// ---------- Layout final ----------

function place(rn: RNode, m: Measurer, w: number, h: number, x: number, y: number, ax: number, ay: number): LNode {
  const n = rn.node;
  const out: LNode = { id: rn.id, rn, node: n, x, y, w, h, ax, ay, children: [] };
  if (n.type === "text") { const me = m.text(textSpec(n), n.sizeW === "hug" ? undefined : w); out.lines = me.lines; if (me.rows) out.rows = me.rows; return out; }
  if (n.type !== "frame") return out;
  if (n.layout) {
    const a = arrange(rn, m, w, h);
    for (const it of a.items) out.children.push(place(it.c, m, it.w, it.h, it.x, it.y, ax + it.x, ay + it.y));
    return out;
  }
  const design = rn.design ?? { w: n.w, h: n.h };
  for (const c of visibleKids(rn)) {
    const cn = c.node;
    const nat = natural(c, m);
    let g = { x: cn.x, y: cn.y, w: cn.sizeW === "fixed" ? cn.w : nat.w, h: cn.sizeH === "fixed" ? cn.h : nat.h };
    if (cn.sizeW === "fill") g = { ...g, x: 0, w };
    if (cn.sizeH === "fill") g = { ...g, y: 0, h };
    if (w !== design.w || h !== design.h) g = applyConstraints(g, cn.constraints, design, { w, h });
    out.children.push(place(c, m, g.w, g.h, g.x, g.y, ax + g.x, ay + g.y));
  }
  return out;
}

/** Calcula el layout completo de un nodo de nivel superior (resuelve instancias y estilos). */
export function layoutRoot(ui: UiData, rootId: string, m: Measurer = approxMeasurer): LNode | null {
  const rn = resolveNode(ui, rootId); if (!rn) return null;
  const nat = natural(rn, m);
  return place(rn, m, nat.w, nat.h, rn.node.x, rn.node.y, rn.node.x, rn.node.y);
}

export function flattenLayout(l: LNode): LNode[] { const out: LNode[] = [l]; for (const c of l.children) out.push(...flattenLayout(c)); return out; }
export const findLayout = (l: LNode, id: string): LNode | null => { if (l.id === id) return l; for (const c of l.children) { const r = findLayout(c, id); if (r) return r; } return null; };

/** Nodo más profundo (y más arriba) bajo un punto absoluto. `skipLocked` ignora capas bloqueadas. */
export function hitTest(roots: LNode[], px: number, py: number, opts: { deep?: boolean; skipLocked?: boolean } = {}): LNode | null {
  const inside = (l: LNode) => px >= l.ax && px <= l.ax + l.w && py >= l.ay && py <= l.ay + l.h;
  const walk = (l: LNode, depth: number): LNode | null => {
    if (!inside(l)) return null;
    if (opts.skipLocked && l.node.locked) return null;
    // en modo no profundo, solo se llega a los hijos directos del frame de nivel superior
    if (l.node.type === "frame" && (opts.deep || depth === 0)) {
      for (let i = l.children.length - 1; i >= 0; i--) { const r = walk(l.children[i], depth + 1); if (r) return r; }
    }
    return l;
  };
  for (let i = roots.length - 1; i >= 0; i--) { const r = walk(roots[i], 0); if (r) return r; }
  return null;
}

/** Hace permanentes (en x, y, w, h) las posiciones calculadas por el auto layout de un frame. */
export function bakeLayout(ui: UiData, frameId: string, m: Measurer = approxMeasurer): UiData {
  const root = rootOf(ui, frameId); if (!root) return ui;
  const l = layoutRoot(ui, root.id, m); const f = l && findLayout(l, frameId); if (!f) return ui;
  let out = ui;
  for (const c of f.children) {
    if (!out.nodes[c.id]) continue; // hijos de instancias no se modifican
    out = updateNode(out, c.id, { x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.w), h: Math.round(c.h), sizeW: "fixed", sizeH: "fixed" });
  }
  return out;
}
