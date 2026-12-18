import { openProject, writeProjectPackage, type OpenedProject, type StudioDocument } from "@estudio/document";
import { materializeSources } from "./raster";
import { hasMedia, hydrateMedia, mediaBlob } from "./video/mediaStore";

/**
 * Guardar y abrir proyectos `.estudio` (paquete zip). Independiente de dónde vengan o vayan los bytes:
 * el navegador, un diálogo de Tauri o un doble clic del sistema llaman a las mismas funciones.
 */
export interface BuiltProject { blob: Blob; includedMedia: number; skippedMedia: string[] }

export async function buildProjectFile(doc: StudioDocument): Promise<BuiltProject> {
  await materializeSources(doc); // capas de pintura: PNG perezoso
  const ids = Object.keys(doc.timeline.media);
  if (ids.length) await hydrateMedia(doc.timeline.media);
  const media: Record<string, Uint8Array> = {};
  for (const id of ids) {
    if (!hasMedia(id)) continue;
    media[id] = new Uint8Array(await mediaBlob(id)!.arrayBuffer());
  }
  const r = await writeProjectPackage(doc, { media });
  return { blob: new Blob([r.bytes as BlobPart], { type: "application/zip" }), includedMedia: r.includedMedia.length, skippedMedia: r.skippedMedia };
}

export const readProjectBytes = (bytes: Uint8Array): Promise<OpenedProject> => openProject(bytes);
