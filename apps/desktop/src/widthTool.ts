import {
  normalizeWidths, presetWidths, reverseWidths, setPathStyle, widthFunction, locateOnPath, pointOnPath,
  type PathLayer, type StudioDocument, type WidthPoint,
} from "@estudio/document";
import { create } from "zustand";
import { useApp } from "./store";
import { useVector } from "./vectorStore";

/** Herramienta de anchura de Vector (ADR 0132): punto elegido, perfiles guardados y ediciones. */

export interface SavedProfile { id: string; name: string; widths: WidthPoint[] }
const KEY = "estudio.widthprofiles.v1";

function readSaved(): SavedProfile[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((p) => {
      const widths = Array.isArray(p?.widths) ? normalizeWidths((p.widths as WidthPoint[]).filter((w) => [w?.t, w?.l, w?.r].every(Number.isFinite))) : undefined;
      return widths && typeof p.id === "string" && typeof p.name === "string" ? [{ id: p.id, name: p.name.slice(0, 60), widths }] : [];
    });
  } catch { return []; }
}

interface WidthState {
  /** punto de ancho elegido en la capa principal */
  point: number | null;
  /** arrastrar un asa cambia solo su lado (equivale a Alt) */
  oneSide: boolean;
  /** el Lápiz usa la presión del lápiz (S Pen, tableta) como ancho */
  pressure: boolean;
  saved: SavedProfile[];
  set(p: Partial<Pick<WidthState, "point" | "oneSide" | "pressure">>): void;
  save(name: string, widths: WidthPoint[]): void;
  remove(id: string): void;
}

const store = (saved: SavedProfile[]) => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* sin almacenamiento: dura lo que la sesión */ } return saved; };

export const useWidth = create<WidthState>((set, get) => ({
  point: null, oneSide: false, pressure: true, saved: readSaved(),
  set: (p) => set(p),
  save: (name, widths) => set({ saved: store([...get().saved, { id: `w${Date.now().toString(36)}`, name: name.trim().slice(0, 60) || `Mi perfil ${get().saved.length + 1}`, widths }]) }),
  remove: (id) => set({ saved: store(get().saved.filter((p) => p.id !== id)) }),
}));

useVector.subscribe((s, p) => { if (s.sel !== p.sel && useWidth.getState().point !== null) useWidth.getState().set({ point: null }); });

const paths = (d: StudioDocument, ids: string[]) => d.layers.filter((l): l is PathLayer => l.kind === "path" && ids.includes(l.id));
export const widthLayer = (d: StudioDocument | null, sel: string[]): PathLayer | undefined => (d ? paths(d, sel).at(-1) : undefined);

/** Puntos de partida al añadir el primero: los extremos con el grosor normal, para que el cambio sea local. */
export const startWidths = (l: PathLayer): WidthPoint[] => l.widths ?? [{ t: 0, l: 1, r: 1 }, { t: 1, l: 1, r: 1 }];

/** Inserta un punto en `t` con el ancho que ya tiene el trazo ahí (no cambia la forma). */
export function insertPoint(widths: WidthPoint[], t: number): { widths: WidthPoint[]; index: number } {
  const w = widthFunction(widths)(t), point = { t, l: w.l, r: w.r };
  const next = normalizeWidths([...widths, point])!;
  return { widths: next, index: next.findIndex((p) => p.t === t) };
}

/** Cambia un punto y devuelve dónde quedó (moverlo puede reordenar la lista). */
export function patchPoint(widths: WidthPoint[], index: number, patch: Partial<WidthPoint>): { widths: WidthPoint[]; index: number } {
  const point = { ...widths[index], ...patch };
  const next = normalizeWidths(widths.map((p, i) => (i === index ? point : p)))!;
  const clamped = Math.min(1, Math.max(0, point.t));
  const at = next.findIndex((p, i) => p.t === clamped && (i >= index || p.t !== widths[i]?.t));
  return { widths: next, index: at < 0 ? index : at };
}

export function applyWidths(widths: WidthPoint[] | undefined, label: string, live = false) {
  const st = useApp.getState(), sel = useVector.getState().sel;
  const ids = paths(st.doc!, sel).map((l) => l.id);
  if (!ids.length) return;
  const patch = { widths: normalizeWidths(widths) };
  if (live) st.preview((d) => setPathStyle(d, ids, patch)); else st.commit(label, (d) => setPathStyle(d, ids, patch));
}

export function applyProfile(id: string) {
  useWidth.getState().set({ point: null });
  if (id === "uniform") return applyWidths(undefined, "Ancho uniforme");
  const w = presetWidths(id) ?? useWidth.getState().saved.find((p) => p.id === id)?.widths;
  if (w) applyWidths(w, "Perfil de ancho");
}

export function flipProfile() {
  const l = widthLayer(useApp.getState().doc, useVector.getState().sel);
  if (!l?.widths) return;
  useWidth.getState().set({ point: null });
  applyWidths(reverseWidths(l.widths), "Invertir perfil de ancho");
}

