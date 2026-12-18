import { BLEND_MODES, type Layer, type StudioDocument } from "./types";
import { pruneAssets } from "./document";
import { SPACE_SLICES } from "./spaces";
import type { MediaItem } from "./video";
import { normalizeAdjustments, isNeutral } from "./develop";

export const FILE_FORMAT = "estudio";
export const FILE_VERSION = 2;
export const FILE_EXTENSION = "estudio";

export interface StudioFile {
  format: typeof FILE_FORMAT;
  version: number;
  savedAt: number;
  document: StudioDocument;
}

export function serializeDocument(doc: StudioDocument): string {
  const file: StudioFile = {
    format: FILE_FORMAT, version: FILE_VERSION, savedAt: Date.now(),
    document: pruneAssets(doc),
  };
  return JSON.stringify(file);
}

export class InvalidFileError extends Error {}

export function parseDocument(text: string): StudioDocument {
  let raw: any;
  try { raw = JSON.parse(text); } catch { throw new InvalidFileError("El archivo no es un proyecto válido."); }
  if (!raw || raw.format !== FILE_FORMAT) throw new InvalidFileError("Este archivo no es un proyecto de Estudio Creativo.");
  if (typeof raw.version !== "number" || raw.version > FILE_VERSION)
    throw new InvalidFileError("El proyecto fue creado con una versión más nueva de la app.");
  const d = raw.document;
  if (!d || typeof d.width !== "number" || typeof d.height !== "number" || !Array.isArray(d.layers))
    throw new InvalidFileError("El proyecto está dañado.");
  const layers: Layer[] = d.layers.map((l: any) => {
    const layer: any = {
      visible: true, locked: false, opacity: 1, x: 0, y: 0, ...l,
      blendMode: BLEND_MODES.includes(l.blendMode) ? l.blendMode : "normal",
    };
    if (layer.kind === "raster") {
      if (layer.adjustments) {
        const adj = normalizeAdjustments(layer.adjustments);
        if (isNeutral(adj)) delete layer.adjustments; else layer.adjustments = adj;
      } else delete layer.adjustments;
    } else if (layer.kind === "path") {
      layer.subpaths = Array.isArray(layer.subpaths) ? layer.subpaths : [];
      layer.dash = Array.isArray(layer.dash) ? layer.dash : [];
      layer.cap ??= "butt"; layer.join ??= "miter"; layer.miterLimit ??= 4; layer.fillRule ??= "nonzero";
      layer.strokeWidth ??= 0; layer.fill ??= null; layer.stroke ??= null;
    }
    return layer as Layer;
  });
  const timeline = migrateTimeline(d);
  const doc: StudioDocument = {
    id: d.id, name: d.name ?? "Sin título", width: d.width, height: d.height,
    background: d.background ?? null, layers,
    artboards: d.artboards ?? [], assets: d.assets ?? {},
    timeline,
    createdAt: d.createdAt ?? Date.now(), updatedAt: d.updatedAt ?? Date.now(),
  };
  for (const slice of SPACE_SLICES) {
    if (d[slice.key]) (doc as any)[slice.key] = slice.normalize(d[slice.key], doc);
  }
  return doc;
}

/** v1 guardaba fps y medios dentro de `video` y un `timeline` de relleno; v2 los tiene en `timeline`. */
function migrateTimeline(d: any): { fps: number; media: Record<string, MediaItem> } {
  const num = (n: unknown) => (typeof n === "number" && n >= 1 && n <= 240 ? n : null);
  const fps = num(d.video?.fps) ?? num(d.timeline?.fps) ?? 30;
  const m = d.timeline?.media ?? d.video?.media;
  const media = m && typeof m === "object" && !Array.isArray(m) ? m : {};
  return { fps, media };
}
