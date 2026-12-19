import { useApp } from "../store";

/** Estado del autoguardado. Si falla, el error queda a la vista (no desaparece como un aviso) y se puede reintentar. */
export function SaveStatus() {
  const status = useApp((s) => s.saveStatus);
  const error = useApp((s) => s.saveError);
  const flush = useApp((s) => s.flush);
  const dismiss = useApp((s) => s.dismissSaveError);
  if (status === "error") {
    return (
      <span className="save-status error" role="alert" title={error ?? undefined} data-testid="save-status">
        <span>{error ?? "No se pudo guardar."}</span>
        <button className="btn sm" onClick={() => void flush()}>Reintentar</button>
        <button className="btn sm" onClick={dismiss} aria-label="Descartar aviso" title="Descartar (seguirá reintentando solo)" data-testid="save-dismiss">✕</button>
      </span>
    );
  }
  const label = status === "saving" ? "Guardando…" : status === "pending" ? "Cambios sin guardar" : "Guardado";
  return <span className={"save-status " + status} title={label} aria-live="polite" data-testid="save-status">{label}</span>;
}
