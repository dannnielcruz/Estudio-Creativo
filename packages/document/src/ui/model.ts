import { patchUiNode } from "./textruns";
import { APP_INTER } from "../interfont";
import { uid } from "../ids";
import { detachAllInstances } from "./components";
import type { UiComponent, UiData, UiNode, UiNodeType, UiPage, AutoLayout, Constraints, Interaction } from "./types";

export const DEFAULT_FONT = APP_INTER;

export function defaultAutoLayout(dir: "row" | "column" = "column"): AutoLayout {
  return { dir, gap: 12, padT: 16, padR: 16, padB: 16, padL: 16, primary: "start", counter: "start" };
}

export function newUiNode(type: UiNodeType, patch: Partial<UiNode> = {}): UiNode {
  const names: Record<UiNodeType, string> = { frame: "Frame", rect: "Rectángulo", ellipse: "Elipse", text: "Texto", image: "Imagen", instance: "Instancia" };
  const isText = type === "text";
  return {
    id: uid("n"), name: names[type], type, parentId: null, children: [],
    x: 0, y: 0, w: type === "text" ? 120 : 100, h: type === "text" ? 24 : 100,
    sizeW: isText ? "hug" : "fixed", sizeH: isText ? "hug" : "fixed",
    visible: true, locked: false, opacity: 1, radius: 0,
    fill: type === "frame" ? "#ffffff" : isText ? "#191b24" : type === "image" ? null : "#d9d9e3",
    stroke: null, strokeWidth: 0, effects: [], styles: {},
    constraints: { h: "left", v: "top" },
    layout: null, clip: false, grids: [],
    text: "Texto", fontFamily: DEFAULT_FONT, fontSize: 16, fontWeight: 400, lineHeight: 1.4, letterSpacing: 0, textAlign: "left",
    assetId: null, fit: "cover", overrides: {}, interactions: [],
    ...patch,
  };
}

export function createUiData(): UiData {
  const page: UiPage = { id: uid("page"), name: "Página 1", roots: [] };
  return {
    version: 1, pages: [page], nodes: {}, components: {}, componentSets: {},
    styles: { colors: {}, texts: {}, effects: {}, modes: [{ id: "mode_base", name: "Claro" }], activeMode: "mode_base", brand: null },
  };
}

// ---------- consulta ----------

export const getNode = (ui: UiData, id: string | null | undefined): UiNode | undefined => (id ? ui.nodes[id] : undefined);

export function ancestorsOf(ui: UiData, id: string): UiNode[] {
  const out: UiNode[] = []; let n = ui.nodes[id]?.parentId ? ui.nodes[ui.nodes[id].parentId!] : undefined;
  while (n) { out.push(n); n = n.parentId ? ui.nodes[n.parentId] : undefined; }
  return out;
}
export const rootOf = (ui: UiData, id: string): UiNode | undefined => { const a = ancestorsOf(ui, id); return a.length ? a[a.length - 1] : ui.nodes[id]; };
export const isDescendant = (ui: UiData, id: string, ofId: string): boolean => ancestorsOf(ui, id).some((a) => a.id === ofId);
export const pageOf = (ui: UiData, id: string): UiPage | undefined => { const r = rootOf(ui, id); return r ? ui.pages.find((p) => p.roots.includes(r.id)) : undefined; };

export function descendantsOf(ui: UiData, id: string): UiNode[] {
  const out: UiNode[] = []; const walk = (n: UiNode) => { for (const c of n.children) { const k = ui.nodes[c]; if (k) { out.push(k); walk(k); } } };
  if (ui.nodes[id]) walk(ui.nodes[id]); return out;
}
/** Frames de nivel superior de una página (los "pantallas" del prototipo). */
export const framesOf = (ui: UiData, pageId: string): UiNode[] =>
  (ui.pages.find((p) => p.id === pageId)?.roots ?? []).map((id) => ui.nodes[id]).filter((n): n is UiNode => !!n && n.type === "frame" && !n.componentId);
export const allScreens = (ui: UiData): UiNode[] => ui.pages.flatMap((p) => framesOf(ui, p.id));

// ---------- edición ----------

const cloneUi = (ui: UiData, patch: Partial<UiData>): UiData => ({ ...ui, ...patch });

export function addNode(ui: UiData, node: UiNode, parentId: string | null, opts: { pageId?: string; index?: number } = {}): UiData {
  const nodes = { ...ui.nodes };
  const n = { ...node, parentId, children: node.children ?? [] };
  nodes[n.id] = n;
  if (parentId) {
    const p = nodes[parentId]; if (!p) return ui;
    const ch = p.children.slice(); const i = opts.index ?? ch.length; ch.splice(Math.max(0, Math.min(ch.length, i)), 0, n.id);
    nodes[parentId] = { ...p, children: ch };
    return cloneUi(ui, { nodes });
  }
  const pageId = opts.pageId ?? ui.pages[0].id;
  const pages = ui.pages.map((p) => { if (p.id !== pageId) return p; const r = p.roots.slice(); r.splice(opts.index ?? r.length, 0, n.id); return { ...p, roots: r }; });
  return cloneUi(ui, { nodes, pages });
}

