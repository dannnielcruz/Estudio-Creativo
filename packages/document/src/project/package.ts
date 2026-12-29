/** Fecha fija (reproducible). fflate valida 1980–2099 con la hora LOCAL: 1980-01-01 UTC cae en 1979 al oeste de UTC y lanza "date not in range". Se usa mitad de 1981 para que sea válida en cualquier zona. */
export const ZIP_MTIME = Date.UTC(1981, 5, 15, 12);
import { unzipSync, zipSync, type Zippable } from "fflate";
import type { StudioDocument } from "../types";
import { pruneAssets } from "../document";
import { FILE_FORMAT, FILE_VERSION, MIN_PACKAGE_VERSION } from "../serialize";
import { InvalidFileError, NewerVersionError, assertSane, isImageMime, isRec, validateDocument } from "./check";
import { bytesToDataUrl, dataUrlToBytes, sha256Hex } from "./base64";
import { LIMITS } from "./limits";
import { fontKey, isSfnt, type ProjectFont } from "./fonts";

/**
 * Paquete `.estudio` v4: un zip con
 *   manifest.json   índice versionado con huella SHA-256 de cada archivo
 *   document.json   el documento (sin imágenes ni medios dentro)
 *   assets/…        imágenes de las capas, como archivos
 *   thumbs/…        miniaturas de los medios
 *   media/…         videos, audios e imágenes del espacio de Video (opcional)
 *   fonts/…         tipografías que usa el proyecto, para otros equipos (desde v41, opcional)
 * Nada va en base64 dentro del paquete.
 */
export type FileKind = "asset" | "thumb" | "media" | "font";
export interface ManifestFile { path: string; kind: FileKind; id: string; mime: string; size: number; sha256: string }
export interface Manifest {
  format: typeof FILE_FORMAT;
  version: number;
  savedAt: number;
  app: { name: string; version?: string };
  document: string;
  files: ManifestFile[];
}

export interface ProjectMedia { id: string; mime: string; bytes: Uint8Array }

export interface OpenedProject {
  doc: StudioDocument;
  /** Tipografías que vinieron dentro del paquete. */
  fonts: ProjectFont[];
  /** Medios que vinieron dentro del paquete. */
  media: ProjectMedia[];
  /** Medios del proyecto cuyos archivos no están en el paquete (hay que reconectarlos). */
  missingMedia: string[];
  /** Si no es null, el archivo es de una versión más nueva: ábrelo solo para ver y no guardes encima. */
  readOnly: { fileVersion: number; message: string } | null;
  /** Versión del formato original si hubo que migrarlo (v1–v3 → actual). */
  migratedFrom: number | null;
  warnings: string[];
}

export const MANIFEST_PATH = "manifest.json";
export const DOCUMENT_PATH = "document.json";
const PATH_RE = /^(assets|thumbs|media|fonts)\/[A-Za-z0-9._-]{1,200}$/;
const enc = new TextEncoder(), dec = new TextDecoder("utf-8", { fatal: true });
const safe = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 100) || "x";
const EXT: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif", "image/bmp": "bmp", "image/svg+xml": "svg",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/ogg": "ogg", "audio/mp4": "m4a", "font/ttf": "ttf", "font/otf": "otf",
};
const extOf = (mime: string, name?: string) => EXT[mime] ?? (name && /\.([A-Za-z0-9]{1,5})$/.exec(name)?.[1].toLowerCase()) ?? "bin";

export interface WriteOptions {
  /** Bytes de los medios a incluir, por id de medio. */
  media?: Record<string, Uint8Array>;
  /** Tipografías a incluir (una cara cada una). */
  fonts?: ProjectFont[];
  appVersion?: string;
  savedAt?: number;
}
export interface WriteResult { bytes: Uint8Array; includedMedia: string[]; skippedMedia: string[] }

