import { uid } from "../ids";
import { updateNode } from "./model";
import type { ColorStyle, Effect, EffectStyle, FontWeight, Harmony, TextStyle, UiData, UiNode } from "./types";

// ---------- Paleta de Marca (misma lógica que el espacio Marca y paletas) ----------

export function hsl2hex(h: number, s: number, l: number): string {
  h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12; const a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return "#" + [f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
export function hex2hsl(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16); const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; const d = mx - mn;
  let h = 0, s = 0;
  if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  return [(h + 360) % 360, s * 100, l * 100];
}
export const HARMONY_OFFSETS: Record<Harmony, number[]> = {
  analogous: [-30, -15, 0, 15, 30], complementary: [0, 30, 180, 210, 150], triad: [0, 120, 240, 60, 300], split: [0, 150, 210, 30, 330], mono: [0, 0, 0, 0, 0],
};
export const HARMONY_LABELS: Record<Harmony, string> = { analogous: "Análogos", complementary: "Complementarios", triad: "Tríada", split: "Complementario dividido", mono: "Monocromático" };

/** Cinco colores a partir de un color base. Idéntico al espacio Marca y paletas. */
export function brandPalette(base: string, harmony: Harmony): string[] {
  const [h, s, l] = hex2hsl(base);
  return HARMONY_OFFSETS[harmony].map((off, i) => harmony === "mono" ? hsl2hex(h, s, 18 + i * 17) : hsl2hex(h + off, s, i === 2 || i === 0 ? l : Math.min(85, Math.max(25, l + (i - 2) * 6))));
}
const BRAND_NAMES = ["Marca / Primario", "Marca / Secundario", "Marca / Base", "Marca / Acento", "Marca / Apoyo"];

/** Crea o actualiza los estilos de color vinculados a la paleta de Marca. Los nodos que los usan se actualizan solos. */
export function syncBrandStyles(ui: UiData, base: string, harmony: Harmony): UiData {
  const colors = { ...ui.styles.colors };
  const pal = brandPalette(base, harmony);
  pal.forEach((value, index) => {
    const existing = Object.values(colors).find((c) => c.source?.kind === "marca" && c.source.index === index);
    if (existing) colors[existing.id] = { ...existing, value };
    else { const id = uid("cs"); colors[id] = { id, name: BRAND_NAMES[index], value, source: { kind: "marca", index } }; }
  });
  return { ...ui, styles: { ...ui.styles, colors, brand: { base, harmony } } };
}

// ---------- Estilos ----------

export function addColorStyle(ui: UiData, name: string, value: ColorStyle["value"]): { ui: UiData; id: string } {
  const id = uid("cs");
  return { ui: { ...ui, styles: { ...ui.styles, colors: { ...ui.styles.colors, [id]: { id, name, value } } } }, id };
}
export function addTextStyle(ui: UiData, name: string, t: Omit<TextStyle, "id" | "name">): { ui: UiData; id: string } {
  const id = uid("ts");
  return { ui: { ...ui, styles: { ...ui.styles, texts: { ...ui.styles.texts, [id]: { id, name, ...t } } } }, id };
}
export function addEffectStyle(ui: UiData, name: string, effects: Effect[]): { ui: UiData; id: string } {
  const id = uid("es");
  return { ui: { ...ui, styles: { ...ui.styles, effects: { ...ui.styles.effects, [id]: { id, name, effects } } } }, id };
}
export function updateColorStyle(ui: UiData, id: string, patch: Partial<Omit<ColorStyle, "id">>): UiData {
  const s = ui.styles.colors[id]; if (!s) return ui;
  return { ...ui, styles: { ...ui.styles, colors: { ...ui.styles.colors, [id]: { ...s, ...patch } } } };
}
export function updateTextStyle(ui: UiData, id: string, patch: Partial<Omit<TextStyle, "id">>): UiData {
  const s = ui.styles.texts[id]; if (!s) return ui;
  return { ...ui, styles: { ...ui.styles, texts: { ...ui.styles.texts, [id]: { ...s, ...patch } } } };
}
export function updateEffectStyle(ui: UiData, id: string, patch: Partial<Omit<EffectStyle, "id">>): UiData {
  const s = ui.styles.effects[id]; if (!s) return ui;
  return { ...ui, styles: { ...ui.styles, effects: { ...ui.styles.effects, [id]: { ...s, ...patch } } } };
}

export type StyleKind = "fill" | "stroke" | "text" | "effect";

/** Vincula un nodo a un estilo (o lo desvincula con null). */
export function applyStyle(ui: UiData, nodeId: string, kind: StyleKind, styleId: string | null): UiData {
  const n = ui.nodes[nodeId]; if (!n) return ui;
  const styles = { ...n.styles };
  if (styleId) styles[kind] = styleId; else delete styles[kind];
  return updateNode(ui, nodeId, { styles });
}

/** Valores efectivos de un estilo, para "desvincular" conservando el aspecto. */
export function detachStyle(ui: UiData, nodeId: string, kind: StyleKind): UiData {
  const n = ui.nodes[nodeId]; const id = n?.styles[kind]; if (!n || !id) return ui;
  const patch: Partial<UiNode> = {};
  if (kind === "fill" || kind === "stroke") { const s = ui.styles.colors[id]; if (s) patch[kind] = s.value; }
  if (kind === "text") { const s = ui.styles.texts[id]; if (s) Object.assign(patch, { fontFamily: s.fontFamily, fontSize: s.fontSize, fontWeight: s.fontWeight as FontWeight, lineHeight: s.lineHeight, letterSpacing: s.letterSpacing }); }
  if (kind === "effect") { const s = ui.styles.effects[id]; if (s) patch.effects = s.effects; }
  const styles = { ...n.styles }; delete styles[kind];
  return updateNode(ui, nodeId, { ...patch, styles });
}

/** Borra un estilo; los nodos que lo usaban conservan su aspecto. */
export function removeStyle(ui: UiData, kind: "colors" | "texts" | "effects", id: string): UiData {
  const slot: StyleKind[] = kind === "colors" ? ["fill", "stroke"] : kind === "texts" ? ["text"] : ["effect"];
  let out = ui;
  for (const n of Object.values(ui.nodes)) for (const k of slot) if (n.styles[k] === id) out = detachStyle(out, n.id, k);
  const group = { ...out.styles[kind] } as Record<string, unknown>; delete group[id];
  return { ...out, styles: { ...out.styles, [kind]: group } };
}
export const nodesUsingStyle = (ui: UiData, kind: StyleKind, id: string): UiNode[] => Object.values(ui.nodes).filter((n) => n.styles[kind] === id);