/** Borra el punto elegido. Devuelve false si no había ninguno (Supr sigue su camino normal). */
export function removeWidthPoint(): boolean {
  const st = useApp.getState(), at = useWidth.getState().point;
  const l = widthLayer(st.doc, useVector.getState().sel);
  if (st.wsUi.vector.tool !== "width" || at === null || !l?.widths?.[at]) return false;
  useWidth.getState().set({ point: null });
  applyWidths(l.widths.filter((_, i) => i !== at), "Borrar punto de ancho");
  return true;
}

// ---------- Geometría de las asas (coordenadas de documento) ----------

export interface WidthHandle { layer: PathLayer; sub: number; index: number; t: number; c: { x: number; y: number }; l: { x: number; y: number }; r: { x: number; y: number } }

export function widthHandles(d: StudioDocument, sel: string[]): WidthHandle[] {
  return paths(d, sel).filter((l) => l.widths && l.stroke && !l.locked).flatMap((layer) =>
    layer.subpaths.flatMap((sp, sub) => layer.widths!.flatMap((w, index) => {
      const p = pointOnPath(sp, w.t);
      if (!p) return [];
      const h = layer.strokeWidth / 2, c = { x: layer.x + p.x, y: layer.y + p.y };
      return [{ layer, sub, index, t: w.t, c, l: { x: c.x + p.nx * h * w.l, y: c.y + p.ny * h * w.l }, r: { x: c.x - p.nx * h * w.r, y: c.y - p.ny * h * w.r } }];
    })));
}

export interface WidthDrag { id: string; sub: number; index: number; part: "t" | "l" | "r" | "new"; widths: WidthPoint[]; offset0: number; moved: boolean }

/** Qué se agarra al pulsar en `p`: un asa existente o un punto nuevo sobre el trazado. `reach` en unidades de documento. */
export function grabWidth(d: StudioDocument, sel: string[], p: { x: number; y: number }, reach: number): WidthDrag | null {
  const offset = (l: PathLayer, sub: number) => locateOnPath(l.subpaths[sub], p.x - l.x, p.y - l.y)?.offset ?? 0;
  const near = (q: { x: number; y: number }) => Math.hypot(q.x - p.x, q.y - p.y);
  const hits = widthHandles(d, sel).flatMap((h) => {
    const dc = near(h.c), dl = near(h.l), dr = near(h.r), best = Math.min(dc, dl, dr);
    if (best > reach) return [];
    // en las puntas afinadas las tres bolas coinciden: ahí el arrastre ensancha
    const merged = Math.max(Math.hypot(h.l.x - h.c.x, h.l.y - h.c.y), Math.hypot(h.r.x - h.c.x, h.r.y - h.c.y)) < reach / 2;
    const part: WidthDrag["part"] = merged ? "new" : best === dl && dl < dc ? "l" : best === dr && dr < dc ? "r" : "t";
    return [{ h, part, best }];
  }).sort((a, b) => a.best - b.best);
  if (hits[0]) {
    const { h, part } = hits[0];
    return { id: h.layer.id, sub: h.sub, index: h.index, part, widths: h.layer.widths!, offset0: offset(h.layer, h.sub), moved: false };
  }
  for (const l of paths(d, sel).reverse()) {
    if (!l.stroke || l.strokeWidth <= 0 || l.locked || l.brush) continue;
    for (let sub = 0; sub < l.subpaths.length; sub++) {
      const hit = locateOnPath(l.subpaths[sub], p.x - l.x, p.y - l.y);
      if (!hit) continue;
      const w = widthFunction(startWidths(l))(hit.t);
      if (hit.dist > Math.max(reach, (l.strokeWidth / 2) * Math.max(w.l, w.r) + reach / 2)) continue;
      const made = insertPoint(startWidths(l), hit.t);
      return { id: l.id, sub, index: made.index, part: "new", widths: made.widths, offset0: hit.offset, moved: false };
    }
  }
  return null;
}

/** Nuevo estado de los puntos al arrastrar hasta `p`. */
export function dragWidth(d: StudioDocument, g: WidthDrag, p: { x: number; y: number }, oneSide: boolean): { widths: WidthPoint[]; index: number } {
  const l = d.layers.find((x) => x.id === g.id) as PathLayer;
  const hit = locateOnPath(l.subpaths[g.sub], p.x - l.x, p.y - l.y);
  if (!hit) return { widths: g.widths, index: g.index };
  if (g.part === "t") return patchPoint(g.widths, g.index, { t: hit.t });
  const h = l.strokeWidth / 2, w = g.widths[g.index];
  const delta = g.part === "new" ? Math.abs(hit.offset) - Math.abs(g.offset0) : (g.part === "l" ? 1 : -1) * (hit.offset - g.offset0);
  const grow = (v: number) => Math.round(Math.max(0, v + delta / h) * 100) / 100;
  const side = g.part === "new" ? (hit.offset >= 0 ? "l" : "r") : g.part;
  return patchPoint(g.widths, g.index, oneSide ? { [side]: grow(w[side]) } : { l: grow(w.l), r: grow(w.r) });
}
