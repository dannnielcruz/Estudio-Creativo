import { createGroup, dissolveGroup, groupMembers, updateGroup, type LayerGroup } from "@estudio/document";
import { selectedLayerIds, useApp } from "./store";

/** Agrupa las capas elegidas en el panel (⌘G). Con una sola capa crea un grupo de una. */
export function groupSelectedLayers() {
  const st = useApp.getState(); const ids = selectedLayerIds(st);
  if (!st.doc || !ids.length) return st.toast("Elige una o más capas para agruparlas.", "info");
  let gid: string | null = null;
  st.commit("Agrupar capas", (d) => { const r = createGroup(d, ids, `Grupo ${(d.groups?.length ?? 0) + 1}`); gid = r.groupId; return r.doc; });
  if (gid) useApp.getState().setLayerSel(groupMembers(useApp.getState().doc!, gid));
}

/** Deshace los grupos de las capas elegidas (⇧⌘G). */
export function ungroupSelectedLayers() {
  const st = useApp.getState(); const ids = selectedLayerIds(st); const doc = st.doc; if (!doc) return;
  const gids = [...new Set(doc.layers.filter((l) => ids.includes(l.id) && l.groupId).map((l) => l.groupId as string))];
  if (!gids.length) return st.toast("Las capas elegidas no están en un grupo.", "info");
  st.commit("Desagrupar", (d) => gids.reduce((acc, g) => dissolveGroup(acc, g), d));
}

/** Cambia un dato del grupo con historial (visibilidad, nombre, mezcla) o sin él (plegar, opacidad en vivo). */
export function patchGroup(id: string, patch: Partial<Omit<LayerGroup, "id">>, label: string, live = false) {
  const st = useApp.getState();
  if (live) st.preview((d) => updateGroup(d, id, patch)); else st.commit(label, (d) => updateGroup(d, id, patch));
}
