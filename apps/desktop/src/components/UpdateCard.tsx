import { useUpdate, isAndroid } from "../androidUpdate";

/** Tarjeta de actualización de la versión Android: aparece solo cuando hay una versión descargada o en curso. */
export function UpdateCard() {
  const { stage, version, notes, progress, error, dismissed, downloaded, install, dismiss, stopWaiting, reopenConfirm, openDownload } = useUpdate();
  if (!isAndroid() || dismissed || ["idle", "checking"].includes(stage)) return null;
  const pct = Math.round(progress * 100);
  // Instalación que no avanza o falló: siempre hay por dónde salir.
  const stuck = downloaded && ["confirm", "stalled", "error"].includes(stage);
  return (
    <div className="update-card" role="status" aria-live="polite">
      <div className="update-card-text">
        <strong>{stage === "error" ? "No se pudo actualizar" : `Versión ${version} disponible`}</strong>
        <span>
          {stage === "downloading" && `Descargando… ${pct}%`}
          {stage === "ready" && (notes || "Descargada y verificada. Tu proyecto se guarda antes de instalar.")}
          {stage === "waiting" && `Hay trabajo en curso (${error}). Cuando termine podrás instalar.`}
          {stage === "installing" && "Instalando… Android reiniciará la app."}
          {stage === "needs_permission" && "Permite «Instalar apps desconocidas» a Estudio, vuelve y toca Instalar."}
          {stage === "confirm" && "Falta que confirmes en la ventana de Android. Si no la ves, ábrela desde aquí."}
          {stage === "stalled" && "La instalación no avanza. Reintenta, o descarga el archivo e instálalo encima de la app (tus proyectos se conservan; no la desinstales)."}
          {stage === "error" && error}
        </span>
      </div>
      {stage === "downloading" && <progress value={progress} max={1} />}
      <div className="update-card-actions">
        {(stage === "ready" || stage === "needs_permission") && <button className="btn primary" onClick={() => void install()}>Instalar</button>}
        {stage === "confirm" && <button className="btn primary" onClick={() => void reopenConfirm()}>Abrir confirmación</button>}
        {stuck && stage !== "confirm" && <button className="btn primary" onClick={() => void install()}>Reintentar</button>}
        {stuck && <button className="btn" onClick={() => void openDownload()}>Descargar a mano</button>}
        {stage === "waiting" && <button className="btn" onClick={stopWaiting}>No esperar</button>}
        {stage !== "installing" && stage !== "waiting" && <button className="btn" onClick={dismiss}>Más tarde</button>}
      </div>
    </div>
  );
}
