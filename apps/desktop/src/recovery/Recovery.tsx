/**
 * Red de seguridad: si algo falla al dibujar la interfaz, React desmontaría todo y la ventana quedaría en blanco.
 * Aquí se muestra un aviso con salida. El proyecto vive fuera de React (store), así que sigue intacto y se guarda.
 */
import { Component, useState, type ErrorInfo, type ReactNode } from "react";
import { fileActions } from "../fileStore";
import { saveFile } from "../platform";
import { useApp } from "../store";
import { errorReport, logError } from "./errorLog";
import { restartApp } from "./session";
import "./recovery.css";

interface Props { area: "app" | "modo"; children: ReactNode }

export class Recovery extends Component<Props, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    logError(this.props.area === "app" ? "pantalla" : "modo", error, info.componentStack ?? "");
    void useApp.getState().flush();
  }
  retry = () => {
    // La herramienta elegida puede ser la causa: se vuelve a Mover.
    useApp.getState().setTool("move");
    this.setState({ failed: false });
  };
  render() {
    return this.state.failed ? <Notice area={this.props.area} onRetry={this.retry} /> : this.props.children;
  }
}

function Notice({ area, onRetry }: { area: Props["area"]; onRetry(): void }) {
  const doc = useApp((s) => s.doc);
  const status = useApp((s) => s.saveStatus);
  const [note, setNote] = useState("");

  const saveReport = async () => {
    try {
      const blob = new Blob([await errorReport()], { type: "text/plain" });
      if (await saveFile({ blob, defaultName: "informe-estudio-creativo.txt", filterName: "Texto", extensions: ["txt"] })) setNote("Informe guardado.");
    } catch { setNote("No se pudo guardar el informe."); }
  };

  return (
    <div className={"recovery" + (area === "modo" ? " ws" : " recovery-full")} role="alert" data-testid={`recovery-${area}`}>
      <div className="recovery-card">
        <h1>{area === "modo" ? "Este modo tuvo un problema" : "La app tuvo un problema"}</h1>
        <p>
          {!doc ? "No había ningún proyecto abierto."
            : status === "saved" ? "Tu proyecto está a salvo: quedó guardado en el autoguardado."
            : status === "error" ? "Tu proyecto sigue abierto, pero el autoguardado falló. Guarda una copia antes de reiniciar."
            : "Tu proyecto sigue abierto y se está guardando."}
          {area === "modo" && doc ? " También puedes cambiar de modo arriba." : ""}
        </p>
        <div className="recovery-actions">
          <button className="btn primary" onClick={onRetry} data-testid="recovery-retry">Volver a intentar</button>
          <button className="btn" onClick={() => void restartApp()} data-testid="recovery-restart">Reiniciar la app</button>
          {doc && <button className="btn" onClick={() => void fileActions.saveAs()} data-testid="recovery-copy">Guardar el proyecto en un archivo</button>}
          <button className="btn" onClick={() => void saveReport()} data-testid="recovery-report">Guardar informe del fallo</button>
        </div>
        <small>{note || "El informe se queda en tu equipo. No incluye el contenido de tu proyecto."}</small>
      </div>
    </div>
  );
}
