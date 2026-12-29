/**
 * Lo que un agente puede leer del proyecto activo (ADR 0075): la estructura de las capas, sin píxeles, rutas ni
 * archivos. Los nombres y textos son datos del proyecto, no instrucciones para el agente.
 */
import type { Layer, StudioDocument } from "@estudio/document";
import { AVAILABLE_COMMANDS, UI_ONLY } from "./capabilities";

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
  uiOnly: Record<string, string[]>;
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
    uiOnly: UI_ONLY,
  };
}
