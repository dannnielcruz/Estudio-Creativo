import { patchUiNode } from "./textruns";
import { uid } from "../ids";
import { colorIn, effectiveMode } from "./modes";
import { addNode, cloneSubtree, descendantsOf, getNode, newUiNode, pageOf, updateNode } from "./model";
import type { ComponentProp, Effect, UiComponent, UiData, UiNode, OverridableKey } from "./types";

// ---------- Resolución (instancias expandidas + estilos aplicados) ----------

export interface RNode {
  /** Id de render: el del nodo, o `instancia/origen` dentro de instancias. */
  id: string;
  src: string;
  node: UiNode;
  children: RNode[];
  /** Id de la instancia raíz que contiene este nodo (si viene de una). */
  inInstance?: string;
  /** Tamaño de diseño (el guardado) para calcular restricciones; en instancias, el del componente. */
  design?: { w: number; h: number };
}

/** Aplica estilos compartidos (color, texto, efecto) sobre un nodo. */
export function applyStyles(ui: UiData, n: UiNode, mode: string = ui.styles.activeMode): UiNode {
  const s = n.styles; if (!s.fill && !s.stroke && !s.text && !s.effect) return n;
  const out = { ...n };
  if (s.fill && ui.styles.colors[s.fill]) out.fill = colorIn(ui, ui.styles.colors[s.fill], mode);
  if (s.stroke && ui.styles.colors[s.stroke]) out.stroke = colorIn(ui, ui.styles.colors[s.stroke], mode);
  if (s.text && ui.styles.texts[s.text]) { const t = ui.styles.texts[s.text]; Object.assign(out, { fontFamily: t.fontFamily, fontSize: t.fontSize, fontWeight: t.fontWeight, lineHeight: t.lineHeight, letterSpacing: t.letterSpacing }); }
  if (s.effect && ui.styles.effects[s.effect]) out.effects = ui.styles.effects[s.effect].effects;
  return out;
}

/** Propiedades propias de la instancia (el resto de sus cambios son sobrescrituras del componente). */
export const INSTANCE_OWN = new Set(["x", "y", "w", "h", "sizeW", "sizeH", "name", "visible", "locked", "opacity", "constraints", "interactions", "flowStart", "parentId", "children", "mode"]);

const MAX_DEPTH = 8;

export function resolveNode(ui: UiData, id: string): RNode | null {
  return build(ui, id, {}, "", "", 0, undefined, undefined);
}

function build(ui: UiData, srcId: string, ov: UiNode["overrides"], keyPrefix: string, ridPrefix: string, depth: number, inInstance: string | undefined, inherited: string | undefined): RNode | null {
  const base = ui.nodes[srcId]; if (!base) return null;
  const key = keyPrefix + srcId;
  const patch = ov[key];
  const merged: UiNode = patch ? patchUiNode(base, patch as Partial<UiNode>) : base;
  const rid = ridPrefix + srcId;
  const mode = effectiveMode(ui, inherited, merged.mode);
  if (merged.type === "instance") {
    const comp = merged.instanceOf ? ui.components[merged.instanceOf] : undefined;
    const root = comp && ui.nodes[comp.rootId];
    if (!comp || !root || depth >= MAX_DEPTH) {
      return { id: rid, src: srcId, node: { ...merged, type: "frame", children: [], fill: "#f1f1f5", name: merged.name }, children: [], inInstance };
    }
    // sobrescrituras propias + las que vienen de fuera dirigidas a este nodo
    const inner: UiNode["overrides"] = { ...merged.overrides };
    for (const [k, v] of Object.entries(propOverrides(comp, merged.propValues))) inner[k] = { ...(inner[k] ?? {}), ...v };
    for (const [k, v] of Object.entries(ov)) if (k.startsWith(key + "/")) inner[k.slice(key.length + 1)] = { ...(inner[k.slice(key.length + 1)] ?? {}), ...v };
    const r = buildRoot(ui, comp, inner, rid, depth + 1, inInstance ?? rid, mode);
    if (!r) return null;
    const own: Partial<UiNode> = {
      x: merged.x, y: merged.y, w: merged.w, h: merged.h, sizeW: merged.sizeW, sizeH: merged.sizeH, name: merged.name,
      visible: merged.visible, locked: merged.locked, opacity: merged.opacity, constraints: merged.constraints,
      interactions: merged.interactions, flowStart: merged.flowStart, parentId: merged.parentId,
    };
    r.design = { w: root.w, h: root.h };
    r.node = { ...r.node, ...own, id: rid, instanceOf: comp.id, componentId: undefined, type: "frame" };
    return r;
  }
  const n = applyStyles(ui, merged, mode);
  const children: RNode[] = [];
  for (const c of base.children) { const r = build(ui, c, ov, keyPrefix, ridPrefix, depth, inInstance, mode); if (r) children.push(r); }
  return { id: rid, src: srcId, node: { ...n, id: rid }, children, inInstance };
}

