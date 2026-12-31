// Estados interactivos: una instancia cambia de variante al hacer clic, al pasar el cursor, al presionarla o pasado un tiempo.
import { resolveNode, setInstanceVariant } from "./components";
import type { Interaction, UiData } from "./types";

/** Variante elegida de cada instancia mientras se reproduce. */
export type UiStates = Record<string, Record<string, string>>;

/** El documento tal como se ve con esos estados. */
export function statefulUi(ui: UiData, states: UiStates): UiData {
  return Object.entries(states).reduce((acc, [id, props]) => setInstanceVariant(acc, id, props), ui);
}

/**
 * Interacciones que valen para un nodo. Las propias mandan; si no tiene de cambio de estado, hereda las del componente
 * (de la variante que muestra), así que se definen una vez y sirven en todas las instancias.
 */
export function nodeInteractions(ui: UiData, nodeId: string): Interaction[] {
  const n = ui.nodes[nodeId]; if (!n) return [];
  const comp = n.instanceOf ? ui.components[n.instanceOf] : undefined;
  const root = comp && ui.nodes[comp.rootId];
  if (!root || n.interactions.some((i) => i.action === "variant")) return n.interactions;
  return [...n.interactions, ...root.interactions.filter((i) => i.action === "variant" && !n.interactions.some((x) => x.trigger === i.trigger))];
}

/** Instancias (con variantes) dentro de una pantalla: las que pueden reaccionar aunque no tengan interacciones propias. */
export function statefulInstances(ui: UiData, frameId: string): string[] {
  const out: string[] = [];
  const walk = (r: ReturnType<typeof resolveNode>) => {
    if (!r) return;
    const n = ui.nodes[r.id];
    if (n?.type !== "instance") return r.children.forEach(walk);
    if (nodeInteractions(ui, n.id).some((i) => i.action === "variant")) out.push(n.id);
  };
  walk(resolveNode(ui, frameId));
  return out;
}
