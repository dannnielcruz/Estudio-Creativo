import { uid } from "../ids";
import { allScreens, descendantsOf, framesOf, rootOf, updateNode, defaultTransition } from "./model";
import type { Interaction, UiData, UiNode } from "./types";
import type { LNode } from "./layout";
import { flattenLayout } from "./layout";

export function newInteraction(p: Partial<Interaction> = {}): Interaction {
  return { id: uid("ix"), trigger: "click", delay: 800, action: "navigate", target: null, transition: defaultTransition(), ...p };
}

export function addInteraction(ui: UiData, nodeId: string, i: Partial<Interaction> = {}): { ui: UiData; id: string } {
  const n = ui.nodes[nodeId]; if (!n) return { ui, id: "" };
  const it = newInteraction(i);
  return { ui: updateNode(ui, nodeId, { interactions: [...n.interactions, it] }), id: it.id };
}
export function updateInteraction(ui: UiData, nodeId: string, id: string, patch: Partial<Interaction>): UiData {
  const n = ui.nodes[nodeId]; if (!n) return ui;
  return updateNode(ui, nodeId, { interactions: n.interactions.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
}
export function removeInteraction(ui: UiData, nodeId: string, id: string): UiData {
  const n = ui.nodes[nodeId]; if (!n) return ui;
  return updateNode(ui, nodeId, { interactions: n.interactions.filter((i) => i.id !== id) });
}

/** Marca un frame como inicio del prototipo (solo uno). */
export function setFlowStart(ui: UiData, frameId: string): UiData {
  const nodes = { ...ui.nodes };
  for (const s of allScreens(ui)) if (nodes[s.id].flowStart && s.id !== frameId) nodes[s.id] = { ...nodes[s.id], flowStart: false };
  if (nodes[frameId]) nodes[frameId] = { ...nodes[frameId], flowStart: true };
  return { ...ui, nodes };
}
export const startFrame = (ui: UiData): UiNode | undefined => { const s = allScreens(ui); return s.find((f) => f.flowStart) ?? s[0]; };

/** Todas las interacciones que nacen dentro de un frame de nivel superior (incluye el propio frame). */
export function interactionsInFrame(ui: UiData, frameId: string): { nodeId: string; interaction: Interaction }[] {
  const out: { nodeId: string; interaction: Interaction }[] = [];
  for (const n of [ui.nodes[frameId], ...descendantsOf(ui, frameId)]) if (n) for (const i of n.interactions) out.push({ nodeId: n.id, interaction: i });
  return out;
}

export interface FlowEdge { from: string; to: string; nodeId: string; interactionId: string; trigger: Interaction["trigger"] }
/** Conexiones entre pantallas (para dibujar flechas). */
export function flowEdges(ui: UiData): FlowEdge[] {
  const edges: FlowEdge[] = [];
  for (const s of allScreens(ui)) for (const { nodeId, interaction } of interactionsInFrame(ui, s.id)) {
    if (interaction.action === "navigate" && interaction.target && ui.nodes[interaction.target]) edges.push({ from: s.id, to: interaction.target, nodeId, interactionId: interaction.id, trigger: interaction.trigger });
  }
  return edges;
}

/** Pantallas alcanzables desde el inicio. */
export function reachableScreens(ui: UiData): Set<string> {
  const start = startFrame(ui); const seen = new Set<string>(); if (!start) return seen;
  const edges = flowEdges(ui); const q = [start.id];
  while (q.length) { const id = q.pop()!; if (seen.has(id)) continue; seen.add(id); for (const e of edges) if (e.from === id) q.push(e.to); }
  return seen;
}

/** Problemas del prototipo: destinos rotos, pantallas sin salida o inalcanzables. */
export function validatePrototype(ui: UiData): { kind: "broken" | "unreachable" | "no-target"; nodeId: string; message: string }[] {
  const out: { kind: "broken" | "unreachable" | "no-target"; nodeId: string; message: string }[] = [];
  for (const n of Object.values(ui.nodes)) for (const i of n.interactions) {
    if (i.action === "navigate" && !i.target) out.push({ kind: "no-target", nodeId: n.id, message: `“${n.name}” navega a ninguna pantalla.` });
    else if (i.action === "navigate" && i.target && !ui.nodes[i.target]) out.push({ kind: "broken", nodeId: n.id, message: `“${n.name}” apunta a una pantalla que ya no existe.` });
  }
  const reach = reachableScreens(ui); const start = startFrame(ui);
  // solo se revisa la página del frame de inicio (otras páginas pueden ser flujos independientes)
  const samePage = start ? framesOf(ui, ui.pages.find((p) => p.roots.includes(start.id))!.id) : [];
  if (samePage.length > 1) for (const s of samePage) if (!reach.has(s.id)) out.push({ kind: "unreachable", nodeId: s.id, message: `“${s.name}” no se puede alcanzar desde el inicio.` });
  return out;
}

// ---------- Reproductor ----------

export interface PlayState { current: string; stack: string[] }
export const startPlay = (ui: UiData): PlayState | null => { const s = startFrame(ui); return s ? { current: s.id, stack: [] } : null; };

export interface PlayStep { state: PlayState; transition: Interaction["transition"] | null; direction: "forward" | "back" }
/** Aplica una interacción al estado del reproductor. */
export function stepPlay(ui: UiData, st: PlayState, i: Interaction): PlayStep | null {
  if (i.action === "back") {
    const prev = st.stack.at(-1); if (!prev || !ui.nodes[prev]) return null;
    return { state: { current: prev, stack: st.stack.slice(0, -1) }, transition: reverseTransition(i.transition), direction: "back" };
  }
  if (!i.target || !ui.nodes[i.target] || i.target === st.current) return null;
  return { state: { current: i.target, stack: [...st.stack, st.current] }, transition: i.transition, direction: "forward" };
}
export function reverseTransition(t: Interaction["transition"]): Interaction["transition"] {
  const map: Partial<Record<Interaction["transition"]["type"], Interaction["transition"]["type"]>> = { "slide-left": "slide-right", "slide-right": "slide-left", "slide-up": "slide-down", "slide-down": "slide-up" };
  return { ...t, type: map[t.type] ?? t.type };
}

export interface Hotspot { nodeId: string; interaction: Interaction; x: number; y: number; w: number; h: number }
/** Zonas interactivas de una pantalla, relativas al frame (para el reproductor). */
export function hotspots(frame: LNode, _ui?: UiData): Hotspot[] {
  const out: Hotspot[] = [];
  for (const l of flattenLayout(frame)) {
    if (l.id === frame.id) continue;
    // los hijos internos de una instancia no tienen interacciones propias
    if (l.rn.inInstance && l.rn.inInstance !== l.id) continue;
    for (const interaction of l.node.interactions) out.push({ nodeId: l.id, interaction, x: l.ax - frame.ax, y: l.ay - frame.ay, w: l.w, h: l.h });
  }
  // las interacciones del propio frame cubren toda la pantalla (van al fondo)
  for (const interaction of [...frame.node.interactions].reverse()) out.unshift({ nodeId: frame.id, interaction, x: 0, y: 0, w: frame.w, h: frame.h });
  return out;
}