export function updateNode(ui: UiData, id: string, patch: Partial<UiNode>): UiData {
  const n = ui.nodes[id]; if (!n) return ui;
  const next = patchUiNode(n, patch);
  if ("opacity" in patch) next.opacity = Math.min(1, Math.max(0, next.opacity));
  if ("w" in patch) next.w = Math.max(0, next.w);
  if ("h" in patch) next.h = Math.max(0, next.h);
  return cloneUi(ui, { nodes: { ...ui.nodes, [id]: next } });
}

/** Elimina un nodo y su subárbol. Limpia interacciones que apuntaban a frames borrados y desvincula instancias de componentes borrados. */
export function removeNode(ui: UiData, id: string): UiData {
  if (!ui.nodes[id]) return ui;
  // Las instancias de componentes que desaparecen se desvinculan antes de borrar.
  let base = ui;
  const goneNow = new Set<string>([id, ...descendantsOf(ui, id).map((d) => d.id)]);
  for (const c of Object.values(ui.components)) if (goneNow.has(c.rootId)) base = detachAllInstances(base, c.id, goneNow);
  const n = base.nodes[id];
  const gone = new Set<string>([id, ...descendantsOf(base, id).map((d) => d.id)]);
  const nodes: Record<string, UiNode> = {};
  for (const [k, v] of Object.entries(base.nodes)) if (!gone.has(k)) nodes[k] = v;
  if (n.parentId && nodes[n.parentId]) nodes[n.parentId] = { ...nodes[n.parentId], children: nodes[n.parentId].children.filter((c) => c !== id) };
  const pages = base.pages.map((p) => ({ ...p, roots: p.roots.filter((r) => !gone.has(r)) }));
  const components: Record<string, UiComponent> = {};
  for (const [k, c] of Object.entries(base.components)) if (!gone.has(c.rootId)) components[k] = c;
  let out: UiData = { ...base, nodes, pages, components };
  const fixed: Record<string, UiNode> = {};
  for (const [k, v] of Object.entries(out.nodes)) {
    if (v.interactions.some((i) => i.target && gone.has(i.target))) fixed[k] = { ...v, interactions: v.interactions.filter((i) => !(i.target && gone.has(i.target))) };
  }
  if (Object.keys(fixed).length) out = { ...out, nodes: { ...out.nodes, ...fixed } };
  return out;
}

export function moveNode(ui: UiData, id: string, newParentId: string | null, index?: number, pageId?: string): UiData {
  const n = ui.nodes[id]; if (!n) return ui;
  if (newParentId === id || (newParentId && isDescendant(ui, newParentId, id))) return ui;
  if (newParentId && ui.nodes[newParentId]?.type !== "frame") return ui;
  const nodes = { ...ui.nodes };
  let pages = ui.pages;
  // quitar del padre actual
  if (n.parentId) nodes[n.parentId] = { ...nodes[n.parentId], children: nodes[n.parentId].children.filter((c) => c !== id) };
  else pages = pages.map((p) => ({ ...p, roots: p.roots.filter((r) => r !== id) }));
  nodes[id] = { ...n, parentId: newParentId };
  if (newParentId) {
    const ch = nodes[newParentId].children.slice(); const i = index ?? ch.length; ch.splice(Math.max(0, Math.min(ch.length, i)), 0, id);
    nodes[newParentId] = { ...nodes[newParentId], children: ch };
  } else {
    const pid = pageId ?? pages.find((p) => ui.pages.find((q) => q.id === p.id)!.roots.includes(id))?.id ?? pages[0].id;
    pages = pages.map((p) => { if (p.id !== pid) return p; const r = p.roots.slice(); r.splice(index ?? r.length, 0, id); return { ...p, roots: r }; });
  }
  return { ...ui, nodes, pages };
}

/** Reordena un nodo dentro de su padre (delta +1 = hacia arriba / adelante). */
export function reorderNode(ui: UiData, id: string, to: number | "front" | "back" | "forward" | "backward"): UiData {
  const n = ui.nodes[id]; if (!n) return ui;
  const list = n.parentId ? ui.nodes[n.parentId].children : (pageOf(ui, id)?.roots ?? []);
  const from = list.indexOf(id);
  const idx = to === "front" ? list.length - 1 : to === "back" ? 0 : to === "forward" ? from + 1 : to === "backward" ? from - 1 : to;
  const clamped = Math.max(0, Math.min(list.length - 1, idx));
  if (clamped === from) return ui;
  const next = list.slice(); next.splice(from, 1); next.splice(clamped, 0, id);
  if (n.parentId) return { ...ui, nodes: { ...ui.nodes, [n.parentId]: { ...ui.nodes[n.parentId], children: next } } };
  return { ...ui, pages: ui.pages.map((p) => (p.roots.includes(id) ? { ...p, roots: next } : p)) };
}

