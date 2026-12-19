import { uid } from "./ids";
import type { Asset, SavedChannel, StudioDocument } from "./types";
import { addAsset } from "./document";

/** Selecciones guardadas (canales alfa) del documento. */
export const channelsOf = (doc: StudioDocument): SavedChannel[] => doc.channels ?? [];

/** Guarda una selección ya convertida en asset (alfa = cobertura). Devuelve el documento y el id del canal. */
export function addChannel(doc: StudioDocument, name: string, asset: Asset, box: { x: number; y: number; width: number; height: number }): { doc: StudioDocument; id: string } {
  const list = channelsOf(doc);
  const base = name.trim() || `Selección ${list.length + 1}`;
  let nm = base; for (let i = 2; list.some((c) => c.name === nm); i++) nm = `${base} ${i}`;
  const c: SavedChannel = { id: uid("ch"), name: nm.slice(0, 200), assetId: asset.id, x: Math.round(box.x), y: Math.round(box.y), width: Math.max(1, Math.round(box.width)), height: Math.max(1, Math.round(box.height)), docWidth: doc.width, docHeight: doc.height };
  return { doc: { ...addAsset(doc, asset), channels: [...list, c], updatedAt: Date.now() }, id: c.id };
}

export function renameChannel(doc: StudioDocument, id: string, name: string): StudioDocument {
  const nm = name.trim().slice(0, 200); if (!nm || !channelsOf(doc).some((c) => c.id === id)) return doc;
  return { ...doc, channels: channelsOf(doc).map((c) => (c.id === id ? { ...c, name: nm } : c)), updatedAt: Date.now() };
}

export function removeChannel(doc: StudioDocument, id: string): StudioDocument {
  const next = channelsOf(doc).filter((c) => c.id !== id); if (next.length === channelsOf(doc).length) return doc;
  const { channels: _c, ...rest } = doc;
  return { ...(next.length ? { ...doc, channels: next } : (rest as StudioDocument)), updatedAt: Date.now() };
}
