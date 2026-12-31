import { useEffect } from "react";
import { useApp } from "../store";
import { useTransform } from "../transformOps";
import { useUi } from "../uiStore";
import { useTouch } from "./touchStore";
import { modsFor, startTouchMods, useMods } from "./modifiers";

/**
 * Botones de «tecla pulsada» de la tablet. En Video y Motion van dentro de la barra de la línea de tiempo
 * (`inline`), para no tapar pistas; en el resto flotan sobre el área de trabajo.
 */
export function ModBar({ inline }: { inline?: boolean }) {
  const isTouch = useTouch((s) => s.isTouch);
  const workspace = useApp((s) => s.workspace);
  const appTool = useApp((s) => s.wsUi[s.workspace].tool);
  const uiTool = useUi((s) => s.tool);
  const tool = workspace === "ui" ? uiTool : appTool;
  const transforming = useTransform((s) => s.active);
  const active = useMods((s) => s.active);
  useEffect(() => (inline ? undefined : startTouchMods()), [inline]);
  useEffect(() => {
    if (!inline) useMods.getState().clear();
  }, [inline, workspace, tool, transforming, isTouch]);
  const timeline = workspace === "video" || workspace === "motion";
  // La pizarra no usa las herramientas de UI, así que sus teclas no pintan nada.
  const board = useUi((s) => s.mode === "board") && workspace === "ui";
  const mods = isTouch && !board && timeline === !!inline ? modsFor(workspace, tool, !!transforming) : [];
  if (!mods.length) return null;
  return (
    <div className={inline ? "mod-bar inline" : "mod-bar"} role="toolbar" aria-label="Teclas en pantalla" data-testid="mod-bar" onContextMenu={(e) => e.preventDefault()}>
      {mods.map((mod) => (
        <button key={mod.id} className="mod-btn" aria-pressed={active.some((x) => x.id === mod.id)} data-testid={`mod-${mod.id}`} onClick={() => useMods.getState().toggle(mod)}>
          {mod.label}
        </button>
      ))}
    </div>
  );
}
