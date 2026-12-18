import { BLEND_MODES, type Layer, type StudioDocument, type Timeline } from "./types";
import { pruneAssets } from "./document";
import { SPACE_SLICES } from "./spaces";
import { normalizeTracks } from "./video";
import { newComposition, sanitizeMotion } from "./motion";
import { normalizeAdjustments, isNeutral } from "./develop";

export const FILE_FORMAT = "estudio";
export const FILE_VERSION = 3;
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
  const timeline = migrateTimeline(d, raw.version);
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

/**
 * Migra a la línea de tiempo v3 (reloj, medios, pistas y composiciones en `timeline`).
 * - v1: fps y medios vivían en `video`; `timeline` era un relleno `{fps,duration,tracks}`.
 * - v2: `timeline = {fps, media}`; pistas en `video.tracks`; composiciones en `motion`.
 */
function migrateTimeline(d: any, version: number): Timeline {
  const legacy = version < 3;
  const num = (n: unknown) => (typeof n === "number" && n >= 1 && n <= 240 ? n : null);
  const fps = (legacy ? num(d.video?.fps) : null) ?? num(d.timeline?.fps) ?? 30;
  const m = d.timeline?.media ?? (legacy ? d.video?.media : undefined);
  const media = m && typeof m === "object" && !Array.isArray(m) ? m : {};
  const rawTracks = legacy ? d.video?.tracks : d.timeline?.tracks;
  const tracks = normalizeTracks({ tracks: rawTracks }, fps, media);
  const rawMotion = legacy ? d.motion : { comps: d.timeline?.comps, activeId: d.timeline?.activeComp };
  const motion = sanitizeMotion(rawMotion);
  const comps = motion?.comps ?? [newComposition("Composición 1", fps)];
  return { fps, media, tracks, comps, activeComp: motion?.activeId ?? comps[0].id };
}
