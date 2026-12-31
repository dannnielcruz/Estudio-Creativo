import { useEffect, useRef, useState } from "react";
import { NumberInput } from "./NumberInput";
import { useApp } from "../store";
import { modifySelection } from "../selectionOps";
import { vectorizeActive } from "../traceOps";
import { exportPrintPdf, MAX_BLEED_MM } from "../printOps";
import { exportForWeb, outputSize, type WebFormat } from "../exportWeb";
import { LiquifyDialog, RefineEdgeDialog, SkewDialog } from "./WarpDialogs";
import { PerspCropDialog } from "./PerspCropDialog";
import { PuppetDialog } from "./PuppetDialog";
import { MeshWarpDialog, TextMeshDialog } from "./MeshWarpDialog";
import { applyCanvasSize, applyImageSize, transformActive, usePhotoDialog } from "../photoOps";

const clampPx = (n: number) => Math.max(1, Math.min(16384, Math.round(n) || 1));

/** Diálogos de Foto: Transformar capa, Tamaño de imagen y Tamaño de lienzo. */
export function PhotoDialog() {
  const kind = usePhotoDialog((s) => s.kind);
  const close = () => usePhotoDialog.getState().open(null);
  const doc = useApp((s) => s.doc);
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(100);
  const [scaleH, setScaleH] = useState(100);
  const [tfLock, setTfLock] = useState(true);
  const [angle, setAngle] = useState(0);
  const [px, setPx] = useState(8);
  const [colors, setColors] = useState(8);
  const [detail, setDetail] = useState(900);
  const [w, setW] = useState(0), [h, setH] = useState(0);
  const [lock, setLock] = useState(true);
  const [webFmt, setWebFmt] = useState<WebFormat>("webp"), [webQ, setWebQ] = useState(82), [webScale, setWebScale] = useState(100);
  const [bleed, setBleed] = useState(3), [marks, setMarks] = useState(true);
  const [anchor, setAnchor] = useState<{ col: 0 | 1 | 2; row: 0 | 1 | 2 }>({ col: 1, row: 1 });
  useEffect(() => {
    if (!kind) return;
    setScale(100); setScaleH(100); setTfLock(true); setAngle(0); setLock(true); setAnchor({ col: 1, row: 1 });
    if (doc) { setW(doc.width); setH(doc.height); setBleed(doc.setup?.bleedMm ?? 3); }
    ref.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  if (kind === "skew") return <SkewDialog />;
  if (kind === "liquify") return <LiquifyDialog />;
  if (kind === "meshWarp") return <MeshWarpDialog />;
  if (kind === "textMesh") return <TextMeshDialog />;
  if (kind === "puppet") return <PuppetDialog />;
  if (kind === "perspCrop") return <PerspCropDialog />;
  if (kind === "refineEdge") return <RefineEdgeDialog />;
  if (!kind || !doc) return null;
  const ratio = doc.width / doc.height;
  const editW = (v: number) => { setW(v); if (lock && kind === "imageSize") setH(clampPx(v / ratio)); };
  const editH = (v: number) => { setH(v); if (lock && kind === "imageSize") setW(clampPx(v * ratio)); };
  const ok = () => {
    if (kind === "exportWeb") void exportForWeb({ format: webFmt, quality: webQ, scalePct: webScale });
    else if (kind === "printPdf") { const st = useApp.getState(); const d = st.doc; if (st.workspace === "ui") st.toast("El PDF para imprenta es para imágenes de Foto.", "info"); else if (d) void exportPrintPdf(d, { bleedMm: Math.max(0, Math.min(MAX_BLEED_MM, bleed || 0)), marks }).catch(() => useApp.getState().toast("No se pudo exportar.", "error")); }
    else if (kind === "vectorize") vectorizeActive({ colors: Math.max(2, Math.min(24, Math.round(colors) || 8)), maxSide: Math.max(200, Math.min(2000, Math.round(detail) || 900)) });
    else if (kind === "transform") transformActive(scale, angle, tfLock ? scale : scaleH);
    else if (kind === "selGrow" || kind === "selShrink" || kind === "selFeather") modifySelection(kind === "selGrow" ? "grow" : kind === "selShrink" ? "shrink" : "feather", Math.max(1, Math.min(500, Math.round(px) || 1)));
    else if (kind === "imageSize") applyImageSize(clampPx(w), clampPx(h));
    else applyCanvasSize(clampPx(w), clampPx(h), anchor);
    close();
  };
  const sel = kind === "selGrow" || kind === "selShrink" || kind === "selFeather";
  const title = kind === "exportWeb" ? "Exportar para web" : kind === "printPdf" ? "PDF para imprenta" : kind === "vectorize" ? "Vectorizar capa" : kind === "transform" ? "Transformar capa" : kind === "imageSize" ? "Tamaño de imagen" : kind === "canvasSize" ? "Tamaño de lienzo" : kind === "selGrow" ? "Ampliar selección" : kind === "selShrink" ? "Contraer selección" : "Suavizar bordes (pluma)";
  return (
    <div className="modal-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="modal photo-dialog" role="dialog" aria-modal="true" aria-labelledby="photo-dlg-title" data-testid="photo-dialog" tabIndex={-1} ref={ref}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ok(); } }}>
        <header className="modal-head"><h2 id="photo-dlg-title">{title}</h2></header>
        {kind === "exportWeb" && (<div className="photo-fields">
          <label className="opt">Formato<select data-testid="web-format" value={webFmt} onChange={(e) => setWebFmt(e.target.value as WebFormat)}><option value="webp">WebP (recomendado)</option><option value="avif">AVIF (el más ligero, tarda más)</option><option value="jpg">JPG</option><option value="png">PNG (sin pérdida)</option></select></label>
          <label className="opt">Calidad ({webQ})<input data-testid="web-quality" type="range" min={1} max={100} value={webQ} disabled={webFmt === "png"} onChange={(e) => setWebQ(+e.target.value)} /></label>
          <label className="opt">Escala (%)<NumberInput data-testid="web-scale" min={10} max={400} value={webScale} onValue={setWebScale} /></label>
          <p className="hint" data-testid="web-size">Saldrá de {outputSize(doc.width, doc.height, webScale).w} × {outputSize(doc.width, doc.height, webScale).h} px. Con calidad 80 a 85 casi no se nota la diferencia y el archivo pesa mucho menos. En UI/Web exporta la pantalla seleccionada.</p>
        </div>)}
        {kind === "printPdf" && (<div className="photo-fields">
          <label className="opt">Sangrado (mm)<NumberInput data-testid="pdf-bleed" min={0} max={MAX_BLEED_MM} step={0.5} value={bleed} onValue={setBleed} /></label>
          <label className="opt"><input data-testid="pdf-marks" type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} /> Marcas de corte</label>
          <p className="hint">El sangrado prolonga los bordes de la imagen hacia fuera para que el corte no deje filos blancos; la mayoría de las imprentas piden 3 mm. Las marcas se dibujan fuera del sangrado y marcan el tamaño final (TrimBox). Si tu diseño tiene contenido más allá del lienzo, amplía antes el lienzo.</p>
        </div>)}
        {kind === "transform" && (<div className="photo-fields">
          <label className="opt">Ancho (%)<NumberInput data-testid="tf-scale" min={1} max={2000} value={scale} onValue={(n) => { setScale(n); if (tfLock) setScaleH(n); }} /></label>
          <label className="opt"><input data-testid="tf-lock" type="checkbox" checked={tfLock} onChange={(e) => { setTfLock(e.target.checked); if (e.target.checked) setScaleH(scale); }} /> Mantener proporción</label>
          <label className="opt">Alto (%)<NumberInput data-testid="tf-scale-h" min={1} max={2000} disabled={tfLock} value={tfLock ? scale : scaleH} onValue={setScaleH} /></label>
          <label className="opt">Ángulo (°)<NumberInput data-testid="tf-angle" min={-360} max={360} value={angle} onValue={setAngle} /></label>
          <p className="hint">Se aplica a la capa de pintura activa, desde su centro. Desmarca «Mantener proporción» para estirar. Para hacerlo con el ratón usa Imagen › Transformación libre (Ctrl/⌘ T). Los píxeles se remuestrean.</p>
        </div>)}
        {kind === "vectorize" && (<div className="photo-fields">
          <label className="opt">Colores<NumberInput data-testid="vec-colors" min={2} max={24} value={colors} onValue={setColors} /></label>
          <label className="opt">Detalle (px del lado largo)<NumberInput data-testid="vec-detail" min={200} max={2000} step={100} value={detail} onValue={setDetail} /></label>
          <p className="hint">Crea una capa de trazado por color, agrupadas encima de la original, que queda oculta. Funciona mejor con logotipos, ilustraciones y firmas; en fotos usa pocos colores. Se hace en tu equipo, sin internet.</p>
        </div>)}
        {sel && (<div className="photo-fields">
          <label className="opt">Píxeles<NumberInput data-testid="sel-px" min={1} max={500} value={px} onValue={setPx} /></label>
          <p className="hint">{kind === "selFeather" ? "El borde de la selección se difumina en ese radio." : "Cambia el contorno de la selección actual."}</p>
        </div>)}
        {!sel && kind !== "transform" && kind !== "vectorize" && kind !== "printPdf" && kind !== "exportWeb" && (<div className="photo-fields">
          <label className="opt">Ancho (px)<NumberInput data-testid="size-w" min={1} max={16384} value={w} onValue={editW} /></label>
          <label className="opt">Alto (px)<NumberInput data-testid="size-h" min={1} max={16384} value={h} onValue={editH} /></label>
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
          <button className="btn primary" onClick={ok} data-testid="photo-dialog-ok">{kind === "printPdf" || kind === "exportWeb" ? "Exportar" : "Aplicar"}</button>
          <button className="btn" onClick={close}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}
