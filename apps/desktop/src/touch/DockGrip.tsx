import { useRef } from "react";
import { useChrome } from "../chrome/chromeStore";
import { clampDock, DOCK_MIN } from "./dock";

/** Asa de los paneles de abajo (solo se ve en vertical): arrastrar cambia su alto, tocar los pliega o los recupera. */
export function DockGrip() {
  const folded = useChrome((s) => s.dockH === DOCK_MIN);
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null);
  const toggle = () => useChrome.getState().setDockH(useChrome.getState().dockH === DOCK_MIN ? null : DOCK_MIN);
  return (
    <button type="button" className="dock-grip" data-testid="dock-grip" aria-expanded={!folded} title="Arrastra para cambiar el alto de los paneles; toca para plegarlos"
      aria-label={folded ? "Mostrar los paneles" : "Plegar los paneles"}
      onPointerDown={(e) => {
        const panel = e.currentTarget.closest(".sidepanel, .ui-right");
        if (!panel) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, h: panel.getBoundingClientRect().height, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || (!d.moved && Math.abs(e.clientY - d.y) < 8)) return;
        d.moved = true;
        useChrome.getState().setDockH(clampDock(d.h + d.y - e.clientY, window.innerHeight));
      }}
      onPointerUp={() => { if (drag.current && !drag.current.moved) toggle(); drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      onClick={(e) => { if (e.detail === 0) toggle(); }}
    >
      <span aria-hidden />
    </button>
  );
}
