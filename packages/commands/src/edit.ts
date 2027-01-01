/**
 * Edición general del proyecto para agentes (ADR 0075): cambiar, añadir o quitar cualquier dato del documento.
 * No es acceso libre: cada cambio pasa por el mismo validador que abre un archivo (`validateDocument`) y se
 * rechaza si el formato no acepta exactamente lo que se pidió. Así lo que el formato gane mañana queda disponible
 * sin escribir un comando nuevo. No toca imágenes, medios, rutas de archivos ni la voz.
 */
import { FILE_VERSION, InvalidFileError, validateDocument, type StudioDocument } from "@estudio/document";

export type Segment = string | number | { id: string };
export type EditCommand =
  | { type: "doc.set"; path: Segment[]; value: unknown }
  | { type: "doc.insert"; path: Segment[]; value: unknown; index?: number | undefined }
  | { type: "doc.remove"; path: Segment[] };

/** Partes del documento que un agente puede escribir. Una parte nueva tiene que declararse aquí o abajo. */
export const WRITABLE_SECTIONS = [
  "name",
  "width",
  "height",
  "background",
  "layers",
  "artboards",
  "timeline",
  "ui",
  "brand",
  "content",
  "guides",
  "board",
  "groups",
  "channels",
  "charStyles",
  "symbols",
  "colorMode",
  "setup",
  "print",
  "info",
] as const satisfies readonly (keyof StudioDocument)[];

/** Lo que no se escribe por esta vía, con su motivo. */
export const CLOSED_SECTIONS = {
  id: "identifica el proyecto",
  assets: "son las imágenes del proyecto; no viajan en un comando",
  voice: "grabaciones y voz de la persona",
  review: "se comenta con comment.add y comment.reply; nadie firma por otro ni da el visto bueno de una persona",
  createdAt: "lo lleva la app",
  updatedAt: "lo lleva la app",
} as const satisfies Partial<Record<keyof StudioDocument, string>>;

/** Claves que apuntan a archivos o guardan datos binarios, estén donde estén. */
const CLOSED_KEYS = new Set(["link", "src", "thumb", "__proto__", "constructor", "prototype"]);
const VALUE_CHARS = 500_000;

export class EditRefused extends Error {
  constructor(
    readonly code: "invalid_request" | "target_not_found" | "duplicate_id" | "target_locked" | "not_available",
    message: string,
  ) {
    super(message);
  }
}
const invalid = (message: string) => new EditRefused("invalid_request", message);
const missing = (path: Segment[]) => new EditRefused("target_not_found", `No existe ${pathText(path)}.`);

type Node = Record<string, unknown> | unknown[];
const isNode = (v: unknown): v is Node => !!v && typeof v === "object";
const idOf = (v: unknown): unknown => (isNode(v) && !Array.isArray(v) ? v.id : undefined);

export const pathText = (path: Segment[]) => path.map((s) => (typeof s === "object" ? `#${s.id}` : String(s))).join(".");

/** La clave o posición real de un segmento dentro de un nodo. */
function keyIn(node: Node, segment: Segment, path: Segment[]): string | number {
  if (Array.isArray(node)) {
    const at = typeof segment === "object" ? node.findIndex((x) => idOf(x) === segment.id) : segment;
    if (typeof at !== "number" || at < 0 || at >= node.length) throw missing(path);
    return at;
  }
  if (typeof segment !== "string" || CLOSED_KEYS.has(segment)) throw invalid(`La ruta ${pathText(path)} no se puede usar.`);
  return segment;
}

/** Copia solo lo que está en el camino; el resto se comparte con el original. */
function update(node: unknown, path: Segment[], depth: number, leaf: (parent: Node) => Node): Node {
  if (!isNode(node)) throw missing(path.slice(0, depth));
  if (depth === path.length - 1) return leaf(node);
  const key = keyIn(node, path[depth]!, path);
  const child = (node as Record<string | number, unknown>)[key];
  const next = update(child, path, depth + 1, leaf);
  const copy = (Array.isArray(node) ? [...node] : { ...node }) as Record<string | number, unknown>;
  copy[key] = next;
  return copy as Node;
}

