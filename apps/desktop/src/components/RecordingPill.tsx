import { stopRecording, useMacros } from "../search/macros";

/** Aviso fijo mientras se graba una acción, con el botón para detenerla. */
export function RecordingPill() {
  const recording = useMacros((s) => s.recording);
  const n = useMacros((s) => s.steps.length);
  if (!recording) return null;
  return (
    <div className="rec-pill" role="status" data-testid="rec-pill">
      <span className="rec-dot" aria-hidden />
      <span>Grabando acción · {n} {n === 1 ? "paso" : "pasos"}</span>
      <button className="btn sm" onClick={() => { stopRecording(); }} data-testid="rec-stop">Detener</button>
    </div>
  );
}