function buildRoot(ui: UiData, comp: UiComponent, ov: UiNode["overrides"], rid: string, depth: number, inInstance: string, mode: string): RNode | null {
  const root = ui.nodes[comp.rootId]; if (!root) return null;
  const patch = ov[root.id];
  const m = effectiveMode(ui, mode, root.mode);
  const merged = applyStyles(ui, patch ? patchUiNode(root, patch as Partial<UiNode>) : root, m);
  const children: RNode[] = [];
  for (const c of root.children) { const r = build(ui, c, ov, "", rid + "/", depth, inInstance, m); if (r) children.push(r); }
  return { id: rid, src: root.id, node: { ...merged, id: rid }, children, inInstance };
}

/** Descompone un id de render en el nodo real o la instancia + clave de sobrescritura. */
export function parseRid(ui: UiData, rid: string): { kind: "node"; id: string } | { kind: "child"; instId: string; key: string } | null {
  if (ui.nodes[rid]) return { kind: "node", id: rid };
  const i = rid.indexOf("/"); if (i < 0) return null;
  const inst = rid.slice(0, i);
  return ui.nodes[inst] ? { kind: "child", instId: inst, key: rid.slice(i + 1) } : null;
}

/** Cambia propiedades de un nodo por id de render: edita el nodo real o guarda una sobrescritura en la instancia. */
export function patchByRid(ui: UiData, rid: string, patch: Partial<UiNode>): UiData {
  const p = parseRid(ui, rid); if (!p) return ui;
  if (p.kind === "child") return setOverride(ui, p.instId, p.key, patch);
  const n = ui.nodes[p.id];
  if (n.type !== "instance") return updateNode(ui, p.id, patch);
  const own: Partial<UiNode> = {}; const over: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) (INSTANCE_OWN.has(k) ? (own as Record<string, unknown>) : over)[k] = v;
  let out = Object.keys(own).length ? updateNode(ui, p.id, own) : ui;
  const comp = n.instanceOf ? ui.components[n.instanceOf] : undefined;
  if (comp && Object.keys(over).length) out = setOverride(out, p.id, comp.rootId, over as Partial<UiNode>);
  return out;
}

export function setOverride(ui: UiData, instId: string, key: string, patch: Partial<UiNode>): UiData {
  const inst = ui.nodes[instId]; if (!inst || inst.type !== "instance") return ui;
  const prev = (inst.overrides[key] ?? {}) as Partial<UiNode>;
  const cur = { ...prev, ...patch } as Record<string, unknown>;
  // Si la instancia ya tenía tramos propios, siguen al texto que se escribe en ella.
  const source = ui.nodes[key.slice(key.lastIndexOf("/") + 1)];
  if (prev.runs && source && !("runs" in patch)) cur.runs = patchUiNode({ ...source, ...prev } as UiNode, patch).runs ?? [];
  return updateNode(ui, instId, { overrides: { ...inst.overrides, [key]: cur as UiNode["overrides"][string] } });
}

/** Quita sobrescrituras (de un nodo o todas). */
export function resetOverrides(ui: UiData, instId: string, key?: string): UiData {
  const inst = ui.nodes[instId]; if (!inst) return ui;
  if (!key) return updateNode(ui, instId, { overrides: {} });
  const o = { ...inst.overrides }; delete o[key]; return updateNode(ui, instId, { overrides: o });
}
export const overrideCount = (inst: UiNode): number => Object.values(inst.overrides).reduce((a, p) => a + Object.keys(p).length, 0);
export const hasOverride = (inst: UiNode, key: string, prop: OverridableKey): boolean => !!inst.overrides[key] && prop in inst.overrides[key];

// ---------- Componentes ----------

