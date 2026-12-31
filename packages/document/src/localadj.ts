import { defaultAdjustments, isNeutral, normalizeAdjustments } from "./develop";
import type { Adjustments, StudioDocument } from "./types";
import { uid } from "./ids";
import { resizeMask, unpackMask, type PackedMask } from "./segmask";

/**
 * Ajuste local de Revelado: aplica unos ajustes solo donde lo dice una máscara de degradado, elipse o pincel
 * (Lightroom: ajustes locales). Las coordenadas van normalizadas 0..1 sobre la imagen, para no depender de su resolución.
 */
export type LocalKind = "linear" | "radial" | "brush" | "mask";
export type SubjectKind = "sky" | "person";
export interface BrushStroke { size: number; pts: [number, number][] }
export interface LocalAdjust {
  id: string; kind: LocalKind; enabled: boolean; invert: boolean;
  adj: Adjustments;
  /** Degradado: efecto total en (x0,y0), nulo en (x1,y1). Radial: centro (x0,y0) y radios (x1,y1). */
  x0: number; y0: number; x1: number; y1: number;
  /** 0..100: suavidad del borde (radial y pincel). */
  feather: number;
  strokes: BrushStroke[];
  /** Selección automática (kind "mask"): qué se detectó y su máscara, guardada en el proyecto. */
  subject?: SubjectKind;
  mask?: PackedMask;
}

export const MAX_LOCALS = 12;
export const MAX_STROKES = 200;
export const MAX_STROKE_POINTS = 4000;

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const fin = (v: unknown, d: number, a: number, b: number) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, a, b) : d);

export function newLocal(kind: LocalKind, g: Partial<Pick<LocalAdjust, "x0" | "y0" | "x1" | "y1">> = {}): LocalAdjust {
  const radial = kind === "radial";
  return {
    id: uid("loc"), kind, enabled: true, invert: false, adj: defaultAdjustments(),
    x0: g.x0 ?? 0.5, y0: g.y0 ?? (radial ? 0.5 : 0.25), x1: g.x1 ?? (radial ? 0.25 : 0.5), y1: g.y1 ?? (radial ? 0.25 : 0.75),
    feather: kind === "linear" || kind === "mask" ? 0 : 50, strokes: [],
  };
}

export function sanitizeLocals(raw: unknown): LocalAdjust[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: LocalAdjust[] = [];
  for (const r of raw.slice(0, MAX_LOCALS)) {
    if (!r || typeof r !== "object" || !["linear", "radial", "brush", "mask"].includes((r as LocalAdjust).kind)) continue;
    const l = r as Partial<LocalAdjust>;
    const strokes: BrushStroke[] = [];
    if (l.kind === "brush" && Array.isArray(l.strokes)) {
      for (const s of l.strokes.slice(0, MAX_STROKES)) {
        if (!s || !Array.isArray(s.pts)) continue;
        const pts = s.pts.slice(0, MAX_STROKE_POINTS).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map((p) => [clamp(p[0], -1, 2), clamp(p[1], -1, 2)] as [number, number]);
        if (pts.length) strokes.push({ size: fin(s.size, 0.05, 0.001, 1), pts });
      }
    }
    if (l.kind === "mask" && !(l.mask && unpackMask(l.mask))) continue;
    out.push({
      id: typeof l.id === "string" && l.id ? l.id.slice(0, 80) : uid("loc"), kind: l.kind as LocalKind, enabled: l.enabled !== false, invert: l.invert === true,
      adj: normalizeAdjustments(l.adj), x0: fin(l.x0, 0.5, -1, 2), y0: fin(l.y0, 0.5, -1, 2), x1: fin(l.x1, 0.5, -1, 2), y1: fin(l.y1, 0.5, -1, 2),
      feather: fin(l.feather, 50, 0, 100), strokes,
      ...(l.kind === "mask" ? { subject: l.subject === "person" ? "person" as const : "sky" as const, mask: { w: l.mask!.w, h: l.mask!.h, rle: l.mask!.rle } } : {}),
    });
  }
  return out.length ? out : undefined;
}

/** ¿Algún ajuste local cambia algo? */
export const hasLocalEffect = (ls: LocalAdjust[] | undefined): boolean => !!ls?.some((l) => l.enabled && !isNeutral(l.adj) && (l.kind !== "brush" || l.strokes.length > 0));

