import { sanitizeRuns } from "../textruns";
import { TYPOGRAPHY_KEYS, sanitizeTypography } from "../typography";
import { newUiNode } from "./model";
import { SHAPE_KINDS } from "./shape";
import { DEFAULT_MODE } from "./modes";
import type { UiData, UiMode } from "./types";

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
  const modes: UiMode[] = [];
  for (const m of Array.isArray(raw?.styles?.modes) ? raw.styles.modes : []) {
    if (m && typeof m.id === "string" && m.id && !modes.some((x) => x.id === m.id)) modes.push({ id: m.id.slice(0, 100), name: typeof m.name === "string" && m.name ? m.name.slice(0, 40) : "Modo" });
  }
  if (!modes.length) modes.push({ ...DEFAULT_MODE });
  const colors: UiData["styles"]["colors"] = {};
  for (const [cid, c] of Object.entries<any>(raw?.styles?.colors ?? {})) {
    if (!c || typeof c !== "object") continue;
    const per: Record<string, any> = {};
    for (const m of modes.slice(1)) if (c.modes && typeof c.modes === "object" && c.modes[m.id] !== undefined) per[m.id] = c.modes[m.id];
    const { modes: _m, ...rest } = c; void _m;
    colors[cid] = { ...rest, ...(Object.keys(per).length ? { modes: per } : {}) };
  }
  for (const n of Object.values(nodes)) {
    // Archivos editados a mano: unas esquinas o una forma sin sentido se ignoran.
    if (n.corners !== undefined && !(Array.isArray(n.corners) && n.corners.length === 4 && n.corners.every((r) => typeof r === "number" && r >= 0))) delete n.corners;
    if (n.shape !== undefined && !SHAPE_KINDS.includes(n.shape?.kind)) delete n.shape;
    cleanRuns(n);
    cleanTypographyIn(n as unknown as Record<string, unknown>);
    for (const o of Object.values(n.overrides ?? {})) cleanTypographyIn(o as Record<string, unknown>);
    for (const o of Object.values(n.overrides ?? {})) cleanRuns(o as { runs?: unknown }, true);
  }
  for (const n of Object.values(nodes)) if (n.mode !== undefined && !modes.some((m) => m.id === n.mode)) delete n.mode;
  return {
    version: 1,
    pages: pages.map((p: any) => ({ id: p.id, name: p.name ?? "Página", roots: (p.roots ?? []).filter((r: string) => nodes[r]) })),
    nodes, components: normalizeComponents(raw?.components, nodes), componentSets: raw?.componentSets ?? {},
    styles: { colors, modes, activeMode: modes.some((m) => m.id === raw?.styles?.activeMode) ? raw.styles.activeMode : modes[0].id, texts: raw?.styles?.texts ?? {}, effects: raw?.styles?.effects ?? {}, brand: raw?.styles?.brand ?? null },
  };
}

/** Quita los ajustes de tipografía con valores que no se entienden. */
function cleanTypographyIn(n: Record<string, unknown>) {
  if (!n) return;
  const clean = sanitizeTypography(n) as Record<string, unknown>;
  for (const k of TYPOGRAPHY_KEYS) if (k in n) { if (k in clean) n[k] = clean[k]; else delete n[k]; }
  if (n.underline !== undefined && typeof n.underline !== "boolean") delete n.underline;
}

/** `keepEmpty`: en una instancia, una lista vacía significa «sin los tramos del componente». */
function cleanRuns(n: { runs?: unknown }, keepEmpty = false) {
  if (!n || n.runs === undefined) return;
  const runs = sanitizeRuns(n.runs) ?? (keepEmpty && Array.isArray(n.runs) ? [] : undefined);
  if (runs) n.runs = runs; else delete n.runs;
}

function normalizeComponents(raw: any, nodes: UiData["nodes"]): UiData["components"] {
  const out: UiData["components"] = {};
  for (const [id, c] of Object.entries<any>(raw ?? {})) {
    if (!c || typeof c !== "object") continue;
    const props = Array.isArray(c.props)
      ? c.props.filter((p: any) => p && typeof p.id === "string" && typeof p.name === "string" && ["bool", "text", "swap"].includes(p.kind) && nodes[p.target] && (typeof p.def === "boolean" || typeof p.def === "string"))
      : undefined;
    out[id] = props?.length ? { ...c, props } : (({ props: _p, ...rest }) => rest)(c);
  }
  return out;
}
