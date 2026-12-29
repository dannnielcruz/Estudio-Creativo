import { openPdfFile, usePdfChoice } from "../pdfImport";

/** Al abrir un PDF o AI: editarlo por piezas o verlo tal cual. */
export function PdfDialog() {
  const file = usePdfChoice((s) => s.file);
  if (!file) return null;
  const close = () => usePdfChoice.setState({ file: null });
  const go = (how: "image" | "vector") => { close(); void openPdfFile(file, how); };
  return (
    <div className="modal-scrim" role="presentation" onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Abrir PDF o AI" data-testid="pdf-dialog" style={{ width: 420 }}>
        <h2>¿Cómo quieres abrirlo?</h2>
        <p className="hint small" style={{ wordBreak: "break-all" }}>{file.name}</p>
        <p className="hint small"><b>Editable:</b> trazados, texto e imágenes sueltos en Vector, una mesa por página. Los recortes y degradados del original no se conservan.</p>
        <p className="hint small"><b>Imagen:</b> se ve igual que el original, una capa por página en Foto.</p>
        <div className="btn-row" style={{ justifyContent: "flex-end" }}>
          <button className="btn" onClick={close}>Cancelar</button>
          <button className="btn" data-testid="pdf-image" onClick={() => go("image")}>Como imagen</button>
          <button className="btn primary" data-testid="pdf-vector" onClick={() => go("vector")} autoFocus>Editable</button>
        </div>
      </div>
    </div>
  );
}
