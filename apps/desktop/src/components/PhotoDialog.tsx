import { useEffect, useRef, useState } from "react";
import { useApp } from "../store";
import { modifySelection } from "../selectionOps";
import { vectorizeActive } from "../traceOps";
import { applyCanvasSize, applyImageSize, transformActive, usePhotoDialog } from "../photoOps";

const clampPx = (n: number) => Math.max(1, Math.min(16384, Math.round(n) || 1));

/** Diálogos de Foto: Transformar capa, Tamaño de imagen y Tamaño de lienzo. */
export function PhotoDialog() {
  const kind = usePhotoDialog((s) => s.kind);
  const close = () => usePhotoDialog.getState().open(null);
  const doc = useApp((s) => s.doc);
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(100);
  const [angle, setAngle] = useState(0);
  const [px, setPx] = useState(8);
  const [colors, setColors] = useState(8);
  const [detail, setDetail] = useState(900);
  const [w, setW] = useState(0), [h, setH] = useState(0);
  const [lock, setLock] = useState(true);
  const [anchor, setAnchor] = useState<{ col: 0 | 1 | 2; row: 0 | 1 | 2 }>({ col: 1, row: 1 });
  useEffect(() => {
    if (!kind) return;
    setScale(100); setAngle(0); setLock(true); setAnchor({ col: 1, row: 1 });
    if (doc) { setW(doc.width); setH(doc.height); }
    ref.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!kind || !doc) return null;
  const ratio = doc.width / doc.height;
  const editW = (v: number) => { setW(v); if (lock && kind === "imageSize") setH(clampPx(v / ratio)); };
  const editH = (v: number) => { setH(v); if (lock && kind === "imageSize") setW(clampPx(v * ratio)); };
  const ok = () => {
    if (kind === "vectorize") vectorizeActive({ colors: Math.max(2, Math.min(24, Math.round(colors) || 8)), maxSide: Math.max(200, Math.min(2000, Math.round(detail) || 900)) });
    else if (kind === "transform") transformActive(scale, angle);
    else if (kind === "selGrow" || kind === "selShrink" || kind === "selFeather") modifySelection(kind === "selGrow" ? "grow" : kind === "selShrink" ? "shrink" : "feather", Math.max(1, Math.min(500, Math.round(px) || 1)));
    else if (kind === "imageSize") applyImageSize(clampPx(w), clampPx(h));
    else applyCanvasSize(clampPx(w), clampPx(h), anchor);
    close();
  };
  const sel = kind === "selGrow" || kind === "selShrink" || kind === "selFeather";
  const title = kind === "vectorize" ? "Vectorizar capa" : kind === "transform" ? "Transformar capa" : kind === "imageSize" ? "Tamaño de imagen" : kind === "canvasSize" ? "Tamaño de lienzo" : kind === "selGrow" ? "Ampliar selección" : kind === "selShrink" ? "Contraer selección" : "Suavizar bordes (pluma)";
  return (
    <div className="modal-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="modal photo-dialog" role="dialog" aria-modal="true" aria-labelledby="photo-dlg-title" data-testid="photo-dialog" tabIndex={-1} ref={ref}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ok(); } }}>
        <header className="modal-head"><h2 id="photo-dlg-title">{title}</h2></header>
        {kind === "transform" && (<div className="photo-fields">
          <label className="opt">Escala (%)<input data-testid="tf-scale" type="number" min={1} max={2000} value={scale} onChange={(e) => setScale(+e.target.value)} /></label>
          <label className="opt">Ángulo (°)<input data-testid="tf-angle" type="number" min={-360} max={360} value={angle} onChange={(e) => setAngle(+e.target.value)} /></label>
          <p className="hint">Se aplica a la capa de pintura activa, desde su centro. Los píxeles se remuestrean.</p>
        </div>)}
        {kind === "vectorize" && (<div className="photo-fields">
          <label className="opt">Colores<input data-testid="vec-colors" type="number" min={2} max={24} value={colors} onChange={(e) => setColors(+e.target.value)} /></label>
          <label className="opt">Detalle (px del lado largo)<input data-testid="vec-detail" type="number" min={200} max={2000} step={100} value={detail} onChange={(e) => setDetail(+e.target.value)} /></label>
          <p className="hint">Crea una capa de trazado por color, agrupadas encima de la original, que queda oculta. Funciona mejor con logotipos, ilustraciones y firmas; en fotos usa pocos colores. Se hace en tu equipo, sin internet.</p>
        </div>)}
        {sel && (<div className="photo-fields">
          <label className="opt">Píxeles<input data-testid="sel-px" type="number" min={1} max={500} value={px} onChange={(e) => setPx(+e.target.value)} /></label>
          <p className="hint">{kind === "selFeather" ? "El borde de la selección se difumina en ese radio." : "Cambia el contorno de la selección actual."}</p>
        </div>)}
        {!sel && kind !== "transform" && kind !== "vectorize" && (<div className="photo-fields">
          <label className="opt">Ancho (px)<input data-testid="size-w" type="number" min={1} max={16384} value={w} onChange={(e) => editW(+e.target.value)} /></label>
          <label className="opt">Alto (px)<input data-testid="size-h" type="number" min={1} max={16384} value={h} onChange={(e) => editH(+e.target.value)} /></label>
          {kind === "imageSize" && <label className="opt"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /> Mantener proporción</label>}
          {kind === "imageSize" && <p className="hint">Escala todo el contenido en proporción. No pierde los píxeles originales.</p>}
          {kind === "canvasSize" && (<>
            <div className="anchor-grid" role="group" aria-label="Anclaje">
              {([0, 1, 2] as const).flatMap((row) => ([0, 1, 2] as const).map((col) => (
                <button key={`${col}${row}`} className={anchor.col === col && anchor.row === row ? "on" : ""} aria-pressed={anchor.col === col && anchor.row === row} onClick={() => setAnchor({ col, row })} aria-label={`Anclar ${row},${col}`} />
              )))}
            </div>
            <p className="hint">El contenido no se escala: se acomoda según el anclaje. Un lienzo menor recorta.</p>
          </>)}
        </div>)}
        <div className="modal-actions">
          <button className="btn primary" onClick={ok} data-testid="photo-dialog-ok">Aplicar</button>
          <button className="btn" onClick={close}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}
