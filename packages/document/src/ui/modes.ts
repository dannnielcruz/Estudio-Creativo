import { uid } from "../ids";
import { updateNode } from "./model";
import type { ColorStyle, UiData, UiMode } from "./types";
import type { Paint } from "../types";

export const DEFAULT_MODE: UiMode = { id: "mode_base", name: "Claro" };

/** Valor de un estilo de color en un modo (si el modo no lo redefine, el predeterminado). */
export function colorIn(ui: Pick<UiData, "styles">, s: ColorStyle, mode: string): Paint {
  const first = ui.styles.modes[0]?.id;
  if (mode === first) return s.value;
  return s.modes?.[mode] ?? s.value;
}

/** Modo efectivo: el del nodo si lo fija, si no el heredado, si no el activo del diseño. */
export const effectiveMode = (ui: Pick<UiData, "styles">, inherited: string | undefined, own: string | undefined): string => {
  const ok = (m: string | undefined) => (m && ui.styles.modes.some((x) => x.id === m) ? m : undefined);
  return ok(own) ?? ok(inherited) ?? ui.styles.activeMode;
};

export function addMode(ui: UiData, name: string): { ui: UiData; id: string } {
  const id = uid("mode");
  return { ui: { ...ui, styles: { ...ui.styles, modes: [...ui.styles.modes, { id, name: name.slice(0, 40) || "Modo" }] } }, id };
}

export function renameMode(ui: UiData, id: string, name: string): UiData {
  return { ...ui, styles: { ...ui.styles, modes: ui.styles.modes.map((m) => (m.id === id ? { ...m, name: name.slice(0, 40) || m.name } : m)) } };
}

export function setActiveMode(ui: UiData, id: string): UiData {
  return ui.styles.modes.some((m) => m.id === id) && ui.styles.activeMode !== id ? { ...ui, styles: { ...ui.styles, activeMode: id } } : ui;
}

/** Quita un modo (nunca el primero): borra sus valores y los nodos que lo fijaban vuelven al activo. */
export function removeMode(ui: UiData, id: string): UiData {
  if (ui.styles.modes[0]?.id === id || !ui.styles.modes.some((m) => m.id === id)) return ui;
  const colors: UiData["styles"]["colors"] = {};
  for (const [cid, c] of Object.entries(ui.styles.colors)) {
    if (!c.modes?.[id]) { colors[cid] = c; continue; }
    const { [id]: _g, ...rest } = c.modes; void _g;
    const { modes: _m, ...base } = c; void _m;
    colors[cid] = Object.keys(rest).length ? { ...base, modes: rest } : base;
  }
  const nodes = Object.fromEntries(Object.entries(ui.nodes).map(([k, n]) => {
    if (n.mode !== id) return [k, n];
    const { mode: _n, ...rest } = n; void _n;
    return [k, rest];
  }));
  const modes = ui.styles.modes.filter((m) => m.id !== id);
  return { ...ui, nodes, styles: { ...ui.styles, colors, modes, activeMode: ui.styles.activeMode === id ? modes[0].id : ui.styles.activeMode } };
}

/** Fija el valor de un estilo de color en un modo (en el primero es el valor base). */
export function setColorInMode(ui: UiData, styleId: string, mode: string, value: Paint): UiData {
  const s = ui.styles.colors[styleId]; if (!s || !ui.styles.modes.some((m) => m.id === mode)) return ui;
  const next: ColorStyle = mode === ui.styles.modes[0].id ? { ...s, value } : { ...s, modes: { ...s.modes, [mode]: value } };
  return { ...ui, styles: { ...ui.styles, colors: { ...ui.styles.colors, [styleId]: next } } };
}

/** Fija (o quita con null) el modo de un nodo y de todo lo que contiene. */
export function setNodeMode(ui: UiData, nodeId: string, mode: string | null): UiData {
  const n = ui.nodes[nodeId]; if (!n) return ui;
  if (mode && !ui.styles.modes.some((m) => m.id === mode)) return ui;
  if (!mode) { if (n.mode === undefined) return ui; const { mode: _m, ...rest } = n; void _m; return { ...ui, nodes: { ...ui.nodes, [nodeId]: rest } }; }
  return updateNode(ui, nodeId, { mode });
}

/** Variables como CSS: `:root` con el primer modo y un bloque `[data-modo="…"]` por cada otro modo. */
export function tokensCss(ui: UiData): string {
  const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "color";
  const colors = Object.values(ui.styles.colors).filter((c) => typeof c.value === "string");
  const used = new Set<string>();
  const names = new Map<string, string>();
  for (const c of colors) { let n = slug(c.name), i = 2; while (used.has(n)) n = `${slug(c.name)}-${i++}`; used.add(n); names.set(c.id, n); }
  const block = (sel: string, mode: string, onlyChanged: boolean) => {
    const rows = colors.filter((c) => !onlyChanged || c.modes?.[mode] !== undefined).map((c) => `  --${names.get(c.id)}: ${colorIn(ui, c, mode)};`);
    return rows.length ? `${sel} {\n${rows.join("\n")}\n}` : "";
  };
  const [first, ...rest] = ui.styles.modes;
  return [block(":root", first.id, false), ...rest.map((m) => block(`[data-modo="${slug(m.name)}"]`, m.id, true))].filter(Boolean).join("\n\n") + "\n";
}
