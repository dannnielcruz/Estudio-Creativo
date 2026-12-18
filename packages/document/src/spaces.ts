import type { StudioDocument } from "./types";
import { normalizeVideo } from "./video";
import { normalizeUi } from "./ui/normalize";
import { sanitizeMotion } from "./motion";

/**
 * Registro de espacios. Cada espacio que guarda datos en el documento se registra aquí con su
 * clave y su validador; `parseDocument` recorre este registro, de modo que sumar un espacio
 * no obliga a tocar el lector de archivos. Ver docs/adr/0001-integracion-de-espacios.md.
 */
export interface SpaceSlice {
  key: "video" | "motion" | "ui";
  /** Valida/repara lo que vino del archivo. Devuelve undefined si no hay datos. */
  normalize(raw: any, doc: Pick<StudioDocument, "timeline">): unknown;
}

export const SPACE_SLICES: SpaceSlice[] = [
  { key: "video", normalize: (raw, d) => normalizeVideo(raw, d.timeline.fps, d.timeline.media) },
  { key: "motion", normalize: (raw) => sanitizeMotion(raw) },
  { key: "ui", normalize: (raw) => normalizeUi(raw) },
];
