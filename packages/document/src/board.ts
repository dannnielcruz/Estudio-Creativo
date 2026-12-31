/** Pizarra (ADR 0094): notas, formas, textos, trazos a mano y conectores sobre un lienzo sin bordes. */
import { uid } from "./ids";
import type { StudioDocument } from "./types";

export type BoardBoxType = "note" | "rect" | "ellipse" | "text";
export interface BoardBox { id: string; type: BoardBoxType; x: number; y: number; w: number; h: number; color: string; text: string }
export interface BoardDraw { id: string; type: "draw"; points: [number, number][]; color: string; width: number }
/** Extremo de un conector: pegado a un elemento (se mueve con él) o suelto en un punto. */
export type BoardEnd = { id: string } | { x: number; y: number };
export interface BoardLink { id: string; type: "link"; from: BoardEnd; to: BoardEnd; color: string }
export type BoardItem = BoardBox | BoardDraw | BoardLink;
export interface BoardData { items: BoardItem[] }

export const BOARD_COLORS = ["#fde68a", "#fbcfe8", "#bfdbfe", "#bbf7d0", "#ddd6fe", "#fecaca", "#ffffff", "#111111"];
export const MAX_BOARD_ITEMS = 5000;
const MAX_POINTS = 20000;

export const boardItems = (doc: Pick<StudioDocument, "board">): BoardItem[] => doc.board?.items ?? [];
export const isBox = (i: BoardItem): i is BoardBox => i.type !== "draw" && i.type !== "link";

export function newBox(type: BoardBoxType, x: number, y: number, color: string): BoardBox {
  const size = type === "note" ? { w: 200, h: 200 } : type === "text" ? { w: 220, h: 48 } : { w: 180, h: 120 };
  return { id: uid("bd"), type, x: Math.round(x), y: Math.round(y), ...size, color, text: "" };
}

const withItems = (doc: StudioDocument, items: BoardItem[]): StudioDocument => ({ ...doc, board: { items }, updatedAt: Date.now() });
export const addItem = (doc: StudioDocument, item: BoardItem): StudioDocument => (boardItems(doc).length >= MAX_BOARD_ITEMS ? doc : withItems(doc, [...boardItems(doc), item]));
export const patchItem = (doc: StudioDocument, id: string, patch: Partial<BoardBox> | Partial<BoardLink>): StudioDocument =>
  withItems(doc, boardItems(doc).map((i) => (i.id === id ? ({ ...i, ...patch } as BoardItem) : i)));

/** Quita elementos; los conectores que colgaban de ellos se van también. */
export function removeItems(doc: StudioDocument, ids: string[]): StudioDocument {
  const gone = new Set(ids);
  const hangs = (e: BoardEnd) => "id" in e && gone.has(e.id);
  return withItems(doc, boardItems(doc).filter((i) => !gone.has(i.id) && !(i.type === "link" && (hangs(i.from) || hangs(i.to)))));
}

export function moveItems(doc: StudioDocument, ids: string[], dx: number, dy: number): StudioDocument {
  const set = new Set(ids);
  const end = (e: BoardEnd): BoardEnd => ("id" in e ? e : { x: e.x + dx, y: e.y + dy });
  return withItems(doc, boardItems(doc).map((i) => {
    if (!set.has(i.id)) return i;
    if (i.type === "draw") return { ...i, points: i.points.map(([x, y]) => [x + dx, y + dy] as [number, number]) };
    if (i.type === "link") return { ...i, from: end(i.from), to: end(i.to) };
    return { ...i, x: i.x + dx, y: i.y + dy };
  }));
}

export interface BoardRect { x: number; y: number; w: number; h: number }
/** Punto del borde de la caja en dirección a `(tx, ty)`. */
function edgePoint(b: BoardBox, tx: number, ty: number): { x: number; y: number } {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const k = b.type === "ellipse" ? 1 / Math.hypot(dx / (b.w / 2), dy / (b.h / 2)) : Math.min(b.w / 2 / Math.abs(dx || 1e-9), b.h / 2 / Math.abs(dy || 1e-9));
  return { x: cx + dx * k, y: cy + dy * k };
}

/** Los dos extremos de un conector ya colocados sobre el borde de lo que unen. */
export function linkPoints(items: BoardItem[], l: BoardLink): { a: { x: number; y: number }; b: { x: number; y: number } } {
  const box = (e: BoardEnd) => ("id" in e ? items.find((i): i is BoardBox => i.id === e.id && isBox(i)) : undefined);
  const center = (e: BoardEnd) => { const b = box(e); return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : "id" in e ? { x: 0, y: 0 } : e; };
  const from = box(l.from), to = box(l.to), ca = center(l.from), cb = center(l.to);
  return { a: from ? edgePoint(from, cb.x, cb.y) : ca, b: to ? edgePoint(to, ca.x, ca.y) : cb };
}

export function boardBounds(items: BoardItem[]): BoardRect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const i of items) {
    if (i.type === "draw") for (const [x, y] of i.points) add(x, y);
    else if (i.type === "link") { const p = linkPoints(items, i); add(p.a.x, p.a.y); add(p.b.x, p.b.y); }
    else { add(i.x, i.y); add(i.x + i.w, i.y + i.h); }
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) } : null;
}

