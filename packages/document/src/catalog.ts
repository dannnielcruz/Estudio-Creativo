import { updateLayer } from "./document";
import { normalizeAdjustments, isNeutral, setLayerAdjustments, defaultAdjustments } from "./develop";
import type { Adjustments, RasterLayer, StudioDocument } from "./types";

/** Metadatos de catálogo de una foto (ADR 0052). Todo opcional: ausente = sin valorar, sin marca, sin etiqueta. */
export type CatalogFlag = "pick" | "reject";
export type CatalogLabel = "red" | "yellow" | "green" | "blue" | "purple";
export const CATALOG_LABELS: { id: CatalogLabel; label: string; color: string }[] = [
  { id: "red", label: "Rojo", color: "#ef4444" }, { id: "yellow", label: "Amarillo", color: "#eab308" }, { id: "green", label: "Verde", color: "#22c55e" },
  { id: "blue", label: "Azul", color: "#3b82f6" }, { id: "purple", label: "Morado", color: "#a855f7" },
];
export interface PhotoMeta { rating?: number; flag?: CatalogFlag; label?: CatalogLabel; tags?: string[] }

export const isCatalogPhoto = (l: { kind: string; assetId?: string | null; adjustsBelow?: boolean }): l is RasterLayer => l.kind === "raster" && !!l.assetId && !l.adjustsBelow;
export const catalogPhotos = (doc: StudioDocument): RasterLayer[] => doc.layers.filter(isCatalogPhoto);

const clean = (m: PhotoMeta): PhotoMeta | undefined => {
  const out: PhotoMeta = {};
  if (m.rating && m.rating > 0) out.rating = Math.min(5, Math.max(1, Math.round(m.rating)));
  if (m.flag === "pick" || m.flag === "reject") out.flag = m.flag;
  if (m.label && CATALOG_LABELS.some((l) => l.id === m.label)) out.label = m.label;
  const tags = [...new Set((m.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 24);
  if (tags.length) out.tags = tags;
  return Object.keys(out).length ? out : undefined;
};
export const metaOf = (l: RasterLayer): PhotoMeta => l.meta ?? {};

/** Cambia los metadatos de varias fotos a la vez. `null` en un campo lo borra. */
export function setPhotoMeta(doc: StudioDocument, ids: string[], patch: { rating?: number | null; flag?: CatalogFlag | null; label?: CatalogLabel | null; addTags?: string[]; removeTags?: string[] }): StudioDocument {
  let d = doc;
  for (const id of ids) {
    const l = d.layers.find((x) => x.id === id);
    if (!l || l.kind !== "raster") continue;
    const m = { ...metaOf(l) };
    if (patch.rating !== undefined) m.rating = patch.rating ?? 0;
    if (patch.flag !== undefined) m.flag = patch.flag ?? undefined;
    if (patch.label !== undefined) m.label = patch.label ?? undefined;
    if (patch.addTags || patch.removeTags) {
      const drop = new Set((patch.removeTags ?? []).map((t) => t.trim().toLowerCase()));
      m.tags = [...(m.tags ?? []), ...(patch.addTags ?? [])].filter((t) => !drop.has(t.trim().toLowerCase()));
    }
    d = updateLayer<RasterLayer>(d, id, { meta: clean(m) });
  }
  return d;
}

export interface CatalogFilter { minRating?: number; flag?: CatalogFlag | "any" | null; label?: CatalogLabel | null; tag?: string; edited?: boolean | null; text?: string }
export const emptyFilter = (f: CatalogFilter) => !f.minRating && !f.flag && !f.label && !f.tag && f.edited == null && !f.text;

export function filterPhotos(photos: RasterLayer[], f: CatalogFilter): RasterLayer[] {
  return photos.filter((l) => {
    const m = metaOf(l);
    if (f.minRating && (m.rating ?? 0) < f.minRating) return false;
    if (f.flag === "any" ? !m.flag : f.flag && m.flag !== f.flag) return false;
    if (f.label && m.label !== f.label) return false;
    if (f.tag && !(m.tags ?? []).includes(f.tag.trim().toLowerCase())) return false;
    if (f.edited != null && f.edited !== (!!l.adjustments && !isNeutral(l.adjustments))) return false;
    if (f.text && !l.name.toLowerCase().includes(f.text.trim().toLowerCase()) && !(m.tags ?? []).some((t) => t.includes(f.text!.trim().toLowerCase()))) return false;
    return true;
  });
}
export const allTags = (photos: RasterLayer[]): string[] => [...new Set(photos.flatMap((l) => metaOf(l).tags ?? []))].sort();

// ---------- Sincronización de ajustes en lote ----------

/** Grupos de ajustes que se pueden copiar o sincronizar por separado. */
export type SettingGroup = "light" | "color" | "curves" | "hsl" | "detail" | "grade" | "effects" | "lens";
export const SETTING_GROUPS: { id: SettingGroup; label: string; keys: (keyof Adjustments)[] }[] = [
  { id: "light", label: "Luz", keys: ["exposure", "contrast", "highlights", "shadows", "whites", "blacks"] },
  { id: "color", label: "Color", keys: ["temperature", "tint", "vibrance", "saturation"] },
  { id: "curves", label: "Curvas", keys: ["curves"] },
  { id: "hsl", label: "Mezclador de color", keys: ["hsl"] },
  { id: "detail", label: "Detalle", keys: ["clarity", "texture", "dehaze", "sharpen", "denoise"] },
  { id: "grade", label: "Graduación de color", keys: ["toneShadowHue", "toneShadowSat", "toneHighHue", "toneHighSat", "wheels"] },
  { id: "effects", label: "Grano y viñeta", keys: ["grain", "vignette"] },
  { id: "lens", label: "Corrección de lente", keys: ["lensDistortion", "lensVignette", "lensCa"] },
];
export const ALL_GROUPS = SETTING_GROUPS.map((g) => g.id);

/** Toma de `from` solo los grupos pedidos y deja el resto de `base` como estaba. */
export function mergeGroups(base: Adjustments | undefined, from: Adjustments, groups: SettingGroup[]): Adjustments {
  const out = normalizeAdjustments(base) as unknown as Record<string, unknown>;
  const src = normalizeAdjustments(from) as unknown as Record<string, unknown>;
  for (const g of SETTING_GROUPS) if (groups.includes(g.id)) for (const k of g.keys) out[k] = src[k];
  return normalizeAdjustments(out as unknown as Adjustments);
}

/** Pega (o sincroniza) los grupos elegidos de `from` en cada foto de `ids`. Devuelve el documento nuevo. */
export function syncSettings(doc: StudioDocument, from: Adjustments | undefined, ids: string[], groups: SettingGroup[] = ALL_GROUPS): StudioDocument {
  const src = from ?? defaultAdjustments();
  let d = doc;
  for (const id of ids) {
    const l = d.layers.find((x) => x.id === id);
    if (!l || !isCatalogPhoto(l)) continue;
    d = setLayerAdjustments(d, id, mergeGroups(l.adjustments, src, groups));
  }
  return d;
}

/** Quita los ajustes de revelado de varias fotos (solo los grupos pedidos). */
export function resetSettings(doc: StudioDocument, ids: string[], groups: SettingGroup[] = ALL_GROUPS): StudioDocument {
  return syncSettings(doc, defaultAdjustments(), ids, groups);
}
