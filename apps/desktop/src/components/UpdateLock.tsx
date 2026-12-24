import { useUpdateLock } from "../desktopUpdate";

/** Cubre la app mientras se instala la actualización: lo que se cambiara ahora ya no se guardaría. */
export function UpdateLock() {
  const locked = useUpdateLock((s) => s.locked);
  if (!locked) return null;
  return (
    <div className="update-lock" role="alertdialog" aria-modal="true" aria-label="Instalando la actualización" data-testid="update-lock">
      <div>
        <strong>Instalando la actualización…</strong>
        <span>Tu trabajo ya está guardado. La app se reiniciará sola.</span>
      </div>
    </div>
  );
}