/** Convierte un frame en componente principal (un contenedor si el nodo no es frame). */
export function makeComponent(ui: UiData, nodeId: string, name?: string): { ui: UiData; id: string } | null {
  let n = ui.nodes[nodeId]; if (!n || n.type === "instance" || n.componentId) return null;
  let out = ui; let rootId = nodeId;
  if (n.type !== "frame") {
    // envolver en un frame del tamaño del nodo
    const frame = newUiNode("frame", { name: n.name, x: n.x, y: n.y, w: n.w, h: n.h, fill: null, sizeW: n.sizeW === "hug" ? "hug" : "fixed", sizeH: n.sizeH === "hug" ? "hug" : "fixed" });
    const parent = n.parentId; const idx = parent ? out.nodes[parent].children.indexOf(nodeId) : (pageOf(out, nodeId)?.roots.indexOf(nodeId) ?? 0);
    const pageId = pageOf(out, nodeId)?.id;
    out = addNode(out, frame, parent, { index: idx, pageId });
    // mover el nodo dentro del frame
    out = moveInto(out, nodeId, frame.id);
    out = updateNode(out, nodeId, { x: 0, y: 0 });
    rootId = frame.id; n = out.nodes[rootId];
  }
  const id = uid("comp");
  const comp: UiComponent = { id, name: name ?? n.name, rootId };
  out = updateNode(out, rootId, { componentId: id, flowStart: false });
  return { ui: { ...out, components: { ...out.components, [id]: comp } }, id };
}

function moveInto(ui: UiData, id: string, parentId: string): UiData {
  const n = ui.nodes[id]; const nodes = { ...ui.nodes }; let pages = ui.pages;
  if (n.parentId) nodes[n.parentId] = { ...nodes[n.parentId], children: nodes[n.parentId].children.filter((c) => c !== id) };
  else pages = pages.map((p) => ({ ...p, roots: p.roots.filter((r) => r !== id) }));
  nodes[id] = { ...n, parentId };
  nodes[parentId] = { ...nodes[parentId], children: [...nodes[parentId].children, id] };
  return { ...ui, nodes, pages };
}

export function instantiate(ui: UiData, componentId: string, parentId: string | null, opts: { x?: number; y?: number; pageId?: string; index?: number } = {}): { ui: UiData; id: string } | null {
  const comp = ui.components[componentId]; const root = comp && ui.nodes[comp.rootId]; if (!comp || !root) return null;
  // evitar que un componente se contenga a sí mismo
  if (parentId && (parentId === root.id || descendantsOf(ui, root.id).some((d) => d.id === parentId))) return null;
  const inst = newUiNode("instance", {
    name: comp.name, instanceOf: componentId, x: opts.x ?? 0, y: opts.y ?? 0, w: root.w, h: root.h, sizeW: root.sizeW, sizeH: root.sizeH,
    constraints: { h: "left", v: "top" },
  });
  return { ui: addNode(ui, inst, parentId, { index: opts.index, pageId: opts.pageId }), id: inst.id };
}

export const instancesOf = (ui: UiData, componentId: string): UiNode[] => Object.values(ui.nodes).filter((n) => n.type === "instance" && n.instanceOf === componentId);

/** Convierte una instancia en un frame normal (sin vínculo al componente). */
export function detachInstance(ui: UiData, instId: string): UiData {
  const inst = ui.nodes[instId]; if (!inst || inst.type !== "instance") return ui;
  const r = resolveNode(ui, instId); if (!r) return ui;
  const made: UiNode[] = [];
  const conv = (rn: RNode, parentId: string | null, isRoot: boolean): string => {
    const id = isRoot ? instId : uid("n");
    const kids = rn.children.map((c) => conv(c, id, false));
    const { instanceOf: _i, componentId: _c, overrides: _o, ...rest } = rn.node as UiNode & { instanceOf?: string };
    made.push({ ...(rest as UiNode), id, parentId, children: kids, type: rn.node.type === "instance" ? "frame" : rn.node.type, overrides: {}, styles: isRoot ? rn.node.styles : rn.node.styles,
      interactions: isRoot ? inst.interactions : [], flowStart: isRoot ? inst.flowStart : false, grids: rn.node.grids.map((g) => ({ ...g, id: uid("grid") })) });
    return id;
  };
  conv(r, inst.parentId, true);
  const nodes = { ...ui.nodes };
  // quita sobrescrituras y vínculo; conserva la caja propia (x, y, w, h)
  for (const m of made) nodes[m.id] = m;
  nodes[instId] = { ...nodes[instId], type: "frame", instanceOf: undefined, overrides: {}, x: inst.x, y: inst.y, w: inst.w, h: inst.h, sizeW: inst.sizeW, sizeH: inst.sizeH, name: inst.name };
  return { ...ui, nodes };
}