export async function writeProjectPackage(input: StudioDocument, opts: WriteOptions = {}): Promise<WriteResult> {
  const doc = pruneAssets(input);
  const files: ManifestFile[] = [];
  const zip: Zippable = {};
  const used = new Set<string>();
  const add = async (kind: FileKind, id: string, mime: string, bytes: Uint8Array, name?: string) => {
    let path = `${kind === "asset" ? "assets" : kind === "thumb" ? "thumbs" : kind === "font" ? "fonts" : "media"}/${safe(id)}.${extOf(mime, name)}`;
    for (let n = 2; used.has(path); n++) path = path.replace(/(-\d+)?(\.[^.]+)$/, `-${n}$2`);
    used.add(path);
    files.push({ path, kind, id, mime, size: bytes.length, sha256: await sha256Hex(bytes) });
    zip[path] = [bytes, { level: 0 }]; // imágenes y video ya vienen comprimidos
  };

  const assets: Record<string, Omit<StudioDocument["assets"][string], "src">> = {};
  for (const a of Object.values(doc.assets)) {
    const { bytes, mime } = dataUrlToBytes(a.src);
    await add("asset", a.id, a.mime || mime, bytes);
    assets[a.id] = { id: a.id, mime: a.mime || mime, width: a.width, height: a.height };
  }

  const media: Record<string, Omit<StudioDocument["timeline"]["media"][string], "thumb">> = {};
  const includedMedia: string[] = [], skippedMedia: string[] = [];
  let mediaTotal = 0;
  for (const [id, m] of Object.entries(doc.timeline.media)) {
    const { thumb, ...rest } = m;
    media[id] = rest;
    if (thumb) { const t = dataUrlToBytes(thumb); await add("thumb", id, t.mime, t.bytes); }
    const bytes = opts.media?.[id];
    if (!bytes) { skippedMedia.push(id); continue; }
    if (mediaTotal + bytes.length > LIMITS.writeMediaBytes) { skippedMedia.push(id); continue; }
    mediaTotal += bytes.length;
    await add("media", id, m.mime, bytes, m.name);
    includedMedia.push(id);
  }

  for (const f of opts.fonts ?? []) await add("font", fontKey({ ...f, family: f.family.slice(0, 190) }), f.bytes[0] === 0x4f ? "font/otf" : "font/ttf", f.bytes);
  // La familia va con sus mayúsculas en el identificador.
  (opts.fonts ?? []).forEach((f, i) => { const entry = files.filter((x) => x.kind === "font")[i]; entry.id = `${f.family.slice(0, 190)}|${f.bold ? 1 : 0}|${f.italic ? 1 : 0}`; });

  const body = { ...doc, assets, timeline: { ...doc.timeline, media } };
  const manifest: Manifest = {
    format: FILE_FORMAT, version: FILE_VERSION, savedAt: opts.savedAt ?? Date.now(),
    app: { name: "estudio-creativo", ...(opts.appVersion ? { version: opts.appVersion } : {}) },
    document: DOCUMENT_PATH, files,
  };
  const all: Zippable = {
    [MANIFEST_PATH]: [enc.encode(JSON.stringify(manifest, null, 2)), { level: 6 }],
    [DOCUMENT_PATH]: [enc.encode(JSON.stringify(body)), { level: 6 }],
    ...zip,
  };
  return { bytes: zipSync(all, { mtime: ZIP_MTIME }), includedMedia, skippedMedia };
}

const corrupt = (msg: string): never => { throw new InvalidFileError(msg); };

