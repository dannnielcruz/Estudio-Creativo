import { addNode, defaultAutoLayout, getNode, moveNode, newUiNode, removeNode, updateNode, framesOf } from "./model";
import { bakeLayout, approxMeasurer, type Measurer } from "./layout";
import { deviceById } from "./devices";
import { newGrid } from "./grids";
import type { AutoLayout, LayoutGrid, UiData, UiNode } from "./types";

/** Crea un frame (pantalla) a la derecha del último de la página. */
export function addScreen(ui: UiData, pageId: string, opts: { deviceId?: string; w?: number; h?: number; name?: string; x?: number; y?: number } = {}): { ui: UiData; id: string } {
  const dev = deviceById(opts.deviceId);
  const w = opts.w ?? dev?.w ?? 402, h = opts.h ?? dev?.h ?? 874;
  const frames = framesOf(ui, pageId);
  const x = opts.x ?? (frames.length ? Math.max(...frames.map((f) => f.x + f.w)) + 80 : 0);
  const y = opts.y ?? (frames.length ? frames[0].y : 0);
  const f = newUiNode("frame", { name: opts.name ?? dev?.name ?? `Frame ${w}×${h}`, x, y, w, h, device: dev?.id, clip: true });
  return { ui: addNode(ui, f, null, { pageId }), id: f.id };
}

/** Cambia un frame a otro dispositivo (conserva el contenido según restricciones). */
export function setDevice(ui: UiData, frameId: string, deviceId: string): UiData {
  const d = deviceById(deviceId); if (!d) return ui;
  return updateNode(ui, frameId, { device: d.id, name: getNode(ui, frameId)?.name, w: d.w, h: d.h });
}

// ---------- Agrupar ----------

const hugBox = (n: UiNode) => ({ x: n.x, y: n.y, w: n.w, h: n.h });

/** Envuelve nodos hermanos en un frame nuevo del tamaño de su conjunto. */
export function groupInFrame(ui: UiData, ids: string[], name = "Grupo"): { ui: UiData; id: string } | null {
  const nodes = ids.map((i) => ui.nodes[i]).filter(Boolean);
  if (!nodes.length) return null;
  const parent = nodes[0].parentId; if (nodes.some((n) => n.parentId !== parent)) return null;
  if (parent && ui.nodes[parent]?.layout) {
    // en auto layout: el grupo ocupa el lugar del primero y conserva el orden
    const list = ui.nodes[parent].children; const sorted = ids.slice().sort((a, b) => list.indexOf(a) - list.indexOf(b));
    const f = newUiNode("frame", { name, fill: null, sizeW: "hug", sizeH: "hug", layout: { ...defaultAutoLayout("column"), gap: 0, padT: 0, padR: 0, padB: 0, padL: 0 } });
    let out = addNode(ui, f, parent, { index: list.indexOf(sorted[0]) });
    for (const i of sorted) out = moveNode(out, i, f.id);
    return { ui: out, id: f.id };
  }
  const bs = nodes.map(hugBox);
  const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
  const w = Math.max(...bs.map((b) => b.x + b.w)) - x, h = Math.max(...bs.map((b) => b.y + b.h)) - y;
  const list = parent ? ui.nodes[parent].children : (ui.pages.find((p) => p.roots.includes(ids[0]))?.roots ?? []);
  const idx = Math.max(...ids.map((i) => list.indexOf(i))) - ids.length + 1;
  const pageId = ui.pages.find((p) => p.roots.includes(ids[0]))?.id;
  const f = newUiNode("frame", { name, x, y, w, h, fill: null });
  let out = addNode(ui, f, parent, { index: Math.max(0, idx), pageId });
  for (const n of nodes.slice().sort((a, b) => list.indexOf(a.id) - list.indexOf(b.id))) {
    out = moveNode(out, n.id, f.id); out = updateNode(out, n.id, { x: n.x - x, y: n.y - y });
  }
  return { ui: out, id: f.id };
}

/** Deshace un grupo: los hijos pasan al padre y el frame se elimina. */
export function ungroup(ui: UiData, frameId: string): { ui: UiData; ids: string[] } {
  const f = ui.nodes[frameId]; if (!f || f.type !== "frame") return { ui, ids: [] };
  const parent = f.parentId; const pageId = ui.pages.find((p) => p.roots.includes(frameId))?.id;
  const list = parent ? ui.nodes[parent].children : (ui.pages.find((p) => p.id === pageId)?.roots ?? []);
  let at = list.indexOf(frameId); let out = ui; const ids = f.children.slice();
  for (const c of ids) {
    const n = out.nodes[c];
    out = moveNode(out, c, parent, at++, pageId); out = updateNode(out, c, { x: n.x + f.x, y: n.y + f.y });
  }
  return { ui: removeNode(out, frameId), ids };
}

// ---------- Auto layout ----------