/** Texto ajustado a un ancho aproximado (sirve igual en pantalla y al exportar). */
export function boardLines(text: string, width: number, size = 16): string[] {
  const max = Math.max(1, Math.floor(width / (size * 0.55)));
  const out: string[] = [];
  for (const raw of text.split("\n")) {
    let cur = "";
    for (const word of raw.split(/(?<=\s)/)) {
      if (cur && (cur + word).trimEnd().length > max) { out.push(cur.trimEnd()); cur = ""; }
      cur += word;
      while (cur.trimEnd().length > max) { out.push(cur.slice(0, max)); cur = cur.slice(max); }
    }
    out.push(cur.trimEnd());
  }
  return out;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export const inkOn = (fill: string) => (fill === "#111111" ? "#ffffff" : "#111111");
export const drawPath = (d: BoardDraw) => (d.points.length === 1 ? `M${d.points[0][0]} ${d.points[0][1]}l0.1 0` : "M" + d.points.map(([x, y]) => `${x} ${y}`).join(" L"));

/** La pizarra entera como SVG (con un margen alrededor). */
export function boardSvg(items: BoardItem[], margin = 32): { svg: string; width: number; height: number } | null {
  const b = boardBounds(items);
  if (!b) return null;
  const width = Math.ceil(b.w + margin * 2), height = Math.ceil(b.h + margin * 2);
  const parts = items.map((i) => {
    if (i.type === "draw") return `<path d="${drawPath(i)}" fill="none" stroke="${esc(i.color)}" stroke-width="${i.width}" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (i.type === "link") {
      const { a, b: c } = linkPoints(items, i);
      const ang = Math.atan2(c.y - a.y, c.x - a.x), h = 12;
      const head = [[c.x, c.y], [c.x - h * Math.cos(ang - 0.45), c.y - h * Math.sin(ang - 0.45)], [c.x - h * Math.cos(ang + 0.45), c.y - h * Math.sin(ang + 0.45)]];
      return `<path d="M${a.x} ${a.y}L${c.x} ${c.y}" stroke="${esc(i.color)}" stroke-width="2" fill="none"/><polygon points="${head.map((p) => p.join(",")).join(" ")}" fill="${esc(i.color)}"/>`;
    }
    const shape = i.type === "text" ? "" : i.type === "ellipse"
      ? `<ellipse cx="${i.x + i.w / 2}" cy="${i.y + i.h / 2}" rx="${i.w / 2}" ry="${i.h / 2}" fill="${esc(i.color)}" stroke="#00000022"/>`
      : `<rect x="${i.x}" y="${i.y}" width="${i.w}" height="${i.h}" rx="${i.type === "note" ? 6 : 12}" fill="${esc(i.color)}" stroke="#00000022"/>`;
    const lines = boardLines(i.text, i.w - 24);
    const top = i.type === "note" ? i.y + 28 : i.y + i.h / 2 - ((lines.length - 1) * 20) / 2 + 6;
    const ink = i.type === "text" ? i.color : inkOn(i.color);
    const anchor = i.type === "note" || i.type === "text" ? "start" : "middle";
    const tx = anchor === "start" ? i.x + 12 : i.x + i.w / 2;
    const text = i.text ? lines.map((t, n) => `<text x="${tx}" y="${top + n * 20}" text-anchor="${anchor}" font-family="Inter, system-ui, sans-serif" font-size="16" fill="${esc(ink)}">${esc(t)}</text>`).join("") : "";
    return shape + text;
  });
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${b.x - margin} ${b.y - margin} ${width} ${height}"><rect x="${b.x - margin}" y="${b.y - margin}" width="${width}" height="${height}" fill="#ffffff"/>${parts.join("")}</svg>`, width, height };
}

export function sanitizeBoard(raw: unknown): BoardData | undefined {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { items?: unknown }).items)) return undefined;
  const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-1e7, Math.min(1e7, v)) : d);
  const str = (v: unknown, d: string, max = 5000) => (typeof v === "string" ? v.slice(0, max) : d);
  const color = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : d);
  const end = (v: unknown): BoardEnd => { const o = (v ?? {}) as Record<string, unknown>; return typeof o.id === "string" ? { id: o.id.slice(0, 200) } : { x: num(o.x), y: num(o.y) }; };
  const items: BoardItem[] = [];
  const seen = new Set<string>();
  for (const r of (raw as { items: unknown[] }).items.slice(0, MAX_BOARD_ITEMS)) {
    const o = (r ?? {}) as Record<string, unknown>;
    const id = str(o.id, "", 200);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (o.type === "draw") {
      const points = (Array.isArray(o.points) ? o.points.slice(0, MAX_POINTS) : []).flatMap((p) => (Array.isArray(p) ? [[num(p[0]), num(p[1])] as [number, number]] : []));
      if (points.length) items.push({ id, type: "draw", points, color: color(o.color, "#111111"), width: Math.max(1, Math.min(64, num(o.width, 4))) });
    } else if (o.type === "link") items.push({ id, type: "link", from: end(o.from), to: end(o.to), color: color(o.color, "#111111") });
    else if (o.type === "note" || o.type === "rect" || o.type === "ellipse" || o.type === "text")
      items.push({ id, type: o.type, x: num(o.x), y: num(o.y), w: Math.max(8, num(o.w, 100)), h: Math.max(8, num(o.h, 100)), color: color(o.color, BOARD_COLORS[0]), text: str(o.text, "") });
  }
  return { items };
}
