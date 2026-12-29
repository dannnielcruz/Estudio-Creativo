import { layoutRoot, approxMeasurer, flattenLayout, type LNode, type Measurer } from "./layout";
import { renderFrameLayout, type FrameSvg, type UiSvgOptions } from "./svg";
import { renameComponent } from "./components";
import { allScreens } from "./model";
import type { UiData, UiNode } from "./types";

/** Smart Animate (U2, ADR 0052): entre dos pantallas, las capas con el mismo nombre y tipo se mueven, cambian de tamaño y de color; las demás aparecen o se desvanecen. */

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function parseColor(c: string): [number, number, number, number] | null {
  let m = /^#([0-9a-f]{3,8})$/i.exec(c);
  if (m) {
    let h = m[1]; if (h.length === 3 || h.length === 4) h = [...h].map((x) => x + x).join("");
    if (h.length !== 6 && h.length !== 8) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
  }
  m = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?\s*\)$/i.exec(c);
  return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null;
}
/** Mezcla dos colores; si alguno no es un color liso (degradado), cambia a la mitad. */
export function mixPaint(a: unknown, b: unknown, t: number): unknown {
  if (typeof a === "string" && typeof b === "string") {
    const pa = parseColor(a), pb = parseColor(b);
    if (pa && pb) return `rgba(${Math.round(lerp(pa[0], pb[0], t))},${Math.round(lerp(pa[1], pb[1], t))},${Math.round(lerp(pa[2], pb[2], t))},${+lerp(pa[3], pb[3], t).toFixed(3)})`;
  }
  return t < 0.5 ? a : b;
}

const keyOf = (l: LNode) => `${l.node.type}|${l.node.name}`;

/** Pares (origen, destino) con el mismo nombre y tipo; la n-ésima repetición de uno casa con la n-ésima del otro. Nunca incluye la raíz. */
export function smartMatches(from: LNode, to: LNode): Map<string, LNode> {
  const pool = new Map<string, LNode[]>();
  for (const l of flattenLayout(from)) { if (l.id === from.id) continue; const k = keyOf(l); (pool.get(k) ?? pool.set(k, []).get(k)!).push(l); }
  const out = new Map<string, LNode>(); // id destino -> nodo origen
  for (const l of flattenLayout(to)) { if (l.id === to.id) continue; const arr = pool.get(keyOf(l)); const m = arr?.shift(); if (m) out.set(l.id, m); }
  return out;
}

/** Árbol del destino en el instante `t` (0 = origen, 1 = destino). */
export function smartFrameAt(from: LNode, to: LNode, t: number): LNode {
  const match = smartMatches(from, to);
  const matchedFrom = new Set([...match.values()].map((m) => m.id));
  const rootAx = lerp(from.ax, to.ax, t), rootAy = lerp(from.ay, to.ay, t);
  const mixNode = (a: UiNode, b: UiNode): UiNode => ({
    ...b, opacity: lerp(a.opacity, b.opacity, t), radius: lerp(a.radius, b.radius, t), strokeWidth: lerp(a.strokeWidth, b.strokeWidth, t),
    fontSize: lerp(a.fontSize, b.fontSize, t), fill: mixPaint(a.fill, b.fill, t) as UiNode["fill"], stroke: mixPaint(a.stroke, b.stroke, t) as UiNode["stroke"],
  });
  const walk = (l: LNode, parentAx: number, parentAy: number): LNode => {
    const src = l.id === to.id ? from : match.get(l.id);
    let ax = l.ax, ay = l.ay, w = l.w, h = l.h; let node = l.node;
    if (src) { ax = lerp(src.ax, l.ax, t); ay = lerp(src.ay, l.ay, t); w = lerp(src.w, l.w, t); h = lerp(src.h, l.h, t); node = mixNode(src.node, l.node); }
    else node = { ...l.node, opacity: l.node.opacity * t }; // aparece
    if (l.id === to.id) { ax = rootAx; ay = rootAy; }
    const kids = l.children.map((c) => walk(c, ax, ay));
    const lines = l.lines;
    return { ...l, node, ax, ay, x: ax - parentAx, y: ay - parentAy, w, h, children: kids, lines };
  };
  const root = walk(to, rootAx, rootAy);
  // lo que solo existe en el origen se desvanece (cuelga de la raíz)
  const fade = (l: LNode): LNode => ({ ...l, node: { ...l.node, opacity: l.node.opacity * (1 - t) } });
  const gone: LNode[] = [];
  const collect = (l: LNode, parentGone: boolean) => {
    for (const c of l.children) {
      if (matchedFrom.has(c.id)) collect(c, false);
      else if (!parentGone) gone.push(c);
    }
  };
  collect(from, false);
  root.children = [...root.children, ...gone.map((g) => { const f = fade(g); return { ...f, ax: g.ax - from.ax + rootAx, ay: g.ay - from.ay + rootAy, x: g.ax - from.ax, y: g.ay - from.ay }; })];
  return root;
}

/** SVG de la animación inteligente entre dos pantallas en el instante `t`. */
export function renderSmartFrame(ui: UiData, fromId: string, toId: string, t: number, opts: UiSvgOptions = {}, m: Measurer = approxMeasurer): FrameSvg | null {
  const a = layoutRoot(ui, fromId, m), b = layoutRoot(ui, toId, m); if (!a || !b) return null;
  return renderFrameLayout(smartFrameAt(a, b, Math.max(0, Math.min(1, t))), opts);
}

/** Parejas que anima hoy alguna transición inteligente: ids del árbol ya resuelto y el nodo que les da nombre. */
function smartLinks(ui: UiData): { ids: string; a: string; b: string }[] {
  const screens = new Map(allScreens(ui).map((s) => [s.id, layoutRoot(ui, s.id)]));
  const out: { ids: string; a: string; b: string }[] = [];
  for (const from of screens.values()) {
    if (!from) continue;
    const targets = new Set(flattenLayout(from).flatMap((l) => l.node.interactions.filter((i) => i.transition.type === "smart" && i.target).map((i) => i.target!)));
    for (const target of targets) {
      const to = screens.get(target);
      if (!to) continue;
      const byId = new Map(flattenLayout(to).map((l) => [l.id, l]));
      for (const [id, a] of smartMatches(from, to)) out.push({ ids: `${a.id}>${id}`, a: a.rn.src, b: byId.get(id)!.rn.src });
    }
  }
  return out;
}

/**
 * Cambia el nombre de una capa sin desemparejar la animación inteligente: las capas que hoy casan con ella
 * (también en cadena, pantalla tras pantalla) toman el mismo nombre. `repaired` indica que alguna pareja
 * cambió de todos modos, porque el nombre nuevo ya lo usaba otra capa del mismo tipo.
 */
export function renameKeepingSmartPairs(ui: UiData, id: string, name: string): { ui: UiData; partners: number; repaired: boolean } {
  const links = smartLinks(ui);
  const same = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const { a, b } of links)
      if (same.has(a) !== same.has(b)) {
        same.add(a);
        same.add(b);
        grew = true;
      }
  }
  let next = ui;
  for (const nid of same) {
    const node = next.nodes[nid];
    if (!node) continue;
    next = { ...next, nodes: { ...next.nodes, [nid]: { ...node, name } } };
    // El nombre del componente principal viaja con su capa raíz, como se ve en Recursos.
    if (node.componentId) next = renameComponent(next, node.componentId, name);
  }
  const after = new Set(smartLinks(next).map((l) => l.ids));
  const repaired = links.length !== after.size || links.some((l) => !after.has(l.ids));
  return { ui: next, partners: same.size - 1, repaired };
}