function checkValue(value: unknown, depth = 0): void {
  if (depth > 40) throw invalid("El valor está demasiado anidado.");
  if (typeof value === "string" && value.startsWith("data:")) throw invalid("Las imágenes y archivos no viajan en un comando.");
  if (!isNode(value)) return;
  for (const [key, child] of Object.entries(value)) {
    if (CLOSED_KEYS.has(key)) throw invalid(`«${key}» no se puede escribir desde un comando.`);
    checkValue(child, depth + 1);
  }
}

function patched(doc: StudioDocument, cmd: EditCommand): StudioDocument {
  const { path } = cmd;
  const section = path[0];
  if (typeof section !== "string" || !(WRITABLE_SECTIONS as readonly string[]).includes(section)) {
    throw invalid(`«${String(section)}» no se puede escribir. Secciones: ${WRITABLE_SECTIONS.join(", ")}.`);
  }
  if (section === "timeline" && (path.length === 1 || path[1] === "media")) {
    throw invalid("Los medios de la línea de tiempo son archivos; escribe en una parte concreta que no sea «media».");
  }
  if (cmd.type !== "doc.remove") {
    checkValue(cmd.value);
    if (JSON.stringify(cmd.value).length > VALUE_CHARS) throw invalid("El valor es demasiado grande; divídelo en varios comandos.");
  }
  const last = path[path.length - 1]!;
  return update(doc, path, 0, (parent) => {
    if (cmd.type === "doc.insert") {
      // Una lista opcional que todavía no existe se crea vacía.
      const listKey = !Array.isArray(parent) && typeof last === "string" && parent[last] === undefined ? last : keyIn(parent, last, path);
      const list = (parent as Record<string | number, unknown>)[listKey] ?? [];
      if (!Array.isArray(list)) throw invalid(`${pathText(path)} no es una lista.`);
      const id = idOf(cmd.value);
      if (typeof id === "string" && list.some((x) => idOf(x) === id)) throw new EditRefused("duplicate_id", `Ya existe «${id}».`);
      const at = cmd.index ?? list.length;
      if (at > list.length) throw invalid(`La posición ${at} no existe.`);
      const copy = (Array.isArray(parent) ? [...parent] : { ...parent }) as Record<string | number, unknown>;
      copy[listKey] = [...list.slice(0, at), cmd.value, ...list.slice(at)];
      return copy as Node;
    }
    if (Array.isArray(parent)) {
      const at = keyIn(parent, last, path) as number;
      return cmd.type === "doc.set" ? parent.map((x, i) => (i === at ? cmd.value : x)) : parent.filter((_, i) => i !== at);
    }
    const key = keyIn(parent, last, path);
    const copy = { ...parent };
    if (cmd.type === "doc.set") copy[key] = cmd.value;
    else if (copy[key] === undefined) throw missing(path);
    else delete copy[key];
    return copy;
  }) as unknown as StudioDocument;
}

const PIXEL = "data:image/png;base64,";
const normalizedOf = new WeakMap<StudioDocument, StudioDocument>();

