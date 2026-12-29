import { useEffect } from "react";
import { useTouch } from "./touchStore";
import { useApp } from "../store";
import { useChrome, type Side } from "../chrome/chromeStore";
import { drawerDrag } from "./drawerDrag";
import { canPinPanels } from "./PanelPin";
import type { WorkspaceId } from "../workspaces";

/** Lo que dice cada pestaña del borde. */
const RIGHT: Partial<Record<WorkspaceId, string>> = { foto: "Capas y ajustes", dibujo: "Capas", vector: "Capas y propiedades", revelado: "Ajustes", video: "Ajustes", motion: "Ajustes", ui: "Propiedades", contenido: "Ajustes", marca: "Proyecto" };
const LEFT: Partial<Record<WorkspaceId, string>> = { video: "Medios", ui: "Capas" };

/** Cajones de los paneles desanclados: un deslizamiento desde el borde los abre, y tocar fuera los cierra. */
function useDrawers(active: boolean) {
  const workspace = useApp((s) => s.workspace);
  useEffect(() => { useChrome.getState().setPeek(null); }, [workspace, active]);
  useEffect(() => {
    if (!active) return;
    let start: { x: number; y: number; id: number; edge: Side | null; inDrawer: boolean } | null = null;
    let drag: ReturnType<typeof drawerDrag> = null;
    const down = (e: PointerEvent) => {
      const { peek, unpinned, setPeek } = useChrome.getState(); const w = window.innerWidth; const el = e.target as HTMLElement;
      const inDrawer = !!el.closest?.(".sidepanel, .ui-right");
      // Tocar fuera cierra; los menús, diálogos y el selector de color son parte del panel.
      if (peek && !inDrawer && !el.closest?.(".panel-handle,.menu-pop,.color-window,.color-dropper,[role=dialog]")) { setPeek(null); return; }
      const edge = e.clientX > w - 24 && unpinned.right ? "right" : e.clientX < 24 && unpinned.left ? "left" : null;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId, edge, inDrawer };
    };
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      // Con el cajón en la mano, el lienzo de debajo ya no se desplaza.
      if (drag) { e.stopPropagation(); return drag.move(e.clientX, e.timeStamp); }
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const { peek } = useChrome.getState(); const el = e.target as HTMLElement;
      const swipe = e.pointerType === "touch" && !el.closest?.("input,textarea,.scroll-x,[data-no-swipe]");
      let side: Side | null = null, opening = false;
      if (!peek && start.edge === "right" && dx < 0) { side = "right"; opening = true; }
      else if (!peek && start.edge === "left" && dx > 0) { side = "left"; opening = true; }
      else if (swipe && peek && start.inDrawer && (peek === "right" ? dx > 0 : dx < 0)) side = peek;
      if (!side) return;
      drag = drawerDrag(side, opening, start.x, e.timeStamp - 16);
      drag?.move(e.clientX, e.timeStamp);
      if (!drag) start = null;
    };
    const end = (e: PointerEvent) => {
      if (start && e.pointerId !== start.id) return;
      if (drag) { const open = drag.release(e.type === "pointerup" ? e.timeStamp : null); useChrome.getState().setPeek(open ? drag.side : null); }
      drag = null; start = null;
    };
    document.addEventListener("pointerdown", down, true); document.addEventListener("pointermove", move, true);
    document.addEventListener("pointerup", end, true); document.addEventListener("pointercancel", end, true);
    return () => { document.removeEventListener("pointerdown", down, true); document.removeEventListener("pointermove", move, true); document.removeEventListener("pointerup", end, true); document.removeEventListener("pointercancel", end, true); drag?.release(null); };
  }, [active]);
}

/** Pestañas con nombre en los bordes: recuperan los paneles ocultos o abren los desanclados. */
export function PanelHandles() {
  const isTouch = useTouch((s) => s.isTouch);
  const workspace = useApp((s) => s.workspace);
  const collapsed = useChrome((s) => s.panelCollapsed);
  const unpinned = useChrome((s) => s.unpinned);
  const peek = useChrome((s) => s.peek);
  const pinnable = canPinPanels(isTouch);
  useDrawers(pinnable && !collapsed && (unpinned.left || unpinned.right));
  // En escritorio y DeX el botón de ocultar no toca los paneles izquierdos: solo falta la pestaña derecha.
  const sides = (["left", "right"] as const).filter((side) => (collapsed ? isTouch || side === "right" : pinnable && unpinned[side]));
  return (
    <>
      {sides.map((side) => {
        const name = (side === "left" ? LEFT : RIGHT)[workspace] ?? "Paneles";
        return (
          <button key={side} className={`panel-handle ${side}`} data-testid={side === "right" ? "panel-restore" : "panel-restore-left"} aria-label={`Mostrar ${name}`} aria-expanded={!collapsed && peek === side}
            onClick={() => (collapsed ? useChrome.getState().togglePanel() : useChrome.getState().setPeek(side))}>
            <span>{name}</span>
          </button>
        );
      })}
    </>
  );
}
