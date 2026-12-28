import { useTouch } from "./touchStore";
import { useApp } from "../store";
import { useChrome } from "../chrome/chromeStore";
import type { WorkspaceId } from "../workspaces";

/** Lo que dice cada pestaña del borde. */
const RIGHT: Partial<Record<WorkspaceId, string>> = { foto: "Capas y ajustes", dibujo: "Capas", vector: "Capas y propiedades", revelado: "Ajustes", video: "Ajustes", motion: "Ajustes", ui: "Propiedades", contenido: "Ajustes", marca: "Proyecto" };
const LEFT: Partial<Record<WorkspaceId, string>> = { video: "Medios", ui: "Capas" };

/** Con los paneles ocultos queda una pestaña con nombre en cada borde para recuperarlos. */
export function PanelHandles() {
  const isTouch = useTouch((s) => s.isTouch);
  const workspace = useApp((s) => s.workspace);
  const collapsed = useChrome((s) => s.panelCollapsed);
  if (!collapsed) return null;
  // En escritorio y DeX los paneles izquierdos no se ocultan: solo falta la pestaña derecha.
  const sides = isTouch ? (["left", "right"] as const) : (["right"] as const);
  return (
    <>
      {sides.map((side) => {
        const name = (side === "left" ? LEFT : RIGHT)[workspace] ?? "Paneles";
        return (
          <button key={side} className={`panel-handle ${side}`} data-testid={side === "right" ? "panel-restore" : "panel-restore-left"} aria-label={`Mostrar ${name}`} onClick={() => useChrome.getState().togglePanel()}>
            <span>{name}</span>
          </button>
        );
      })}
    </>
  );
}
