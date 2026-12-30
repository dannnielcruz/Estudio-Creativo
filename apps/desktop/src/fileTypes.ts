/** Formatos que la app puede abrir desde el sistema. La lista vive en `file-types.json`. */
import types from "../file-types.json";

export type FileKind = "project" | "psd" | "image" | "svg" | "eps" | "raw" | "video" | "audio";

const extensionOf = (name: string) => name.slice(name.lastIndexOf(".") + 1).toLowerCase();
const groupOf = (name: string) => types.groups.find((g) => g.ext.includes(extensionOf(name)));

export const FILE_EXTENSIONS: string[] = types.groups.flatMap((g) => g.ext);
export const fileKind = (name: string) => (groupOf(name)?.open ?? null) as FileKind | null;

/** Las extensiones cuyo tipo no es el primero de su grupo. */
const OWN_MIME: Record<string, string> = { m4v: "video/x-m4v", mov: "video/quicktime", webm: "video/webm", mkv: "video/x-matroska", wav: "audio/wav", m4a: "audio/mp4", aac: "audio/aac", flac: "audio/flac", aif: "audio/x-aiff", aiff: "audio/x-aiff", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/opus" };
/** Tipo MIME según la extensión: un archivo leído del disco llega sin tipo. */
export function mimeFor(name: string): string {
  const group = groupOf(name);
  return group ? (OWN_MIME[extensionOf(name)] ?? group.mime[0]) : "";
}
