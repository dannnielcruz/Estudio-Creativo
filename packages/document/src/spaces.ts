import type { StudioDocument } from "./types";
import { normalizeUi } from "./ui/normalize";
import { normalizeBrand } from "./content/brand";
import { normalizeContent } from "./content/social";

/**
 * Registro de espacios con datos propios (UI/Web, kit de marca y Contenido; lo temporal vive en `doc.timeline`).
 * Cada espacio que guarda datos en el documento se registra aquí con su
 * clave y su validador; `parseDocument` recorre este registro, de modo que sumar un espacio
 * no obliga a tocar el lector de archivos. Ver docs/adr/0001-integracion-de-espacios.md.
 */
export interface SpaceSlice {
  key: "ui" | "brand" | "content";
  /** Valida/repara lo que vino del archivo. Devuelve undefined si no hay datos. */
  normalize(raw: any, doc: Pick<StudioDocument, "timeline" | "assets" | "artboards">): unknown;
}

export const SPACE_SLICES: SpaceSlice[] = [
  { key: "ui", normalize: (raw) => normalizeUi(raw) },
  { key: "brand", normalize: (raw, doc) => normalizeBrand(raw, doc.assets) },
  { key: "content", normalize: (raw, doc) => normalizeContent(raw, doc) },
];
