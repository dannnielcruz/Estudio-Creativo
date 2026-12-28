/**
 * Órdenes sobre las capas elegidas que comparten Foto y Vector (los dos trabajan sobre `doc.layers`).
 * Todas actúan sobre la selección completa, no solo sobre la capa activa.
 */
import { expandGroups, uid, type Layer, type StudioDocument } from "@estudio/document";
import { selectedLayerIds, useApp } from "../store";
import { useVector } from "../vectorStore";
import { animsOf, withAnims } from "./layerClipboard";
import { selectIds, translateLayers } from "../vectorActions";

const app = () => useApp.getState();
const isVector = () => app().workspace === "vector";

export const chosenIds = (): string[] => (isVector() ? useVector.getState().sel : selectedLayerIds(app()));

export function choose(ids: string[]) {
  if (isVector()) return selectIds(ids);
  if (ids.length) app().setLayerSel(ids);
  else app().setActive(null);
}

export const selectableIds = (doc: StudioDocument) => doc.layers.filter((l) => l.visible && !l.locked).map((l) => l.id);
export const selectAllLayers = () => { const d = app().doc; if (d) choose(selectableIds(d)); };

/** Ids elegidos más sus compañeros de grupo, sin los bloqueados. */
const movable = (doc: StudioDocument, ids: string[]) => {
  const set = new Set(expandGroups(doc, ids));
  return doc.layers.filter((l) => set.has(l.id) && !l.locked).map((l) => l.id);
};

/** Copia en su sitio (encima de cada original). Los grupos copiados forman un grupo nuevo. */
export function duplicateLayers(ids: string[] = chosenIds(), offset = 0): string[] {
  const doc = app().doc;
  if (!doc || !ids.length) return [];
  const made: string[] = [];
  const renamed = new Map<string, string>();
  const anims = animsOf(doc, ids);
  const gmap = new Map<string, string>();
  app().commit(ids.length > 1 ? "Duplicar capas" : "Duplicar capa", (d) => {
    const layers: Layer[] = [];
    const groups = [...(d.groups ?? [])];
    for (const l of d.layers) {
      layers.push(l);
      if (!ids.includes(l.id)) continue;
      let groupId = l.groupId;
      // Solo si se copia el grupo entero nace un grupo aparte; una capa suelta copiada sigue en el suyo.
      if (groupId && d.layers.every((x) => x.groupId !== l.groupId || ids.includes(x.id))) {
        if (!gmap.has(groupId)) {
          const nid = uid("group"); gmap.set(groupId, nid);
          const g = groups.find((x) => x.id === l.groupId); if (g) groups.push({ ...g, id: nid, name: `${g.name} copia` });
        }
        groupId = gmap.get(groupId);
      }
      const copy = { ...l, id: uid("layer"), name: `${l.name} copia`, x: l.x + offset, y: l.y + offset, groupId } as Layer;
      made.push(copy.id); renamed.set(l.id, copy.id); layers.push(copy);
    }
    return withAnims({ ...d, layers, ...(groups.length ? { groups } : {}), updatedAt: Date.now() }, anims, renamed);
  });
  choose(made);
  return made;
}

export function deleteLayers(ids: string[] = chosenIds()) {
  const doc = app().doc;
  if (!doc || !ids.length) return;
  const gone = new Set(movable(doc, ids).filter((id) => ids.includes(id)));
  if (!gone.size) return app().toast("La capa está bloqueada.", "error");
  const top = Math.max(...doc.layers.map((l, i) => (gone.has(l.id) ? i : -1)));
  app().commit(gone.size > 1 ? "Eliminar capas" : "Eliminar capa", (d) => ({ ...d, layers: d.layers.filter((l) => !gone.has(l.id)), updatedAt: Date.now() }));
  if (isVector()) return selectIds([]);
  const after = app().doc!.layers;
  const next = after[Math.min(Math.max(0, top - gone.size + 1), after.length - 1)]?.id;
  app().setActive(next ?? null);
}

export function reorderLayers(dir: 1 | -1 | "top" | "bottom") {
  const ids = chosenIds();
  if (!app().doc || !ids.length) return;
  app().commit("Ordenar", (d) => {
    const picked = d.layers.filter((l) => ids.includes(l.id)), rest = d.layers.filter((l) => !ids.includes(l.id));
    if (dir === "top") return { ...d, layers: [...rest, ...picked] };
    if (dir === "bottom") return { ...d, layers: [...picked, ...rest] };
    const layers = d.layers.slice();
    const order = dir === 1 ? [...layers.keys()].reverse() : [...layers.keys()];
    for (const i of order) {
      const j = i + dir;
      if (ids.includes(layers[i].id) && j >= 0 && j < layers.length && !ids.includes(layers[j].id)) [layers[i], layers[j]] = [layers[j], layers[i]];
    }
    return { ...d, layers };
  });
}

export function nudgeLayers(dx: number, dy: number) {
  const doc = app().doc; const ids = chosenIds();
  if (!doc || !ids.length) return;
  const move = movable(doc, ids);
  if (!move.length) return app().toast("La capa está bloqueada.", "error");
  app().commit("Mover", (d) => translateLayers(d, move, dx, dy));
}

/** Bloquea (u oculta) todo lo elegido; si ya lo estaba todo, lo libera. */
export function toggleFlag(flag: "locked" | "visible") {
  const doc = app().doc; const ids = chosenIds();
  if (!doc || !ids.length) return;
  const sel = doc.layers.filter((l) => ids.includes(l.id));
  const value = flag === "locked" ? !sel.every((l) => l.locked) : !sel.every((l) => l.visible);
  const label = flag === "locked" ? (value ? "Bloquear capas" : "Desbloquear capas") : value ? "Mostrar capas" : "Ocultar capas";
  app().commit(label, (d) => ({ ...d, layers: d.layers.map((l) => (ids.includes(l.id) ? ({ ...l, [flag]: value } as Layer) : l)), updatedAt: Date.now() }));
}

export function setLayersOpacity(opacity: number) {
  const ids = chosenIds();
  if (!app().doc || !ids.length) return;
  app().commit("Opacidad", (d) => ({ ...d, layers: d.layers.map((l) => (ids.includes(l.id) ? ({ ...l, opacity } as Layer) : l)), updatedAt: Date.now() }));
}
