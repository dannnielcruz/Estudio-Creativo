import type { StudioDocument } from "./types";
import { normalizeUi } from "./ui/normalize";

/**
 * Registro de espacios con datos propios (hoy solo UI/Web; lo temporal vive en `doc.timeline`).
 * Cada espacio que guarda datos en el documento se registra aquí con su
 * clave y su validador; `parseDocument` recorre este registro, de modo que sumar un espacio
 * no obliga a tocar el lector de archivos. Ver docs/adr/0001-integracion-de-espacios.md.
 */
export interface SpaceSlice {
  key: "ui";
  /** Valida/repara lo que vino del archivo. Devuelve undefined si no hay datos. */
  normalize(raw: any, doc: Pick<StudioDocument, "timeline">): unknown;
}

export const SPACE_SLICES: SpaceSlice[] = [
  { key: "ui", normalize: (raw) => normalizeUi(raw) },
];
