import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { cancelScreenRecording, deviceSupport, resumeNative, startScreenRecording, stopScreenRecording, useScreenRec } from "./store";
import "./screenrec.css";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Tarjeta para elegir qué se graba y, mientras graba, un aviso siempre visible que no estorba. */
export function ScreenRec() {
  const phase = useScreenRec((s) => s.phase);
  useEffect(() => { void resumeNative(); }, []);
  if (phase === "closed") return null;
  return phase === "recording" || phase === "saving" || phase === "countdown" ? <Badge /> : <Card />;
}

function Card() {
  const r = useScreenRec();
  const can = deviceSupport();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Ningún atajo de la app actúa mientras la tarjeta está abierta.
    const h = (e: KeyboardEvent) => {
      const inside = (e.target as HTMLElement | null)?.closest?.(".screenrec-card");
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelScreenRecording(); return; }
      if (inside) { e.stopPropagation(); return; }
      if (e.key !== "Tab") { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, []);
  const idle = r.phase === "ready";
  return (
    <div className="screenrec-veil">
      <div className="screenrec-card" ref={ref} role="dialog" aria-modal="true" aria-label="Grabar pantalla" data-testid="screenrec-card">
        <h3><Icon name="film" size={18} /> Grabar pantalla</h3>
        {idle && can.screen && (
          <>
            <p className="vid-help">{can.choose}</p>
            {r.sources.length > 0 && (
              <label className="opt-line"><span>Qué se graba</span>
                <select value={r.source} onChange={(e) => useScreenRec.setState({ source: e.target.value })} data-testid="screenrec-source">
                  {r.sources.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            )}
            <label className="voice-check"><input type="checkbox" checked={r.mic} onChange={(e) => r.set({ mic: e.target.checked })} data-testid="screenrec-mic" /> Grabar mi micrófono</label>
            {r.mic && r.devices.length > 1 && !can.own && (
              <label className="opt-line"><span>Micrófono</span>
                <select value={r.device} onChange={(e) => r.set({ device: e.target.value })}>
                  <option value="">El del sistema</option>
                  {r.devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </select>
              </label>
            )}
            <label className="voice-check"><input type="checkbox" checked={r.sound && can.computerSound} disabled={!can.computerSound} onChange={(e) => r.set({ sound: e.target.checked })} data-testid="screenrec-sound" /> Grabar el sonido del equipo</label>
            {(!can.computerSound || r.sound) && <p className="vid-help" data-testid="screenrec-sound-note">{can.soundNote}</p>}
            <label className="voice-check"><input type="checkbox" checked={r.countdown} onChange={(e) => r.set({ countdown: e.target.checked })} data-testid="screenrec-countdown" /> Cuenta atrás de 3 segundos</label>
            <p className="vid-help">Puedes seguir trabajando en cualquier modo mientras grabas. Al terminar, la toma queda en Video. Máximo {can.maxSeconds / 60} minutos.</p>
          </>
        )}
        {r.error && <p className="vid-help voice-error" role="alert" data-testid="screenrec-error">{r.error}</p>}
        {r.phase === "asking" && <p className="vid-help" role="status">Esperando a que elijas y des permiso…</p>}
        <div className="btn-row">
          <button className="btn" onClick={cancelScreenRecording} data-testid="screenrec-cancel">Cancelar</button>
          {idle && can.screen && <button className="btn primary" onClick={() => void startScreenRecording()} data-testid="screenrec-start" disabled={can.system === "mac" && can.own && !r.source} autoFocus>Grabar</button>}
        </div>
      </div>
    </div>
  );
}

/** Aviso de grabación. Se puede arrastrar para que no tape lo que se quiere enseñar. */
function Badge() {
  const r = useScreenRec();
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [sure, setSure] = useState(false);
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const el = e.currentTarget; const box = el.getBoundingClientRect();
    const dx = e.clientX - box.left, dy = e.clientY - box.top;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => setPos({ x: Math.max(0, Math.min(innerWidth - box.width, ev.clientX - dx)), y: Math.max(0, Math.min(innerHeight - box.height, ev.clientY - dy)) });
    const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up);
  };
  const what = ["pantalla", r.withMic ? "micrófono" : "", r.withSound ? "sonido del equipo" : ""].filter(Boolean).join(", ");
  return (
    <div className="screenrec-badge" style={pos ? { left: pos.x, top: pos.y, transform: "none" } : undefined} onPointerDown={drag} data-testid="screenrec-badge" role="group" aria-label="Grabación de pantalla">
      {r.phase === "countdown" && <><span className="screenrec-dot" /> <b data-testid="screenrec-count" aria-live="assertive">Grabando en {r.count}…</b><button className="btn sm" onClick={cancelScreenRecording}>Cancelar</button></>}
      {r.phase === "recording" && (
        <>
          <span className="screenrec-dot" />
          <div className="screenrec-text">
            <b data-testid="screenrec-time">Grabando {clock(r.seconds)}</b>
            <span data-testid="screenrec-what">{what}</span>
          </div>
          {(r.withMic || r.withSound) && <div className="screenrec-meter" role="meter" aria-label="Nivel de audio" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(r.level * 100)}><i style={{ width: `${Math.min(100, Math.round(r.level * 140))}%` }} /></div>}
          <button className="btn sm primary" onClick={() => void stopScreenRecording()} data-testid="screenrec-stop">Terminar</button>
          <button className="btn sm" data-testid="screenrec-discard" onClick={() => (sure ? cancelScreenRecording() : setSure(true))} onBlur={() => setSure(false)}>{sure ? "¿Seguro?" : "Descartar"}</button>
        </>
      )}
      {r.phase === "saving" && <b role="status">Guardando la grabación…</b>}
    </div>
  );
}