export function detachAllInstances(ui: UiData, componentId: string, skip?: Set<string>): UiData {
  let out = ui;
  for (const i of instancesOf(ui, componentId)) if (!skip || !skip.has(i.id)) out = detachInstance(out, i.id);
  return out;
}

export function renameComponent(ui: UiData, id: string, name: string): UiData {
  const c = ui.components[id]; if (!c) return ui;
  return { ...ui, components: { ...ui.components, [id]: { ...c, name: name.trim() || c.name } } };
}

// ---------- Variantes ----------

/** Agrega una variante (copia del componente) a un conjunto; crea el conjunto si no existe. */
export function addVariant(ui: UiData, componentId: string, props: Record<string, string>): { ui: UiData; id: string } | null {
  const comp = ui.components[componentId]; const root = comp && ui.nodes[comp.rootId]; if (!comp || !root) return null;
  let out = ui; let setId = comp.setId;
  if (!setId) {
    setId = uid("set");
    out = { ...out, componentSets: { ...out.componentSets, [setId]: { id: setId, name: comp.name, props: {} } } };
  }
  const baseVariant = { ...(comp.variant ?? {}) };
  for (const k of Object.keys(props)) baseVariant[k] ??= "Predeterminado";
  const set = out.componentSets[setId];
  const setProps = { ...set.props };
  for (const src of [baseVariant, props]) for (const [k, v] of Object.entries(src)) setProps[k] = Array.from(new Set([...(setProps[k] ?? []), v]));
  out = { ...out, componentSets: { ...out.componentSets, [setId]: { ...set, props: setProps } }, components: { ...out.components, [componentId]: { ...comp, setId, variant: baseVariant } } };

  const { nodes, rootId } = cloneSubtree(out, comp.rootId);
  const nm = { ...out.nodes }; for (const c of nodes) nm[c.id] = c;
  const id = uid("comp");
  const label = Object.values(props).join(", ");
  nm[rootId] = { ...nodes[0], parentId: root.parentId, componentId: id, name: `${set.name} / ${label}`, x: root.x + root.w + 48, y: root.y };
  out = { ...out, nodes: nm };
  // insertar junto al principal
  if (root.parentId) { const p = out.nodes[root.parentId]; out = { ...out, nodes: { ...out.nodes, [root.parentId]: { ...p, children: [...p.children, rootId] } } }; }
  else out = { ...out, pages: out.pages.map((p) => (p.roots.includes(root.id) ? { ...p, roots: [...p.roots, rootId] } : p)) };
  const variant = { ...baseVariant, ...props };
  out = { ...out, components: { ...out.components, [id]: { id, name: `${set.name} / ${label}`, rootId, setId, variant } } };
  return { ui: out, id };
}

export const variantsOfSet = (ui: UiData, setId: string): UiComponent[] => Object.values(ui.components).filter((c) => c.setId === setId);

/** Mapea ids de nodos entre dos árboles de variantes por (tipo, nombre, orden). */
function nameMap(ui: UiData, a: string, b: string): Record<string, string> {
  const sig = (n: UiNode) => `${n.type}|${n.name}`;
  const index = (rootId: string) => { const m = new Map<string, string[]>(); for (const n of [ui.nodes[rootId], ...descendantsOf(ui, rootId)]) { const k = sig(n); m.set(k, [...(m.get(k) ?? []), n.id]); } return m; };
  const ia = index(a), ib = index(b); const out: Record<string, string> = { [a]: b };
  for (const [k, ids] of ia) { const t = ib.get(k); if (t) ids.forEach((id, i) => { if (t[i]) out[id] = t[i]; }); }
  return out;
}

