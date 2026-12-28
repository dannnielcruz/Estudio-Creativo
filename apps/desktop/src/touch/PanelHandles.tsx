import { useEffect } from "react";
import { useTouch } from "./touchStore";
import { useApp } from "../store";
import { drawerDrag } from "./drawerDrag";
import { useChrome } from "../chrome/chromeStore";
import { isDocked } from "../chrome/panel";
import type { WorkspaceId } from "../workspaces";

/** Lo que dice cada pestaña del borde. */
const RIGHT: Partial<Record<WorkspaceId, string>> = { foto: "Capas y ajustes", vector: "Propiedades", revelado: "Ajustes", video: "Ajustes", motion: "Ajustes", ui: "Propiedades", contenido: "Ajustes", marca: "Proyecto" };
const LEFT_NAME: Partial<Record<WorkspaceId, string>> = { video: "Medios", ui: "Capas" };

/** Cajones laterales de la tablet: las pestañas del borde abren los paneles; un deslizamiento desde el borde también; tocar el lienzo los cierra. */
export function PanelHandles() {
  const isTouch = useTouch((s) => s.isTouch);
  const drawer = useTouch((s) => s.drawer);
  const workspace = useApp((s) => s.workspace);
  const collapsed = useChrome((s) => s.panelCollapsed);
  useEffect(() => { useTouch.getState().setDrawer(null); }, [workspace]);
  useEffect(() => {
    if (!isTouch) return;
    let start: { x: number; y: number; id: number; edge: "left" | "right" | null; inDrawer: "left" | "right" | null } | null = null;
    let drag: ReturnType<typeof drawerDrag> = null;
    const down = (e: PointerEvent) => {
      const t = useTouch.getState(); const w = window.innerWidth; const el = e.target as HTMLElement;
      const panel = el.closest?.(".sidepanel"); const inHandle = !!el.closest?.(".panel-handle");
      const inDrawer = panel ? (panel.classList.contains("narrow") || panel.classList.contains("vid-left") || panel.classList.contains("motion-left") || panel.classList.contains("ct-left") ? "left" : "right") : null;
      if (t.drawer && !panel && !inHandle && !el.closest?.(".menu-pop,[role=dialog],[data-drawer-toggle]")) { t.setDrawer(null); return; } // tocar fuera cierra
      start = { x: e.clientX, y: e.clientY, id: e.pointerId, edge: e.clientX > w - 24 ? "right" : e.clientX < 24 ? "left" : null, inDrawer };
    };
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      // Con el cajón en la mano, el lienzo de debajo ya no se desplaza.
      if (drag) { e.stopPropagation(); return drag.move(e.clientX, e.timeStamp); }
      if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      // El cajón sigue al dedo: se abre desde su borde y se cierra arrastrándolo de vuelta.
      const t = useTouch.getState(); const el = e.target as HTMLElement;
      const swipe = e.pointerType === "touch" && !el.closest?.("input,textarea,.scroll-x,[data-no-swipe]");
      let side: "left" | "right" | null = null, opening = false;
      if (!t.drawer && start.edge === "right" && dx < 0) { side = "right"; opening = true; }
      else if (!t.drawer && start.edge === "left" && dx > 0) { side = "left"; opening = true; }
      else if (swipe && t.drawer && start.inDrawer === t.drawer && (t.drawer === "right" ? dx > 0 : dx < 0)) side = t.drawer;
      if (!side) return;
      drag = drawerDrag(side, opening, start.x, e.timeStamp - 16);
      drag?.move(e.clientX, e.timeStamp); // 1:1: el recorrido de la holgura no se pierde
      if (!drag) start = null;
    };
    const end = (e: PointerEvent) => {
      if (start && e.pointerId !== start.id) return;
      if (drag) { const open = drag.release(e.type === "pointerup" ? e.timeStamp : null); useTouch.getState().setDrawer(open ? drag.side : null); }
      drag = null; start = null;
    };
    document.addEventListener("pointerdown", down, true); document.addEventListener("pointermove", move, true);
    document.addEventListener("pointerup", end, true); document.addEventListener("pointercancel", end, true);
    return () => { document.removeEventListener("pointerdown", down, true); document.removeEventListener("pointermove", move, true); document.removeEventListener("pointerup", end, true); document.removeEventListener("pointercancel", end, true); drag?.release(null); };
  }, [isTouch]);
  const docked = isDocked(isTouch, workspace);
  // Dibujo abre y cierra sus capas con su propio botón.
  if (workspace === "dibujo") return null;
  const restore = collapsed && (
    <button className="panel-handle restore" data-testid="panel-restore" aria-label={`Mostrar ${RIGHT[workspace] ?? "panel"}`} onClick={() => useChrome.getState().togglePanel()}><span>{RIGHT[workspace] ?? "Panel"}</span></button>
  );
  if (!isTouch) return restore || null;
  const set = useTouch.getState().setDrawer;
  return (
    <>
      <button className="panel-handle left" aria-label="Paneles de la izquierda" aria-expanded={drawer === "left"} data-testid="handle-left" onClick={() => set(drawer === "left" ? null : "left")}><span>{LEFT_NAME[workspace] ?? "Paneles"}</span></button>
      {docked ? restore : <button className="panel-handle right" aria-label="Paneles de la derecha" aria-expanded={drawer === "right"} data-testid="handle-right" onClick={() => set(drawer === "right" ? null : "right")}><span>{RIGHT[workspace] ?? "Paneles"}</span></button>}
    </>
  );
}
