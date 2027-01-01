import { useEffect } from "react";
import { useApp } from "../../store";
import { Icon } from "../../components/Icon";
import { cancelRecording, startRecording, stopRecording, useRecorder } from "./recordStore";
import "./record.css";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Tarjeta de grabación: cubre la app (la vista previa sigue a la vista) para no editar a media toma. */
export function RecordVoice() {
  const open = useRecorder((s) => s.phase !== "closed");
  return open ? <Card /> : null;
}

function Card() {
  const r = useRecorder();
  const docId = useApp((s) => s.doc?.id);
  const screen = useApp((s) => s.screen);
  const workspace = useApp((s) => s.workspace);
  // Si el proyecto o el modo cambian (menú del sistema), se termina la toma sin perderla.
  useEffect(() => {
    return () => { const p = useRecorder.getState().phase; if (p === "recording") void stopRecording(); };
  }, []);
  useEffect(() => {
    if (screen === "editor" && workspace === "video" && docId) return;
    if (useRecorder.getState().phase === "recording") void stopRecording(); else cancelRecording();
  }, [docId, screen, workspace]);
  useEffect(() => {
    // Ningún atajo de la app actúa mientras la tarjeta está abierta.
    const h = (e: KeyboardEvent) => {
      const phase = useRecorder.getState().phase;
      const control = (e.target as HTMLElement | null)?.closest?.(".record-card button, .record-card select, .record-card input");
      if (e.key === "Tab" || (control && (e.key === " " || e.key === "Enter" || e.key.startsWith("Arrow")))) { e.stopPropagation(); return; }
      e.stopPropagation(); e.preventDefault();
      if (e.repeat) return;
      if (e.key === "Escape") { if (phase !== "saving") cancelRecording(); }
      else if (e.key === " " || e.key === "Enter") { if (phase === "recording") void stopRecording(); else if (phase === "ready") void startRecording(); }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, []);

  const idle = r.phase === "ready";
  return (
    <div className="record-veil">
      <div className="record-card" role="dialog" aria-modal="true" aria-label="Grabar voz" data-testid="record-card">
        <h3><Icon name="mic" size={18} /> Grabar voz</h3>
        {idle && (
          <>
            {r.devices.length > 1 && (
              <label className="opt-line"><span>Micrófono</span>
                <select value={r.device} onChange={(e) => r.set({ device: e.target.value })}>
                  <option value="">El del sistema</option>
                  {r.devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              </label>
            )}
            <label className="voice-check"><input type="checkbox" checked={r.countdown} onChange={(e) => r.set({ countdown: e.target.checked })} data-testid="record-countdown" /> Cuenta atrás de 3 segundos</label>
            <label className="voice-check"><input type="checkbox" checked={r.follow} onChange={(e) => r.set({ follow: e.target.checked })} data-testid="record-follow" /> Reproducir el video mientras grabo</label>
            <label className="voice-check"><input type="checkbox" checked={r.silence} disabled={!r.follow} onChange={(e) => r.set({ silence: e.target.checked })} /> Silenciar el video (quítalo si usas audífonos)</label>
            <p className="vid-help">La voz entra donde está el cabezal, en una pista de voz.</p>
          </>
        )}
        {r.error && <p className="vid-help voice-error" role="alert" data-testid="record-error">{r.error}</p>}
        {r.phase === "asking" && <p className="vid-help">Esperando permiso para usar el micrófono…</p>}
        {r.phase === "countdown" && <p className="record-big" aria-live="assertive" data-testid="record-count">{r.count}</p>}
        {r.phase === "recording" && (
          <>
            <p className="record-big" data-testid="record-time"><span className="record-dot" /> {clock(r.seconds)}</p>
            <div className="record-meter" role="meter" aria-label="Nivel del micrófono" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r.level * 100)}><i style={{ width: `${Math.min(100, Math.round(r.level * 140))}%` }} /></div>
          </>
        )}
        {r.phase === "saving" && <p className="vid-help">Guardando la grabación…</p>}
        <div className="btn-row">
          {r.phase !== "saving" && <button className="btn" onClick={cancelRecording} data-testid="record-cancel">{r.phase === "recording" ? "Descartar" : "Cancelar"}</button>}
          {idle && <button className="btn primary" onClick={() => void startRecording()} data-testid="record-start" autoFocus>Grabar</button>}
          {r.phase === "recording" && <button className="btn primary" onClick={() => void stopRecording()} data-testid="record-stop" autoFocus>Terminar</button>}
        </div>
      </div>
    </div>
  );
}