/** Máscara 0..255 (w×h) de un ajuste local. */
export function localMask(l: LocalAdjust, w: number, h: number): Uint8ClampedArray {
  const m = new Float32Array(w * h);
  if (l.kind === "linear") {
    const dx = (l.x1 - l.x0) * w, dy = (l.y1 - l.y0) * h, len2 = dx * dx + dy * dy || 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = ((x + 0.5 - l.x0 * w) * dx + (y + 0.5 - l.y0 * h) * dy) / len2;
      const k = clamp(t, 0, 1); m[y * w + x] = 1 - k * k * (3 - 2 * k);
    }
  } else if (l.kind === "radial") {
    const rx = Math.max(1e-3, Math.abs(l.x1)) * w, ry = Math.max(1e-3, Math.abs(l.y1)) * h, cx = l.x0 * w, cy = l.y0 * h, f = clamp(l.feather / 100, 0, 1);
    const inner = 1 - f;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry);
      if (d <= inner) m[y * w + x] = 1; else if (d >= 1) m[y * w + x] = 0; else { const k = (d - inner) / (1 - inner || 1); m[y * w + x] = 1 - k * k * (3 - 2 * k); }
    }
  } else if (l.kind === "mask") {
    const src = l.mask ? unpackMask(l.mask) : null;
    if (src) { const r = resizeMask(src, l.mask!.w, l.mask!.h, w, h); for (let i = 0; i < m.length; i++) m[i] = r[i] / 255; }
  } else {
    const f = clamp(l.feather / 100, 0, 1), side = Math.max(w, h);
    for (const s of l.strokes) {
      const r = Math.max(1, (s.size * side) / 2), step = Math.max(1, r / 4);
      const stamp = (px: number, py: number) => {
        const x0 = Math.max(0, Math.floor(px - r)), x1 = Math.min(w - 1, Math.ceil(px + r)), y0 = Math.max(0, Math.floor(py - r)), y1 = Math.min(h - 1, Math.ceil(py + r));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const d = Math.hypot(x + 0.5 - px, y + 0.5 - py) / r; if (d >= 1) continue;
          const inner = 1 - f; const v = d <= inner ? 1 : 1 - ((d - inner) / (1 - inner || 1)) ** 2 * (3 - 2 * ((d - inner) / (1 - inner || 1)));
          if (v > m[y * w + x]) m[y * w + x] = v;
        }
      };
      let prev: [number, number] | null = null;
      for (const p of s.pts) {
        const px = p[0] * w, py = p[1] * h;
        if (prev) { const n = Math.ceil(Math.hypot(px - prev[0], py - prev[1]) / step); for (let i = 1; i <= n; i++) stamp(prev[0] + ((px - prev[0]) * i) / n, prev[1] + ((py - prev[1]) * i) / n); } else stamp(px, py);
        prev = [px, py];
      }
    }
  }
  const out = new Uint8ClampedArray(w * h);
  for (let i = 0; i < out.length; i++) out[i] = Math.round((l.invert ? 1 - m[i] : m[i]) * 255);
  return out;
}

// ---------- Edición ----------
type Raster = Extract<StudioDocument["layers"][number], { kind: "raster" }>;
const mapLayer = (doc: StudioDocument, id: string, f: (l: Raster) => Raster): StudioDocument => ({ ...doc, layers: doc.layers.map((l) => (l.id === id && l.kind === "raster" ? f(l) : l)) });

export function addLocal(doc: StudioDocument, layerId: string, l: LocalAdjust): StudioDocument {
  return mapLayer(doc, layerId, (r) => ((r.local?.length ?? 0) >= MAX_LOCALS ? r : { ...r, local: [...(r.local ?? []), l] }));
}
export function updateLocal(doc: StudioDocument, layerId: string, id: string, patch: Partial<LocalAdjust>): StudioDocument {
  return mapLayer(doc, layerId, (r) => ({ ...r, local: (r.local ?? []).map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
}
export function removeLocal(doc: StudioDocument, layerId: string, id: string): StudioDocument {
  return mapLayer(doc, layerId, (r) => { const local = (r.local ?? []).filter((l) => l.id !== id); const { local: _o, ...rest } = r; return local.length ? { ...r, local } : rest; });
}
export function addBrushStroke(doc: StudioDocument, layerId: string, id: string, stroke: BrushStroke): StudioDocument {
  return mapLayer(doc, layerId, (r) => ({ ...r, local: (r.local ?? []).map((l) => (l.id === id && l.strokes.length < MAX_STROKES ? { ...l, strokes: [...l.strokes, { size: stroke.size, pts: stroke.pts.slice(0, MAX_STROKE_POINTS) }] } : l)) }));
}
