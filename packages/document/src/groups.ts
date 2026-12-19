import { uid } from "./ids";
import type { BlendMode, Layer, LayerGroup, StudioDocument } from "./types";

/** Valores de un grupo (por defecto: visible, opaco, mezcla normal, desplegado). */
export function groupOf(doc: StudioDocument, id: string): Required<Pick<LayerGroup, "id" | "name">> & LayerGroup & { visible: boolean; opacity: number; blendMode: BlendMode; collapsed: boolean } {
  const g = doc.groups?.find((x) => x.id === id);
  return { id, name: g?.name ?? "Grupo", visible: g?.visible !== false, opacity: g?.opacity ?? 1, blendMode: g?.blendMode ?? "normal", collapsed: !!g?.collapsed };
}

/** Un grupo cambia el resultado si está oculto o tiene opacidad o mezcla propias; si no, sus capas se dibujan sueltas. */
export const groupIsPlain = (g: ReturnType<typeof groupOf>) => g.visible && g.opacity >= 1 && g.blendMode === "normal";

const clean = (groups: LayerGroup[], layers: Layer[]): LayerGroup[] | undefined => {
  const used = new Set(layers.map((l) => l.groupId).filter(Boolean));
  const out = groups.filter((g) => used.has(g.id));
  return out.length ? out : undefined;
};
const withGroups = (doc: StudioDocument, layers: Layer[], groups: LayerGroup[]): StudioDocument => {
  const { groups: _drop, ...rest } = doc;
  const g = clean(groups, layers);
  return { ...rest, layers, ...(g ? { groups: g } : {}), updatedAt: Date.now() } as StudioDocument;
};

/** Agrupa las capas indicadas. Quedan contiguas, en el sitio de la más alta, y salen de cualquier grupo anterior. */
export function createGroup(doc: StudioDocument, ids: string[], name = "Grupo"): { doc: StudioDocument; groupId: string | null } {
  const set = new Set(ids);
  const members = doc.layers.filter((l) => set.has(l.id));
  if (!members.length) return { doc, groupId: null };
  const groupId = uid("group");
  const topIdx = Math.max(...members.map((m) => doc.layers.indexOf(m)));
  const topId = doc.layers[topIdx].id;
  const layers: Layer[] = [];
  for (const l of doc.layers) {
    if (l.id === topId) layers.push(...members.map((m) => ({ ...m, groupId }) as Layer));
    else if (!set.has(l.id)) layers.push(l);
  }
  return { doc: withGroups(doc, layers, [...(doc.groups ?? []), { id: groupId, name }]), groupId };
}

/** Deshace el grupo (las capas quedan sueltas, en su sitio). */
export function dissolveGroup(doc: StudioDocument, groupId: string): StudioDocument {
  if (!doc.layers.some((l) => l.groupId === groupId)) return doc;
  const layers = doc.layers.map((l) => (l.groupId === groupId ? ({ ...l, groupId: null } as Layer) : l));
  return withGroups(doc, layers, doc.groups ?? []);
}

export function updateGroup(doc: StudioDocument, groupId: string, patch: Partial<Omit<LayerGroup, "id">>): StudioDocument {
  const groups = doc.groups ?? [];
  const exists = groups.some((g) => g.id === groupId);
  const next = exists ? groups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)) : [...groups, { id: groupId, name: "Grupo", ...patch }];
  return withGroups(doc, doc.layers, next.map(simplify));
}
const simplify = (g: LayerGroup): LayerGroup => {
  const o: LayerGroup = { id: g.id, name: g.name };
  if (g.collapsed) o.collapsed = true;
  if (g.visible === false) o.visible = false;
  if (g.opacity !== undefined && g.opacity < 1) o.opacity = g.opacity;
  if (g.blendMode && g.blendMode !== "normal") o.blendMode = g.blendMode;
  return o;
};

/** Mueve una capa dentro de la pila para que quede junto a `targetId` y en su mismo grupo (o sin grupo). */
export function placeLayerBeside(doc: StudioDocument, id: string, targetId: string): StudioDocument {
  const from = doc.layers.findIndex((l) => l.id === id), to = doc.layers.findIndex((l) => l.id === targetId);
  if (from < 0 || to < 0 || from === to) return doc;
  const layers = doc.layers.slice();
  const [it] = layers.splice(from, 1);
  layers.splice(to, 0, { ...it, groupId: doc.layers[to].groupId ?? null } as Layer);
  return withGroups(doc, layers, doc.groups ?? []);
}

/** Ids de las capas de un grupo, de abajo arriba. */
export const groupMembers = (doc: StudioDocument, groupId: string): string[] => doc.layers.filter((l) => l.groupId === groupId).map((l) => l.id);