/** Cambia una instancia a otra variante de su conjunto, conservando las sobrescrituras que se puedan mapear. */
export function setInstanceVariant(ui: UiData, instId: string, props: Record<string, string>): UiData {
  const inst = ui.nodes[instId]; const comp = inst?.instanceOf ? ui.components[inst.instanceOf] : undefined;
  if (!inst || !comp?.setId) return ui;
  const want = { ...(comp.variant ?? {}), ...props };
  const target = variantsOfSet(ui, comp.setId).find((c) => Object.entries(want).every(([k, v]) => c.variant?.[k] === v));
  if (!target || target.id === comp.id) return ui;
  const map = nameMap(ui, comp.rootId, target.rootId);
  const overrides: UiNode["overrides"] = {};
  for (const [k, v] of Object.entries(inst.overrides)) {
    const parts = k.split("/"); const first = map[parts[0]];
    if (first) overrides[[first, ...parts.slice(1)].join("/")] = v;
  }
  const oldRoot = ui.nodes[comp.rootId]; const root = ui.nodes[target.rootId];
  // el tamaño propio de la instancia se conserva salvo que fuera el del componente anterior
  const sameSize = inst.sizeW === oldRoot.sizeW && inst.sizeH === oldRoot.sizeH && inst.w === oldRoot.w && inst.h === oldRoot.h;
  return updateNode(ui, instId, { instanceOf: target.id, overrides, ...(sameSize ? { sizeW: root.sizeW, sizeH: root.sizeH, w: root.w, h: root.h } : {}) });
}

export const effectsEqual = (a: Effect[], b: Effect[]) => JSON.stringify(a) === JSON.stringify(b);

// ---------- Propiedades de componente ----------

/** Sobrescrituras que producen los valores de propiedad de una instancia (por nodo interno). */
export function propOverrides(comp: UiComponent, values: UiNode["propValues"]): UiNode["overrides"] {
  const out: UiNode["overrides"] = {};
  if (!values || !comp.props) return out;
  for (const p of comp.props) {
    if (!(p.id in values)) continue;
    const v = values[p.id];
    const patch: Record<string, unknown> = p.kind === "bool" ? { visible: !!v } : p.kind === "text" ? { text: String(v) } : { instanceOf: String(v) };
    out[p.target] = { ...(out[p.target] ?? {}), ...patch } as UiNode["overrides"][string];
  }
  return out;
}

/** Candidatos de intercambio para una propiedad swap: todos los componentes menos el que la contiene. */
export const swapChoices = (ui: UiData, compId: string): UiComponent[] => Object.values(ui.components).filter((c) => c.id !== compId);

/** Expone una propiedad del componente. El valor predeterminado sale del nodo interno. Devuelve null si el nodo no sirve para ese tipo. */
export function addComponentProp(ui: UiData, compId: string, kind: ComponentProp["kind"], target: string, name?: string): { ui: UiData; id: string } | null {
  const comp = ui.components[compId]; const n = ui.nodes[target]; if (!comp || !n) return null;
  if (!descendantsOf(ui, comp.rootId).some((d) => d.id === target) && target !== comp.rootId) return null;
  if (kind === "text" && n.type !== "text") return null;
  if (kind === "swap" && n.type !== "instance") return null;
  if (kind === "bool" && target === comp.rootId) return null;
  const def: boolean | string = kind === "bool" ? n.visible : kind === "text" ? n.text : n.instanceOf ?? "";
  const id = uid("prop");
  const label = (name ?? "").trim() || (kind === "bool" ? `Mostrar ${n.name}` : kind === "text" ? n.name : `Intercambiar ${n.name}`);
  const props = [...(comp.props ?? []), { id, name: label, kind, target, def }];
  return { ui: { ...ui, components: { ...ui.components, [compId]: { ...comp, props } } }, id };
}

export function removeComponentProp(ui: UiData, compId: string, propId: string): UiData {
  const comp = ui.components[compId]; if (!comp?.props) return ui;
  let out: UiData = { ...ui, components: { ...ui.components, [compId]: { ...comp, props: comp.props.filter((p) => p.id !== propId) } } };
  for (const i of instancesOf(ui, compId)) if (i.propValues && propId in i.propValues) { const { [propId]: _x, ...rest } = i.propValues; out = updateNode(out, i.id, { propValues: rest }); }
  return out;
}

/** Fija el valor de una propiedad en una instancia; `undefined` la devuelve al valor del componente. */
export function setInstanceProp(ui: UiData, instId: string, propId: string, value: boolean | string | undefined): UiData {
  const inst = ui.nodes[instId]; const comp = inst?.instanceOf ? ui.components[inst.instanceOf] : undefined;
  if (!inst || inst.type !== "instance" || !comp?.props?.some((p) => p.id === propId)) return ui;
  const vals = { ...(inst.propValues ?? {}) };
  if (value === undefined) delete vals[propId]; else vals[propId] = value;
  return updateNode(ui, instId, { propValues: vals });
}

/** Valor efectivo de una propiedad en una instancia. */
export const instanceProp = (inst: UiNode, p: ComponentProp): boolean | string => inst.propValues && p.id in inst.propValues ? inst.propValues[p.id] : p.def;