/** El documento tal como quedaría al guardarlo y volver a abrirlo, sin cargar las imágenes. */
export function normalized(doc: StudioDocument): StudioDocument {
  const known = normalizedOf.get(doc);
  if (known) return known;
  const assets = Object.fromEntries(Object.entries(doc.assets).map(([id, a]) => [id, { ...a, src: PIXEL }]));
  let out: StudioDocument;
  try {
    out = validateDocument({ ...doc, assets }, FILE_VERSION);
  } catch (e) {
    if (e instanceof InvalidFileError) throw invalid(e.message);
    throw e;
  }
  normalizedOf.set(doc, out);
  return out;
}

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== null && v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** La primera parte de `asked` que no quedó como se pidió, o null. El formato puede añadir valores por defecto. */
function ignored(asked: unknown, got: unknown, at: string): string | null {
  if (asked === null && got === undefined) return null;
  if (!isNode(asked)) return Object.is(asked, got) ? null : at;
  if (!isNode(got) || Array.isArray(asked) !== Array.isArray(got)) {
    return !Object.keys(asked).length && got === undefined ? null : at;
  }
  if (Array.isArray(asked)) {
    const list = got as unknown[];
    if (asked.length !== list.length) return at;
    for (const [i, item] of asked.entries()) {
      const id = idOf(item);
      const found = typeof id === "string" ? list.find((x) => idOf(x) === id) : list[i];
      const bad = ignored(item, found, `${at}.${typeof id === "string" ? `#${id}` : i}`);
      if (bad) return bad;
    }
    return null;
  }
  for (const [key, value] of Object.entries(asked)) {
    if (value === undefined) continue;
    const bad = ignored(value, (got as Record<string, unknown>)[key], `${at}.${key}`);
    if (bad) return bad;
  }
  return null;
}

/** Toma del resultado validado solo lo que cambió; lo que no se tocó sigue siendo el objeto original. */
function graft(original: unknown, candidate: unknown, valid: unknown): unknown {
  if (candidate === original && original !== undefined) return original;
  if (!isNode(valid) || !isNode(candidate)) return valid;
  if (Array.isArray(valid)) {
    if (!Array.isArray(candidate)) return valid;
    const before = new Set<unknown>(Array.isArray(original) ? original : []);
    return valid.map((item, i) => {
      const id = idOf(item);
      const from = typeof id === "string" ? candidate.find((x) => idOf(x) === id) : candidate[i];
      if (before.has(from)) return from;
      const old = Array.isArray(original) ? original.find((x) => typeof id === "string" && idOf(x) === id) : undefined;
      return graft(old, from, item);
    });
  }
  const c = candidate as Record<string, unknown>;
  const o = (isNode(original) ? original : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(valid).map(([k, v]) => [k, graft(o[k], c[k], v)]));
}

/** Lo que se pidió tiene que estar, igual, en el documento validado. */
function verify(cmd: EditCommand, candidate: StudioDocument, valid: StudioDocument) {
  const target = cmd.type === "doc.set" ? cmd.path : cmd.path.slice(0, -1);
  let asked: unknown = candidate;
  let got: unknown = valid;
  for (const segment of cmd.type === "doc.remove" ? target : cmd.path) {
    const node = asked as Node;
    const key = keyIn(node, segment, cmd.path);
    asked = (node as Record<string | number, unknown>)[key];
    const id = Array.isArray(node) ? idOf(asked) : undefined;
    got =
      typeof id === "string" && Array.isArray(got)
        ? got.find((x) => idOf(x) === id)
        : isNode(got)
          ? (got as Record<string | number, unknown>)[key]
          : undefined;
  }
  if (cmd.type === "doc.remove") {
    // Quitar un elemento de una lista: la lista validada no puede traerlo de vuelta ni perder otros.
    if (Array.isArray(asked) && ((got as unknown[] | undefined)?.length ?? 0) !== asked.length) {
      throw invalid(`Quitar ${pathText(cmd.path)} dejaría la lista inválida.`);
    }
    return;
  }
  const bad = ignored(asked, got, pathText(cmd.path));
  if (bad) throw invalid(`El formato no acepta ${bad} tal como se pidió (se descartaría o se recortaría).`);
}

export function applyEdit(doc: StudioDocument, cmd: EditCommand): StudioDocument {
  const before = normalized(doc);
  const candidate = patched(doc, cmd);
  const after = normalized(candidate);
  verify(cmd, candidate, after);

  const next = { ...doc } as unknown as Record<string, unknown>;
  let changed = false;
  for (const key of WRITABLE_SECTIONS) {
    if (canonical(before[key]) === canonical(after[key])) continue;
    changed = true;
    if (after[key] === undefined) delete next[key];
    else next[key] = graft(doc[key], candidate[key], after[key]);
  }
  if (!changed) return doc;
  const result = next as unknown as StudioDocument;

  // El candado protege el contenido; mostrar, ocultar y quitar el candado siguen permitidos, como en la interfaz.
  for (const layer of doc.layers) {
    if (!layer.locked) continue;
    const now = result.layers.find((l) => l.id === layer.id);
    if (!now || canonical({ ...now, visible: 0, locked: 0 }) !== canonical({ ...layer, visible: 0, locked: 0 })) {
      throw new EditRefused("target_locked", `La capa «${layer.name}» está bloqueada.`);
    }
  }
  return { ...result, updatedAt: Date.now() };
}

/** La capa concreta que toca un comando, si toca una sola. */
export const editedLayer = (cmd: EditCommand): string | undefined =>
  cmd.path[0] === "layers" && typeof cmd.path[1] === "object" ? cmd.path[1].id : undefined;
