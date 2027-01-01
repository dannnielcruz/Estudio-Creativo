import { useEffect, useRef } from "react";
import { fileActions, useFile } from "../fileStore";
import { splitPath } from "../fileio";

/** El archivo cambió (o desapareció) mientras estaba abierto: nunca se pisa sin que la persona elija. */
export function ConflictDialog() {
  const conflict = useFile((s) => s.conflict);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!conflict) return;
    boxRef.current?.focus();
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") void fileActions.resolveConflict("cancel"); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [conflict]);
  if (!conflict) return null;
  const missing = conflict.kind === "missing";
  const name = conflict.remote?.name ?? splitPath(conflict.path).name;
  const where = conflict.remote ? "en la nube" : "en el disco";
  return (
    <div className="modal-scrim">
      <div className="modal conflict-dialog" role="alertdialog" aria-modal="true" aria-labelledby="conflict-title" data-testid="conflict-dialog" tabIndex={-1} ref={boxRef}>
        <header className="modal-head"><h2 id="conflict-title">{missing ? "El archivo ya no existe" : `El archivo cambió ${where}`}</h2></header>
        <p>
          <b>{name}</b> {missing
            ? "se movió o se borró desde que lo abriste. Tus cambios siguen en la app y no se perdió nada."
            : "fue modificado por otra app, otro equipo o el sincronizador de tu nube desde que lo abriste. Si guardas ahora, el diseño de esa versión se perdería. Sus comentarios se juntan con los tuyos en cualquier caso."}
        </p>
        <div className="modal-actions">
          <button className="btn primary" onClick={() => void fileActions.resolveConflict("copy")} data-testid="conflict-copy">Guardar mi versión como copia…</button>
          {!missing && <button className="btn" onClick={() => void fileActions.resolveConflict("reload")} data-testid="conflict-reload">Descartar mis cambios y recargar</button>}
          <button className="btn" onClick={() => void fileActions.resolveConflict("overwrite")} data-testid="conflict-overwrite">{missing ? "Volver a crear el archivo" : "Reemplazar con mi versión"}</button>
          <button className="btn" onClick={() => void fileActions.resolveConflict("cancel")} data-testid="conflict-cancel">Cancelar</button>
        </div>
      </div>
    </div>
  );
}