/** Copia profunda de un subárbol con ids nuevos. Devuelve nodos nuevos (sin insertar) y el id de la raíz copiada. */
export function cloneSubtree(ui: UiData, id: string): { nodes: UiNode[]; rootId: string; map: Record<string, string> } {
  const map: Record<string, string> = {};
  const list = [ui.nodes[id], ...descendantsOf(ui, id)];
  for (const n of list) map[n.id] = uid("n");
  const nodes = list.map((n) => ({
    ...n, id: map[n.id], parentId: n.parentId && map[n.parentId] ? map[n.parentId] : null,
    children: n.children.map((c) => map[c]), componentId: undefined, flowStart: false,
    grids: n.grids.map((g) => ({ ...g, id: uid("grid") })),
    interactions: n.interactions.map((i) => ({ ...i, id: uid("ix"), target: i.target && map[i.target] ? map[i.target] : i.target })),
  }));
  return { nodes, rootId: map[id], map };
}

export function duplicateNode(ui: UiData, id: string, offset = { x: 24, y: 24 }): { ui: UiData; id: string | null } {
  const n = ui.nodes[id]; if (!n) return { ui, id: null };
  const { nodes, rootId } = cloneSubtree(ui, id);
  const nm = { ...ui.nodes }; for (const c of nodes) nm[c.id] = c;
  const root = nodes[0];
  const inAuto = !!(n.parentId && ui.nodes[n.parentId]?.layout);
  nm[rootId] = { ...root, name: `${n.name} copia`, x: inAuto ? n.x : n.x + offset.x, y: inAuto ? n.y : n.y + offset.y, parentId: n.parentId };
  let out: UiData = { ...ui, nodes: nm };
  if (n.parentId) { const p = out.nodes[n.parentId]; const ch = p.children.slice(); ch.splice(ch.indexOf(id) + 1, 0, rootId); out = { ...out, nodes: { ...out.nodes, [n.parentId]: { ...p, children: ch } } }; }
  else out = { ...out, pages: out.pages.map((p) => { const i = p.roots.indexOf(id); if (i < 0) return p; const r = p.roots.slice(); r.splice(i + 1, 0, rootId); return { ...p, roots: r }; }) };
  return { ui: out, id: rootId };
}

// ---------- páginas ----------

export function addPage(ui: UiData, name?: string): { ui: UiData; id: string } {
  const p: UiPage = { id: uid("page"), name: name ?? `Página ${ui.pages.length + 1}`, roots: [] };
  return { ui: { ...ui, pages: [...ui.pages, p] }, id: p.id };
}
export const renamePage = (ui: UiData, id: string, name: string): UiData => ({ ...ui, pages: ui.pages.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name } : p)) });
export function removePage(ui: UiData, id: string): UiData {
  if (ui.pages.length <= 1) return ui; const p = ui.pages.find((x) => x.id === id); if (!p) return ui;
  let out = ui; for (const r of p.roots) out = removeNode(out, r);
  return { ...out, pages: out.pages.filter((x) => x.id !== id) };
}

// ---------- restricciones ----------

/** Geometría de un hijo tras cambiar el tamaño del padre, según sus restricciones. */
export function applyConstraints(c: { x: number; y: number; w: number; h: number }, k: Constraints,
  from: { w: number; h: number }, to: { w: number; h: number }): { x: number; y: number; w: number; h: number } {
  const dw = to.w - from.w, dh = to.h - from.h;
  let { x, y, w, h } = c;
  switch (k.h) {
    case "right": x += dw; break;
    case "leftright": w += dw; break;
    case "center": x += dw / 2; break;
    case "scale": if (from.w) { const s = to.w / from.w; x *= s; w *= s; } break;
  }
  switch (k.v) {
    case "bottom": y += dh; break;
    case "topbottom": h += dh; break;
    case "center": y += dh / 2; break;
    case "scale": if (from.h) { const s = to.h / from.h; y *= s; h *= s; } break;
  }
  return { x, y, w: Math.max(0, w), h: Math.max(0, h) };
}

/** Cambia el tamaño de un nodo; los hijos de un frame sin auto layout se ajustan según sus restricciones. */
export function resizeNode(ui: UiData, id: string, w: number, h: number): UiData {
  const n = ui.nodes[id]; if (!n) return ui;
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  let out = updateNode(ui, id, { w, h, sizeW: n.sizeW === "hug" ? "fixed" : n.sizeW, sizeH: n.sizeH === "hug" ? "fixed" : n.sizeH });
  if (n.type === "frame" && !n.layout && (w !== n.w || h !== n.h)) {
    for (const cid of n.children) {
      const c = out.nodes[cid]; if (!c) continue;
      const g = applyConstraints(c, c.constraints, n, { w, h });
      out = c.type === "frame" && !c.layout ? resizeNode(updateNode(out, cid, { x: g.x, y: g.y }), cid, g.w, g.h) : updateNode(out, cid, { x: g.x, y: g.y, w: g.w, h: g.h });
    }
  }
  return out;
}

// ---------- interacciones ----------

export const defaultTransition = (): Interaction["transition"] => ({ type: "slide-left", duration: 300, easing: "ease-out" });
