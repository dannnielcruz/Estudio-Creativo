import type { WorkspaceId } from "../workspaces";
import { useApp } from "../store";
import { useTouch } from "../touch/touchStore";
import { useChrome } from "./chromeStore";
import { useDraw } from "../draw/drawStore";

/** En la tablet, Revelado deja sus ajustes fijos junto a la foto (abajo en vertical): son la herramienta del modo. */
export const isDocked = (isTouch: boolean, ws: WorkspaceId) => isTouch && (ws === "revelado" || ws === "dibujo");

/** El panel derecho es un cajón (tablet) o un panel fijo que se puede ocultar (escritorio, DeX y Revelado en tablet). */
const isDrawer = () => useTouch.getState().isTouch && !isDocked(true, useApp.getState().workspace);

const isDraw = () => useApp.getState().workspace === "dibujo";

export const isRightPanelOpen = () => (isDraw() ? useDraw.getState().layers : isDrawer() ? useTouch.getState().drawer === "right" : !useChrome.getState().panelCollapsed);

/** Botón, menú, buscador y Ctrl/⌘+. : en la tablet abre el cajón; nunca deja el panel oculto sin forma de verlo. */
export function toggleRightPanel() {
  if (isDraw()) return useDraw.getState().toggleLayers(); // Dibujo recuerda su panel de capas aparte
  if (!isDrawer()) return useChrome.getState().togglePanel();
  const t = useTouch.getState();
  t.setDrawer(t.drawer === "right" ? null : "right");
}