/** Activa auto layout infiriendo dirección, orden, espacio y relleno a partir de la posición de los hijos. */
export function enableAutoLayout(ui: UiData, frameId: string): UiData {
  const f = ui.nodes[frameId]; if (!f || f.type !== "frame") return ui;
  const kids = f.children.map((c) => ui.nodes[c]).filter((k) => k && k.visible);
  if (!kids.length) return updateNode(ui, frameId, { layout: defaultAutoLayout("column") });
  const xs = kids.map((k) => k.x), ys = kids.map((k) => k.y);
  const spreadX = Math.max(...kids.map((k) => k.x + k.w)) - Math.min(...xs), spreadY = Math.max(...kids.map((k) => k.y + k.h)) - Math.min(...ys);
  const dir: AutoLayout["dir"] = spreadX > spreadY ? "row" : "column";
  const sorted = kids.slice().sort((a, b) => (dir === "row" ? a.x - b.x : a.y - b.y));
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i++) gaps.push(dir === "row" ? sorted[i].x - (sorted[i - 1].x + sorted[i - 1].w) : sorted[i].y - (sorted[i - 1].y + sorted[i - 1].h));
  const med = gaps.length ? gaps.slice().sort((a, b) => a - b)[Math.floor((gaps.length - 1) / 2)] : 12;
  const minX = Math.min(...xs), minY = Math.min(...ys);
  const maxX = Math.max(...kids.map((k) => k.x + k.w)), maxY = Math.max(...kids.map((k) => k.y + k.h));
  const layout: AutoLayout = {
    dir, gap: Math.max(0, Math.round(med)), primary: "start", counter: "start",
    padL: Math.max(0, Math.round(minX)), padT: Math.max(0, Math.round(minY)),
    padR: Math.max(0, Math.round(f.w - maxX)), padB: Math.max(0, Math.round(f.h - maxY)),
  };
  // el orden de los hijos sigue el orden visual
  const rest = f.children.filter((c) => !sorted.some((s) => s.id === c));
  return updateNode(ui, frameId, { layout, children: [...sorted.map((s) => s.id), ...rest] });
}

/** Desactiva auto layout dejando cada hijo donde estaba. */
export function disableAutoLayout(ui: UiData, frameId: string, m: Measurer = approxMeasurer): UiData {
  const baked = bakeLayout(ui, frameId, m);
  return updateNode(baked, frameId, { layout: null });
}

export function setLayoutProp(ui: UiData, frameId: string, patch: Partial<AutoLayout>): UiData {
  const f = ui.nodes[frameId]; if (!f?.layout) return ui;
  return updateNode(ui, frameId, { layout: { ...f.layout, ...patch } });
}

// ---------- Alineación ----------

export type AlignHow = "left" | "hcenter" | "right" | "top" | "vmiddle" | "bottom";
/** Alinea nodos hermanos entre sí o respecto al padre (frames sin auto layout). */
export function alignNodes(ui: UiData, ids: string[], how: AlignHow, rel: "selection" | "parent" = "selection"): UiData {
  const nodes = ids.map((i) => ui.nodes[i]).filter(Boolean); if (!nodes.length) return ui;
  const parent = nodes[0].parentId ? ui.nodes[nodes[0].parentId] : null;
  if (parent?.layout) return ui;
  const box = rel === "parent" && parent ? { x: 0, y: 0, w: parent.w, h: parent.h }
    : { x: Math.min(...nodes.map((n) => n.x)), y: Math.min(...nodes.map((n) => n.y)), w: 0, h: 0 };
  if (!(rel === "parent" && parent)) { box.w = Math.max(...nodes.map((n) => n.x + n.w)) - box.x; box.h = Math.max(...nodes.map((n) => n.y + n.h)) - box.y; }
  let out = ui;
  for (const n of nodes) {
    const p: Partial<UiNode> = {};
    if (how === "left") p.x = box.x; if (how === "hcenter") p.x = box.x + (box.w - n.w) / 2; if (how === "right") p.x = box.x + box.w - n.w;
    if (how === "top") p.y = box.y; if (how === "vmiddle") p.y = box.y + (box.h - n.h) / 2; if (how === "bottom") p.y = box.y + box.h - n.h;
    out = updateNode(out, n.id, p);
  }
  return out;
}

// ---------- Cuadrículas ----------

export function addLayoutGrid(ui: UiData, frameId: string, kind: LayoutGrid["kind"] = "columns"): UiData {
  const f = ui.nodes[frameId]; if (!f) return ui;
  return updateNode(ui, frameId, { grids: [...f.grids, newGrid(kind)] });
}
export function updateLayoutGrid(ui: UiData, frameId: string, gridId: string, patch: Partial<LayoutGrid>): UiData {
  const f = ui.nodes[frameId]; if (!f) return ui;
  return updateNode(ui, frameId, { grids: f.grids.map((g) => (g.id === gridId ? { ...g, ...patch } : g)) });
}
export function removeLayoutGrid(ui: UiData, frameId: string, gridId: string): UiData {
  const f = ui.nodes[frameId]; if (!f) return ui;
  return updateNode(ui, frameId, { grids: f.grids.filter((g) => g.id !== gridId) });
}