function sniffOk(mime: string, b: Uint8Array): boolean {
  const is = (...sig: number[]) => sig.every((x, i) => b[i] === x);
  switch (mime) {
    case "image/png": return is(0x89, 0x50, 0x4e, 0x47);
    case "image/jpeg": return is(0xff, 0xd8, 0xff);
    case "image/gif": return is(0x47, 0x49, 0x46, 0x38);
    case "image/webp": return is(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45;
    default: return true;
  }
}

function readManifest(raw: unknown): Manifest {
  if (!isRec(raw) || raw.format !== FILE_FORMAT) throw new InvalidFileError("Este archivo no es un proyecto de Estudio Creativo.", "not-project");
  const v = raw.version;
  if (typeof v !== "number" || !Number.isInteger(v) || v < MIN_PACKAGE_VERSION) corrupt("El paquete está dañado: su manifiesto no indica una versión válida.");
  const version = v as number;
  if (typeof raw.document !== "string" || !/^[A-Za-z0-9._-]{1,100}\.json$/.test(raw.document)) corrupt("El paquete está dañado: el manifiesto no apunta al documento.");
  if (!Array.isArray(raw.files) || raw.files.length > LIMITS.zipEntries) corrupt("El paquete está dañado: la lista de archivos no es válida.");
  const seen = new Set<string>();
  const files = (raw.files as unknown[]).map((f, i): ManifestFile => {
    if (!isRec(f) || typeof f.path !== "string" || !PATH_RE.test(f.path) || f.path.includes("..")) return corrupt(`El paquete está dañado: la entrada ${i + 1} del manifiesto tiene una ruta no permitida.`);
    if (f.kind !== "asset" && f.kind !== "thumb" && f.kind !== "media" && f.kind !== "font") return corrupt(`El paquete está dañado: «${f.path}» tiene un tipo desconocido.`);
    if (typeof f.id !== "string" || !f.id || f.id.length > 200 || typeof f.mime !== "string" || f.mime.length > 100) return corrupt(`El paquete está dañado: «${f.path}» no tiene identificador o tipo válido.`);
    if (typeof f.size !== "number" || !Number.isInteger(f.size) || f.size < 0) return corrupt(`El paquete está dañado: «${f.path}» no indica su tamaño.`);
    if (typeof f.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(f.sha256)) return corrupt(`El paquete está dañado: «${f.path}» no tiene huella válida.`);
    if (seen.has(f.path)) return corrupt(`El paquete está dañado: «${f.path}» aparece repetido.`);
    seen.add(f.path);
    const cap = f.kind === "media" ? LIMITS.mediaBytes : LIMITS.assetBytes;
    if (f.size > cap) throw new InvalidFileError(`El archivo «${f.path}» es demasiado grande para abrirse.`, "too-large");
    return { path: f.path, kind: f.kind, id: f.id, mime: f.mime, size: f.size, sha256: f.sha256 };
  });
  return { format: FILE_FORMAT, version, savedAt: typeof raw.savedAt === "number" ? raw.savedAt : 0, app: { name: "estudio-creativo" }, document: raw.document as string, files };
}

/** Lee un paquete `.estudio` (v4 o posterior). Verifica huellas, tamaños, rutas y que existan todos los archivos referenciados. */
export async function readProjectPackage(bytes: Uint8Array): Promise<OpenedProject> {
  let entries = 0, total = 0;
  const names = new Set<string>();
  const guard = (name: string, originalSize: number) => {
    if (names.has(name)) corrupt(`El paquete está dañado: «${name}» aparece repetido.`);
    names.add(name);
    if (++entries > LIMITS.zipEntries + 2) throw new InvalidFileError("El paquete tiene demasiados archivos.", "too-large");
    total += originalSize;
    if (total > LIMITS.zipTotalBytes) throw new InvalidFileError("El paquete es demasiado grande para abrirse.", "too-large");
  };
  let first: Record<string, Uint8Array>;
  try {
    first = unzipSync(bytes, { filter: (f) => { if (!f.name.endsWith("/")) guard(f.name, f.originalSize); return f.name === MANIFEST_PATH && f.originalSize <= LIMITS.manifestBytes; } });
  } catch (e) {
    if (e instanceof InvalidFileError) throw e;
    return corrupt("El archivo está dañado o incompleto: no se pudo leer el paquete.");
  }
  if (!first[MANIFEST_PATH]) throw new InvalidFileError("Este archivo no es un proyecto de Estudio Creativo (falta el manifiesto).", "not-project");
  let rawManifest: unknown;
  try { rawManifest = JSON.parse(dec.decode(first[MANIFEST_PATH])); } catch { return corrupt("El paquete está dañado: el manifiesto no se puede leer."); }
  const manifest = readManifest(rawManifest);

  const wanted = new Set([manifest.document, ...manifest.files.map((f) => f.path)]);
  let data: Record<string, Uint8Array>;
  try {
    data = unzipSync(bytes, { filter: (f) => {
      if (!wanted.has(f.name)) return false;
      if (f.name === manifest.document && f.originalSize > LIMITS.documentBytes) throw new InvalidFileError("El documento del proyecto es demasiado grande.", "too-large");
      return true;
    } });
  } catch (e) {
    if (e instanceof InvalidFileError) throw e;
    return corrupt("El archivo está dañado o incompleto: no se pudo leer su contenido.");
  }

  const docBytes = data[manifest.document];
  if (!docBytes) return corrupt("El paquete está dañado: falta el documento del proyecto.");
  for (const f of manifest.files) {
    const b = data[f.path];
    if (!b) throw new InvalidFileError(`Falta «${f.path}» dentro del paquete: el archivo está incompleto o dañado.`, f.kind === "asset" ? "missing-asset" : "corrupt");
    if (b.length !== f.size) corrupt(`El archivo «${f.path}» del paquete está dañado (tamaño distinto al esperado).`);
    if (await sha256Hex(b) !== f.sha256) corrupt(`El archivo «${f.path}» del paquete está dañado (no coincide su huella).`);
  }

  let rawDoc: unknown;
  try { rawDoc = JSON.parse(dec.decode(docBytes)); } catch { return corrupt("El paquete está dañado: el documento no se puede leer."); }
  assertSane(rawDoc);
  if (!isRec(rawDoc)) return corrupt("El paquete está dañado: el documento no tiene el formato esperado.");

  // Devuelve las imágenes y miniaturas a su lugar dentro del modelo en memoria.
  const byKind = (k: FileKind) => new Map(manifest.files.filter((f) => f.kind === k).map((f) => [f.id, f]));
  const assetFiles = byKind("asset"), thumbFiles = byKind("thumb");
  const rawAssets = isRec(rawDoc.assets) ? rawDoc.assets : {};
  const assets: Record<string, unknown> = {};
  for (const [id, entry] of Object.entries(rawAssets)) {
    const f = assetFiles.get(id);
    if (!f) throw new InvalidFileError(`Falta la imagen «${id}» dentro del paquete: el archivo está incompleto o dañado.`, "missing-asset");
    if (!isImageMime(f.mime)) corrupt(`La imagen «${f.path}» tiene un tipo no compatible (${f.mime}).`);
    if (!sniffOk(f.mime, data[f.path])) corrupt(`La imagen «${f.path}» no es del tipo que dice ser: el paquete está dañado.`);
    assets[id] = { ...(isRec(entry) ? entry : {}), mime: f.mime, src: bytesToDataUrl(data[f.path], f.mime) };
  }
  const tl = isRec(rawDoc.timeline) ? rawDoc.timeline : {};
  const rawMedia = isRec(tl.media) ? tl.media : {};
  const media: Record<string, unknown> = {};
  for (const [id, m] of Object.entries(rawMedia)) {
    const t = thumbFiles.get(id);
    media[id] = isRec(m) && t && isImageMime(t.mime) ? { ...m, thumb: bytesToDataUrl(data[t.path], t.mime) } : m;
  }
  const full = { ...rawDoc, assets, timeline: { ...tl, media } };

  const newer = manifest.version > FILE_VERSION;
  let doc: StudioDocument;
  try { doc = validateDocument(full, manifest.version); }
  catch (e) {
    if (newer) throw new InvalidFileError(`Este proyecto es de una versión más nueva de la app (formato ${manifest.version}) y esta versión no puede ni mostrarlo. El archivo no se modificó: ábrelo con la app actualizada.`, "unsupported");
    throw e;
  }

  const mediaFiles = byKind("media");
  const out: ProjectMedia[] = [];
  const warnings: string[] = [];
  for (const [id, f] of mediaFiles) {
    if (!doc.timeline.media[id]) { warnings.push(`El paquete trae un medio que el proyecto no usa («${f.path}»); se ignoró.`); continue; }
    out.push({ id, mime: f.mime, bytes: data[f.path] });
  }
  const fonts: ProjectFont[] = [];
  for (const f of manifest.files) {
    if (f.kind !== "font") continue;
    const id = /^(.+)\|([01])\|([01])$/.exec(f.id);
    if (!id || !isSfnt(data[f.path])) { warnings.push(`El paquete trae una tipografía que no se puede usar («${f.path}»); se ignoró.`); continue; }
    fonts.push({ family: id[1], bold: id[2] === "1", italic: id[3] === "1", bytes: data[f.path] });
  }
  const have = new Set(out.map((m) => m.id));
  const missingMedia = Object.keys(doc.timeline.media).filter((id) => !have.has(id));

  return {
    doc, media: out, fonts, missingMedia, warnings,
    migratedFrom: !newer && manifest.version < FILE_VERSION ? manifest.version : null,
    readOnly: newer ? { fileVersion: manifest.version, message: new NewerVersionError(manifest.version, FILE_VERSION).message } : null,
  };
}
