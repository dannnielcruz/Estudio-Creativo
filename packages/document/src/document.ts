import { APP_INTER } from "./interfont";
import { uid } from "./ids";
import { runsAfterPatch } from "./textruns";
import { defaultTracks } from "./video";
import { newComposition } from "./motion";
import type {
  Asset, BlendMode, Layer, RasterLayer, ShapeLayer, StudioDocument, TextLayer,
} from "./types";

export function createDocument(opts: {
  name?: string; width?: number; height?: number; background?: string | null;
} = {}): StudioDocument {
  const width = clampSize(opts.width ?? 1920);
  const height = clampSize(opts.height ?? 1080);
  const now = Date.now();
  const comp = newComposition();
  const base: StudioDocument = {
    id: uid("doc"),
    name: opts.name ?? "Sin título",
    width, height,
    background: opts.background === undefined ? "#ffffff" : opts.background,
    layers: [],
    artboards: [{ id: uid("ab"), name: "Mesa 1", x: 0, y: 0, width, height }],
    assets: {},
    timeline: { fps: 30, media: {}, tracks: defaultTracks(), comps: [comp], activeComp: comp.id },
    createdAt: now, updatedAt: now,
  };
  return base;
}

export function clampSize(n: number): number {
  if (!Number.isFinite(n)) return 1024;
  return Math.max(1, Math.min(16384, Math.round(n)));
}

const touch = (d: StudioDocument): StudioDocument => ({ ...d, updatedAt: Date.now() });

export function newRasterLayer(doc: StudioDocument, name = "Capa", assetId: string | null = null,
  size?: { width: number; height: number }): RasterLayer {
  return {
    id: uid("layer"), kind: "raster", name, visible: true, locked: false,
    opacity: 1, blendMode: "normal", x: 0, y: 0,
    assetId, width: size?.width ?? doc.width, height: size?.height ?? doc.height,
  };
}

/** Capa de ajuste (no destructiva): aplica Revelado a las capas de abajo; se puede enmascarar y bajar su opacidad. */
export function newAdjustLayer(doc: StudioDocument, name = "Ajuste"): RasterLayer {
  return { ...newRasterLayer(doc, name, null), adjustsBelow: true };
}

export function newTextLayer(p: Partial<TextLayer> & { x: number; y: number }): TextLayer {
  return {
    id: uid("layer"), kind: "text", name: "Texto", visible: true, locked: false,
    opacity: 1, blendMode: "normal",
    text: "Texto", fontFamily: APP_INTER, fontSize: 64,
    bold: false, italic: false, color: "#111111", align: "left",
    ...p,
  };
}

export function newShapeLayer(p: Partial<ShapeLayer> & { x: number; y: number }): ShapeLayer {
  const shape = p.shape ?? "rect";
  return {
    id: uid("layer"), kind: "shape",
    name: shape === "rect" ? "Rectángulo" : shape === "ellipse" ? "Elipse" : "Línea",
    visible: true, locked: false, opacity: 1, blendMode: "normal",
    shape, width: 200, height: 120,
    fill: shape === "line" ? null : "#6d5efc",
    stroke: shape === "line" ? "#6d5efc" : null,
    strokeWidth: shape === "line" ? 6 : 0, radius: 0,
    ...p,
  };
}

export function getLayer(doc: StudioDocument, id: string | null | undefined): Layer | undefined {
  return id ? doc.layers.find((l) => l.id === id) : undefined;
}

/** Adds a layer above `aboveId` (or at the top). */
export function addLayer(doc: StudioDocument, layer: Layer, aboveId?: string | null): StudioDocument {
  const layers = doc.layers.slice();
  const idx = aboveId ? layers.findIndex((l) => l.id === aboveId) : -1;
  if (idx >= 0) layers.splice(idx + 1, 0, layer); else layers.push(layer);
  return touch({ ...doc, layers });
}

export function removeLayer(doc: StudioDocument, id: string): StudioDocument {
  return touch({ ...doc, layers: doc.layers.filter((l) => l.id !== id) });
}

