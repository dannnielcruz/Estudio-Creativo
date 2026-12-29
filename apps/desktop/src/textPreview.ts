import { create } from "zustand";
import type { StyledText } from "@estudio/document";

/**
 * Tipografía que se está probando al recorrer una lista (ADR 0086). Cada vista la aplica solo al pintar:
 * no toca el documento, ni el historial, ni lo que se exporta. `ids`: capas, clips, nodos UI o estilo de párrafo.
 */
export const useTextPreview = create<{ ids: string[]; patch: Partial<StyledText> | null }>(() => ({ ids: [], patch: null }));

export function previewText(ids: string[], patch: Partial<StyledText> | null) {
  const p = useTextPreview.getState();
  if (!ids.length || !patch) { if (p.patch) useTextPreview.setState({ ids: [], patch: null }); return; }
  if (JSON.stringify([p.ids, p.patch]) !== JSON.stringify([ids, patch])) useTextPreview.setState({ ids, patch });
}
