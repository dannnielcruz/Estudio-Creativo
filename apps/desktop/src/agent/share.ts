/** Qué saldría del equipo al sacar una copia para un agente (ADR 0080): se enseña antes de generarla. */
import type { StudioDocument } from "@estudio/document";
import { fontsForSave, missingFonts } from "../projectFonts";
import { materializeSources } from "../raster";
import { hasMedia, hydrateMedia, mediaBlob } from "../video/mediaStore";

export interface CopyContents {
  project: string;
  images: { count: number; bytes: number };
  media: { name: string; bytes: number }[];
  /** Medios del proyecto que este equipo no tiene: no viajan. */
  absent: string[];
  fonts: string[];
  /** Fuentes que no viajan (su licencia no lo permite o no están aquí): el agente vería otra letra. */
  missing: string[];
}

export async function copyContents(doc: StudioDocument): Promise<CopyContents> {
  await materializeSources(doc);
  if (Object.keys(doc.timeline.media).length) await hydrateMedia(doc.timeline.media);
  const items = Object.values(doc.timeline.media);
  const assets = Object.values(doc.assets);
  const { fonts, restricted } = await fontsForSave(doc);
  return {
    project: doc.name,
    images: { count: assets.length, bytes: assets.reduce((n, a) => n + Math.floor((a.src.length - a.src.indexOf(",") - 1) * 0.75), 0) },
    media: items.filter((m) => hasMedia(m.id)).map((m) => ({ name: m.name, bytes: mediaBlob(m.id)!.size })),
    absent: items.filter((m) => !hasMedia(m.id)).map((m) => m.name),
    fonts: [...new Set(fonts.map((f) => f.family))],
    missing: [...new Set([...restricted, ...missingFonts(doc)])],
  };
}

export const fileSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toLocaleString("es-MX", { maximumFractionDigits: 1 })} MB`;
