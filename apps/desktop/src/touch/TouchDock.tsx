import { useTouch } from "./touchStore";
import { Icon } from "../components/Icon";

/** Controles de entrada de la tablet, dentro de la barra superior: qué hace un dedo y sombreado por inclinación. Con interfaz de tablet o con pantalla táctil (también en el escritorio de DeX). */
export function TouchDock() {
  const show = useTouch((s) => s.isTouch || s.touchCapable);
  const mode = useTouch((s) => s.fingerMode);
  const tilt = useTouch((s) => s.tiltShading);
  if (!show) return null;
  return (
    <div className="touch-dock" role="group" aria-label="Entrada táctil" data-testid="touch-dock" onContextMenu={(e) => e.preventDefault()}>
      <button className="icon-btn td-btn" aria-pressed={mode === "tool"} data-testid="finger-mode" aria-label={mode === "pan" ? "Un dedo mueve la vista" : "Un dedo usa la herramienta"}
        onClick={() => useTouch.getState().setFingerMode(mode === "pan" ? "tool" : "pan")}
        title={(mode === "pan" ? "Dedo: mover la vista" : "Dedo: usar la herramienta") + ". Con dos dedos siempre se mueve y se hace zoom; toca con dos dedos para deshacer y con tres para rehacer."}>
        <Icon name={mode === "pan" ? "hand" : "brush"} size={18} /> {mode === "pan" ? "Mover" : "Herramienta"}
      </button>
      <button className="icon-btn td-btn" aria-pressed={tilt} data-testid="tilt-shading" aria-label="Sombreado por inclinación del lápiz"
        onClick={() => useTouch.getState().setTiltShading(!tilt)} title="Inclinación del lápiz: con el lápiz tumbado el trazo se ensancha"><Icon name="pen" size={18} />∠</button>
    </div>
  );
}
