import { FILE_FORMAT, FILE_VERSION, LEGACY_JSON_VERSION } from "../serialize";
import { InvalidFileError, NewerVersionError, assertSane, isRec, validateDocument } from "./check";
import { readProjectPackage, type OpenedProject } from "./package";

const isZip = (b: Uint8Array) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5) && (b[3] === 4 || b[3] === 6);

export const EMPTY_FILE_MESSAGE = "Este archivo está vacío (0 bytes): el guardado no se completó. En el equipo donde lo creaste, ábrelo desde Recientes y guárdalo de nuevo.";

/**
 * Punto único para abrir un proyecto, sin importar de dónde vengan los bytes (navegador, Tauri, doble clic).
 * Acepta el paquete zip actual y los JSON heredados v1–v3 (migración automática).
 * Si el archivo es de una versión más nueva, devuelve `readOnly` en lugar de fallar.
 */
export async function openProject(bytes: Uint8Array): Promise<OpenedProject> {
  if (bytes.length === 0) throw new InvalidFileError(EMPTY_FILE_MESSAGE, "not-project");
  if (isZip(bytes)) return readProjectPackage(bytes);
  if (bytes.length > 1024 * 1024 * 1024) throw new InvalidFileError("El archivo es demasiado grande para abrirse.", "too-large");
  let raw: unknown;
  try { raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { throw new InvalidFileError("El archivo no es un proyecto válido.", "not-project"); }
  if (!isRec(raw) || raw.format !== FILE_FORMAT) throw new InvalidFileError("Este archivo no es un proyecto de Estudio Creativo.", "not-project");
  const version = raw.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) throw new InvalidFileError("El archivo no indica su versión: está dañado.");
  if (!isRec(raw.document)) throw new InvalidFileError("El proyecto está dañado: no contiene el documento.");
  assertSane(raw);
  const newer = version > LEGACY_JSON_VERSION;
  let doc;
  try { doc = validateDocument(raw.document, Math.min(version, LEGACY_JSON_VERSION)); }
  catch (e) {
    if (newer) throw new InvalidFileError(`Este proyecto es de una versión más nueva de la app (formato ${version}) y esta versión no puede ni mostrarlo. El archivo no se modificó.`, "unsupported");
    throw e;
  }
  return {
    doc, media: [], fonts: [], missingMedia: Object.keys(doc.timeline.media), warnings: [],
    migratedFrom: newer ? null : version,
    readOnly: newer ? { fileVersion: version, message: new NewerVersionError(version, FILE_VERSION).message } : null,
  };
}

export async function openProjectText(text: string): Promise<OpenedProject> { return openProject(new TextEncoder().encode(text)); }
