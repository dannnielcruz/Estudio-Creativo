import { CanvasView } from "../components/CanvasView";
import { useDraw } from "./drawStore";
import { DrawSide } from "./DrawSide";

/** Modo Dibujo: el mismo lienzo y las mismas capas que Foto, con la cápsula de herramientas y su panel de capas. */
export function DrawWorkspace() {
  const layers = useDraw((s) => s.layers);
  const full = useDraw((s) => s.full);
  return (
    <div className="ws ws-photo ws-dibujo">
      <div className="ws-body">
        <div className="photo-center"><CanvasView /></div>
        {layers && !full && <DrawSide />}
      </div>
    </div>
  );
}
