/** Órdenes universales de UI / Web: trabajan sobre nodos de la página, no sobre capas. */
import { addAsset, addNode, cloneSubtree, parseRid, type Asset, type UiNode } from "@estudio/document";
import { useApp } from "../store";
import { useUi } from "../uiStore";
import { commitUi, getUi } from "../uiActions";

/** Nodos reales elegidos, sin los que ya van dentro de otro elegido. */
export function uiChosen(): string[] {
  const ui = getUi(); if (!ui) return [];
  const sel = useUi.getState().sel.filter((id) => ui.nodes[id]);
  const inside = (id: string) => { for (let p = ui.nodes[id].parentId; p; p = ui.nodes[p]?.parentId ?? null) if (sel.includes(p)) return true; return false; };
  return sel.filter((id) => !inside(id));
}

export function uiSelectAll() {
  const ui = getUi(); if (!ui) return;
  const u = useUi.getState();
  const page = ui.pages.find((p) => p.id === u.pageId) ?? ui.pages[0];
  // Como en Figma: con algo elegido dentro de un frame, "todo" son sus hermanos.
  const first = u.sel[0] ? parseRid(ui, u.sel[0]) : null;
  const parent = first?.kind === "node" ? ui.nodes[first.id]?.parentId : null;
  const list = parent ? ui.nodes[parent].children : page.roots;
  u.setSel(list.filter((id) => ui.nodes[id]?.visible && !ui.nodes[id].locked));
}

export function uiToggleFlag(flag: "locked" | "visible") {
  const ui = getUi(); const ids = uiChosen(); if (!ui || !ids.length) return;
  const value = flag === "locked" ? !ids.every((id) => ui.nodes[id].locked) : !ids.every((id) => ui.nodes[id].visible);
  commitUi(flag === "locked" ? "Bloquear" : "Visibilidad", (u) => ({ ...u, nodes: ids.reduce((n, id) => ({ ...n, [id]: { ...n[id], [flag]: value } }), u.nodes) }));
}

export function uiOpacity(opacity: number) {
  const ids = uiChosen(); if (!ids.length) return;
  commitUi("Opacidad", (u) => ({ ...u, nodes: ids.reduce((n, id) => ({ ...n, [id]: { ...n[id], opacity } }), u.nodes) }));
}

interface UiClip { roots: { nodes: UiNode[]; rootId: string; parentId: string | null }[]; assets: Asset[] }
let clip: UiClip | null = null;
export const hasUiClip = () => clip !== null;

export function uiCopy(): boolean {
  const ui = getUi(); const doc = useApp.getState().doc; const ids = uiChosen();
  if (!ui || !doc || !ids.length) return false;
  const roots = ids.map((id) => {
    const c = cloneSubtree(ui, id);
    return { ...c, parentId: ui.nodes[id].parentId };
  });
  const used = roots.flatMap((r) => r.nodes.map((n) => n.assetId)).filter((a): a is string => !!a && !!doc.assets[a]);
  clip = { roots, assets: [...new Set(used)].map((a) => doc.assets[a]) };
  useApp.getState().toast(ids.length === 1 ? "Objeto copiado." : `${ids.length} objetos copiados.`);
  return true;
}

export function uiPaste(): boolean {
  const ui = getUi(); if (!ui || !clip) return false;
  const pageId = useUi.getState().pageId ?? ui.pages[0].id;
  // Copia de la copia: cada pegado estrena ids.
  const fresh = clip.roots.map((r) => {
    const nodes = Object.fromEntries(r.nodes.map((n) => [n.id, n]));
    return { ...cloneSubtree({ ...ui, nodes }, r.rootId), parentId: r.parentId };
  });
  const assets = clip.assets;
  useApp.getState().commit("Pegar", (d) => {
    if (!d.ui) return d;
    let next = d.ui;
    for (const r of fresh) {
      const root = r.nodes[0];
      const parent = r.parentId && next.nodes[r.parentId] ? r.parentId : null;
      // Si el original sigue ahí, la copia se corre para que se vea.
      const taken = Object.values(next.nodes).some((n) => (n.parentId ?? null) === parent && n.x === root.x && n.y === root.y && n.w === root.w && n.h === root.h);
      const offset = taken ? 24 : 0;
      next = { ...next, nodes: { ...next.nodes, ...Object.fromEntries(r.nodes.slice(1).map((n) => [n.id, n])) } };
      next = addNode(next, { ...root, x: root.x + offset, y: root.y + offset }, parent, { pageId });
    }
    return { ...assets.reduce((acc, a) => addAsset(acc, a), d), ui: next };
  });
  useUi.getState().setSel(fresh.map((r) => r.rootId));
  return true;
}