export function updateLayer<T extends Layer = Layer>(
  doc: StudioDocument, id: string, patch: Partial<T>,
): StudioDocument {
  let changed = false;
  const layers = doc.layers.map((l) => {
    if (l.id !== id) return l;
    changed = true;
    const next = { ...l, ...patch } as Layer;
    // Texto con varios estilos: los tramos siguen al texto escrito y ceden ante un cambio a toda la capa.
    if (l.kind === "text" && next.kind === "text" && l.runs && !("runs" in patch)) {
      const runs = runsAfterPatch(l, patch as Partial<TextLayer>);
      if (runs) next.runs = runs; else delete next.runs;
    }
    if ("opacity" in patch) next.opacity = Math.min(1, Math.max(0, next.opacity));
    return next;
  });
  return changed ? touch({ ...doc, layers }) : doc;
}

export function duplicateLayer(doc: StudioDocument, id: string): { doc: StudioDocument; layer: Layer | null } {
  const src = getLayer(doc, id);
  if (!src) return { doc, layer: null };
  const copy = { ...src, id: uid("layer"), name: `${src.name} copia` } as Layer;
  if (copy.kind === "text") delete copy.nextFrame;
  return { doc: addLayer(doc, copy, id), layer: copy };
}

/** Moves a layer to a new index in the bottom->top array. */
export function moveLayer(doc: StudioDocument, id: string, toIndex: number): StudioDocument {
  const from = doc.layers.findIndex((l) => l.id === id);
  if (from < 0) return doc;
  const to = Math.max(0, Math.min(doc.layers.length - 1, toIndex));
  if (from === to) return doc;
  const layers = doc.layers.slice();
  const [item] = layers.splice(from, 1);
  layers.splice(to, 0, item);
  return touch({ ...doc, layers });
}

export function setBlendMode(doc: StudioDocument, id: string, mode: BlendMode): StudioDocument {
  return updateLayer(doc, id, { blendMode: mode });
}

export function addAsset(doc: StudioDocument, asset: Asset): StudioDocument {
  return { ...doc, assets: { ...doc.assets, [asset.id]: asset } };
}

export function newAsset(src: string, width: number, height: number, mime = "image/png"): Asset {
  return { id: uid("asset"), mime, src, width, height };
}

/** Assets que usa una capa: su imagen (si es de pintura) y su máscara. */
export function layerAssetIds(l: Layer): string[] {
  const ids: string[] = [];
  if (l.kind === "raster" && l.assetId) ids.push(l.assetId);
  if (l.mask) ids.push(l.mask.assetId);
  return ids;
}

/** Removes assets no layer references (keep file size down). */
export function pruneAssets(doc: StudioDocument): StudioDocument {
  const used = new Set<string>();
  for (const l of doc.layers) for (const id of layerAssetIds(l)) used.add(id);
  for (const g of doc.brand?.logos ?? []) used.add(g.assetId);
  for (const c of doc.channels ?? []) used.add(c.assetId);
  const profile = doc.content?.profile; // imágenes importadas al perfil
  if (profile?.avatarAssetId) used.add(profile.avatarAssetId);
  for (const p of profile?.posts ?? []) if (p.assetId) used.add(p.assetId);
  const assets: Record<string, Asset> = {};
  for (const [k, v] of Object.entries(doc.assets)) if (used.has(k)) assets[k] = v;
  return { ...doc, assets };
}

/** Crop canvas to rect (document coords). Layers are shifted; raster layers keep pixels (clipped on render). */
export function cropDocument(doc: StudioDocument, rect: { x: number; y: number; width: number; height: number }): StudioDocument {
  const x = Math.round(rect.x), y = Math.round(rect.y);
  const width = clampSize(rect.width), height = clampSize(rect.height);
  const layers = doc.layers.map((l) => ({ ...l, x: l.x - x, y: l.y - y }) as Layer);
  return touch({
    ...doc, width, height, layers,
    artboards: doc.artboards.length
      ? [{ ...doc.artboards[0], x: 0, y: 0, width, height }, ...doc.artboards.slice(1)]
      : doc.artboards,
  });
}

export function renameDocument(doc: StudioDocument, name: string): StudioDocument {
  return touch({ ...doc, name: name.trim() || "Sin título" });
}

export function normalizeRect(x0: number, y0: number, x1: number, y1: number) {
  return { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) };
}
