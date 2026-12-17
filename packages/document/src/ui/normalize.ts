import { newUiNode } from "./model";
import type { UiData } from "./types";

/** Completa campos ausentes (archivos viejos o de otra versión) y descarta referencias rotas. */
export function normalizeUi(raw: any): UiData {
  const pages = Array.isArray(raw?.pages) && raw.pages.length ? raw.pages : [{ id: "page_1", name: "Página 1", roots: [] }];
  const nodes: UiData["nodes"] = {};
  for (const [id, n] of Object.entries<any>(raw?.nodes ?? {})) {
    if (!n || typeof n !== "object") continue;
    const base = newUiNode(n.type ?? "rect");
    nodes[id] = { ...base, ...n, id, children: Array.isArray(n.children) ? n.children : [], overrides: n.overrides ?? {}, interactions: Array.isArray(n.interactions) ? n.interactions : [], effects: Array.isArray(n.effects) ? n.effects : [], grids: Array.isArray(n.grids) ? n.grids : [], styles: n.styles ?? {}, constraints: n.constraints ?? base.constraints };
  }
  for (const n of Object.values(nodes)) n.children = n.children.filter((c) => nodes[c]);
  return {
    version: 1,
    pages: pages.map((p: any) => ({ id: p.id, name: p.name ?? "Página", roots: (p.roots ?? []).filter((r: string) => nodes[r]) })),
    nodes, components: raw?.components ?? {}, componentSets: raw?.componentSets ?? {},
    styles: { colors: raw?.styles?.colors ?? {}, texts: raw?.styles?.texts ?? {}, effects: raw?.styles?.effects ?? {}, brand: raw?.styles?.brand ?? null },
  };
}
