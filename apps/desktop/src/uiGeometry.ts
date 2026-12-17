import { flattenLayout, type LNode, type UiData } from "@estudio/document";

/** Camino desde el frame de nivel superior hasta el nodo (incluye ambos). */
export function pathTo(layouts: LNode[], id: string): LNode[] {
  const walk = (l: LNode, acc: LNode[]): LNode[] | null => {
    const here = [...acc, l]; if (l.id === id) return here;
    for (const c of l.children) { const r = walk(c, here); if (r) return r; }
    return null;
  };
  for (const l of layouts) { const r = walk(l, []); if (r) return r; }
  return [];
}
export function findIn(layouts: LNode[], id: string): LNode | null {
  for (const l of layouts) for (const n of flattenLayout(l)) if (n.id === id) return n;
  return null;
}

/** Frame más profundo bajo un punto (sin contar `exclude` ni lo que contiene). */
export function frameAt(layouts: LNode[], x: number, y: number, exclude?: Set<string>): LNode | null {
  let best: LNode | null = null;
  const walk = (l: LNode) => {
    if (exclude?.has(l.id)) return;
    if (x < l.ax || x > l.ax + l.w || y < l.ay || y > l.ay + l.h) return;
    if (l.node.type === "frame" && !l.rn.inInstance) best = l;
    for (const c of l.children) walk(c);
  };
  layouts.forEach(walk); return best;
}

export const isInstanceChild = (ui: UiData, rid: string) => !ui.nodes[rid];

export interface Box { x: number; y: number; w: number; h: number }
export const boundsOfLayouts = (ls: LNode[]): Box | null => {
  if (!ls.length) return null;
  const x0 = Math.min(...ls.map((l) => l.ax)), y0 = Math.min(...ls.map((l) => l.ay));
  const x1 = Math.max(...ls.map((l) => l.ax + l.w)), y1 = Math.max(...ls.map((l) => l.ay + l.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};
