import { useApp } from "../store";
import { useTouch } from "./touchStore";

/** Barra flotante de tablet: deshacer/rehacer sin teclado, qué hace un dedo y sombreado por inclinación. Solo con pantalla táctil. */
export function TouchDock() {
  const isTouch = useTouch((s) => s.isTouch);
  const mode = useTouch((s) => s.fingerMode);
  const tilt = useTouch((s) => s.tiltShading);
  const { undo, redo } = useApp();
  if (!isTouch) return null;
  return (
    <div className="touch-dock" role="toolbar" aria-label="Herramientas táctiles" data-testid="touch-dock" onContextMenu={(e) => e.preventDefault()}>
      <button className="td-btn" onClick={() => undo()} aria-label="Deshacer" title="Deshacer (toque con dos dedos)">↶</button>
      <button className="td-btn" onClick={() => redo()} aria-label="Rehacer" title="Rehacer (toque con tres dedos)">↷</button>
      <span className="td-sep" />
      <button className="td-btn wide" aria-pressed={mode === "tool"} data-testid="finger-mode"
        onClick={() => useTouch.getState().setFingerMode(mode === "pan" ? "tool" : "pan")}
        title="Con un dedo: mover la vista o usar la herramienta. Con dos dedos siempre se mueve y se hace zoom.">
        {mode === "pan" ? "☝ Dedo: mover" : "☝ Dedo: herramienta"}
      </button>
      <button className="td-btn" aria-pressed={tilt} data-testid="tilt-shading"
        onClick={() => useTouch.getState().setTiltShading(!tilt)} title="Inclinación del lápiz: con el lápiz tumbado el trazo se ensancha">✎∠</button>
    </div>
  );
}
