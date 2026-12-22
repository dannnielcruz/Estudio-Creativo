import { useEffect } from "react";
import { useTouch } from "./touchStore";
import { useApp } from "../store";

/** Cajones laterales de la tablet: las pestañas del borde abren los paneles; un deslizamiento desde el borde también; tocar el lienzo los cierra. */
export function PanelHandles() {
  const isTouch = useTouch((s) => s.isTouch);
  const drawer = useTouch((s) => s.drawer);
  const workspace = useApp((s) => s.workspace);
  useEffect(() => { useTouch.getState().setDrawer(null); }, [workspace]);
  useEffect(() => {
    if (!isTouch) return;
    let start: { x: number; y: number; id: number; edge: "left" | "right" | null; inDrawer: "left" | "right" | null } | null = null;
    const down = (e: PointerEvent) => {
      const t = useTouch.getState(); const w = window.innerWidth; const el = e.target as HTMLElement;
      const panel = el.closest?.(".sidepanel"); const inHandle = !!el.closest?.(".panel-handle");
      const inDrawer = panel ? (panel.classList.contains("narrow") || panel.classList.contains("vid-left") || panel.classList.contains("motion-left") || panel.classList.contains("ct-left") ? "left" : "right") : null;
      if (t.drawer && !panel && !inHandle && !el.closest?.(".menu-pop,[role=dialog]")) { t.setDrawer(null); return; } // tocar fuera cierra
      start = { x: e.clientX, y: e.clientY, id: e.pointerId, edge: e.clientX > w - 24 ? "right" : e.clientX < 24 ? "left" : null, inDrawer };
    };
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const t = useTouch.getState();
      if (start.edge === "right" && dx < 0 && !t.drawer) t.setDrawer("right");
      else if (start.edge === "left" && dx > 0 && !t.drawer) t.setDrawer("left");
      else if (start.inDrawer === "right" && dx > 0 && t.drawer === "right" && e.pointerType === "touch" && !(e.target as HTMLElement).closest?.("input,textarea,.scroll-x,[data-no-swipe]")) t.setDrawer(null);
      else if (start.inDrawer === "left" && dx < 0 && t.drawer === "left" && e.pointerType === "touch" && !(e.target as HTMLElement).closest?.("input,textarea,.scroll-x,[data-no-swipe]")) t.setDrawer(null);
      else return;
      start = null;
    };
    const end = () => { start = null; };
    document.addEventListener("pointerdown", down, true); document.addEventListener("pointermove", move, true);
    document.addEventListener("pointerup", end, true); document.addEventListener("pointercancel", end, true);
    return () => { document.removeEventListener("pointerdown", down, true); document.removeEventListener("pointermove", move, true); document.removeEventListener("pointerup", end, true); document.removeEventListener("pointercancel", end, true); };
  }, [isTouch]);
  if (!isTouch) return null;
  const set = useTouch.getState().setDrawer;
  return (
    <>
      <button className="panel-handle left" aria-label="Paneles de la izquierda" aria-expanded={drawer === "left"} data-testid="handle-left" onClick={() => set(drawer === "left" ? null : "left")}><span aria-hidden>›</span></button>
      <button className="panel-handle right" aria-label="Paneles de la derecha" aria-expanded={drawer === "right"} data-testid="handle-right" onClick={() => set(drawer === "right" ? null : "right")}><span aria-hidden>‹</span></button>
    </>
  );
}
