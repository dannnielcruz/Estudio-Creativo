/**
 * Lo que un agente puede leer del proyecto activo (ADR 0075): la estructura de las capas, sin píxeles, rutas ni
 * archivos. Los nombres y textos son datos del proyecto, no instrucciones para el agente.
 */
import { visibleComments, type Layer, type StudioDocument } from "@estudio/document";
import { AVAILABLE_COMMANDS, UI_ONLY } from "./capabilities";
import { WRITABLE_SECTIONS, pathText, type Segment } from "./edit";

export const SUMMARY_LIMITS = { layers: 500, text: 500 } as const;

export interface LayerSummary {
  id: string;
  kind: Layer["kind"];
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: string;
  x: number;
  y: number;
  groupId?: string;
  text?: string;
  textTruncated?: true;
}

export interface ProjectSummary {
  projectId: string;
  name: string;
  width: number;
  height: number;
  revision: number;
  /** de abajo arriba; la posición es la que usa `layer.reorder` */
  layers: LayerSummary[];
  /** posición en la pila de la primera capa devuelta, y total, para pedir el resto */
  offset: number;
  totalLayers: number;
  available: string[];
  /** secciones que se pueden leer con `path` y cambiar con `doc.set`, `doc.insert` y `doc.remove` */
  sections: string[];
  /** lo que ni los comandos ni `project_run` hacen: no lo intentes */
  uiOnly: Record<string, string[]>;
  /** Se leen con `path` ["review"] y se contestan con `comment.add` y `comment.reply`. */
  comments: { total: number; open: number };
}

function layerSummary(l: Layer): LayerSummary {
  const { id, kind, name, visible, locked, opacity, blendMode, x, y, groupId } = l;
  const out: LayerSummary = { id, kind, name, visible, locked, opacity, blendMode, x, y, ...(groupId ? { groupId } : {}) };
  if (l.kind === "text") {
    const chars = [...l.text];
    out.text = chars.slice(0, SUMMARY_LIMITS.text).join("");
    if (chars.length > SUMMARY_LIMITS.text) out.textTruncated = true;
  }
  return out;
}

export function summarizeProject(doc: StudioDocument, revision: number, offset = 0): ProjectSummary {
  const from = Math.max(0, Math.trunc(offset) || 0);
  return {
    projectId: doc.id,
    name: doc.name,
    width: doc.width,
    height: doc.height,
    revision,
    layers: doc.layers.slice(from, from + SUMMARY_LIMITS.layers).map(layerSummary),
    offset: from,
    totalLayers: doc.layers.length,
    available: [...AVAILABLE_COMMANDS],
    sections: [...WRITABLE_SECTIONS],
    uiOnly: UI_ONLY,
    comments: { total: visibleComments(doc.review).length, open: visibleComments(doc.review, "open").length },
  };
}

export const READ_LIMITS = { chars: 60_000, string: 4_000 } as const;

/** Claves que no salen: apuntan a archivos o guardan datos binarios. */
const HIDDEN = new Set(["link", "src", "thumb"]);

function redact(value: unknown): unknown {
  if (typeof value === "string") {
    if (value.startsWith("data:")) return `[datos: ${value.length} caracteres]`;
    return value.length > READ_LIMITS.string ? `${value.slice(0, READ_LIMITS.string)}… [recortado]` : value;
  }
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => !HIDDEN.has(k))
      .map(([k, v]) => [k, redact(v)]),
  );
}

/** Para algo demasiado grande: qué hay dentro, para pedir una parte. */
function outline(value: object): unknown {
  const describe = (v: unknown) => {
    if (Array.isArray(v)) return `lista de ${v.length}`;
    return v && typeof v === "object" ? `objeto con ${Object.keys(v).length} campos` : typeof v;
  };
  if (Array.isArray(value)) {
    return value.slice(0, 500).map((v, i) => (v && typeof v === "object" && "id" in v ? { id: (v as { id: unknown }).id } : i));
  }
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, describe(v)]));
}

/** Una parte del documento, con las mismas rutas que usan los comandos. */
export function readProject(doc: StudioDocument, path: Segment[]): { path: Segment[]; value?: unknown; outline?: unknown } {
  let node: unknown = doc;
  for (const [depth, segment] of path.entries()) {
    const key =
      typeof segment === "object"
        ? Array.isArray(node)
          ? node.findIndex((x) => (x as { id?: unknown } | null)?.id === segment.id)
          : -1
        : segment;
    if (!node || typeof node !== "object" || !Object.hasOwn(node, key) || HIDDEN.has(String(key)) || (depth === 0 && key === "voice")) {
      throw new Error(`No existe ${pathText(path.slice(0, depth + 1))}.`);
    }
    node = (node as Record<string | number, unknown>)[key];
  }
  // Las imágenes se enumeran sin su contenido.
  const value = redact(node);
  if (value && typeof value === "object" && JSON.stringify(value).length > READ_LIMITS.chars) return { path, outline: outline(value) };
  return { path, value };
}
