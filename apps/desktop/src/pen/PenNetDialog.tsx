import { useState } from "react";
import { usePen } from "./penStore";
import { runningInTauri } from "../platform";

const quality = (ms: number) => (ms < 20 ? "buena para dibujar" : ms < 40 ? "aceptable" : "alta: se notará el retraso");

/** Recibir lápiz de una tablet por la red (muestra dirección y código) o conectarse a otro equipo como tableta gráfica. */
export function PenNetDialog() {
  const { dialog, setDialog, netInfo, netState, setRole, connectNet, latency } = usePen();
  const [addr, setAddr] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (dialog === "none") return null;
  const close = () => setDialog("none");
  return (
    <div className="modal-scrim" role="dialog" aria-modal="true" aria-label="Tableta gráfica por red" data-testid="pen-net-dialog">
      <div className="modal">
        {!runningInTauri() && (
          <p>Esta función necesita la app de escritorio o la de Android: el navegador no puede abrir conexiones de red locales.</p>
        )}
        {dialog === "receive" && runningInTauri() && (
          <>
            <h3>Usar una tablet como tableta gráfica</h3>
            <p>En la tablet abre Estudio, elige el botón <b>Ventanas y pantallas</b> (barra superior) → <b>Usar esta tablet como tableta gráfica de otro equipo</b> y escribe:</p>
            {netInfo ? (
              <>
                <p>Dirección: <b data-testid="pen-net-addr">{netInfo.addrs.join("  ·  ") || `(tu IP):${netInfo.port}`}</b></p>
                <p>Código: <b data-testid="pen-net-code" style={{ letterSpacing: 3 }}>{netInfo.code}</b></p>
                <p data-testid="pen-net-state">{netState === "connected" ? "Tablet conectada. Dibuja sobre ella." : netState === "locked" ? "Demasiados códigos erróneos: la escucha se detuvo." : "Esperando a la tablet… (ambas en la misma red Wi‑Fi)"}</p>
              </>
            ) : <p>Preparando…</p>}
            <div className="modal-actions">
              <button className="btn" data-testid="pen-net-stop" onClick={() => { setRole("off"); close(); }}>Dejar de recibir</button>
              <button className="btn primary" onClick={close}>Listo</button>
            </div>
          </>
        )}
        {dialog === "connect" && runningInTauri() && (
          <>
            <h3>Conectar con el equipo</h3>
            <p>En la Mac o PC pulsa <b>Ventanas y pantallas</b> (barra superior) → <b>Recibir lápiz de una tablet por la red</b> y escribe aquí lo que muestra.</p>
            <label>Dirección <input data-testid="pen-net-input-addr" value={addr} placeholder="192.168.1.20:50123" onChange={(e) => setAddr(e.target.value)} /></label>
            <label>Código <input data-testid="pen-net-input-code" value={code} inputMode="numeric" maxLength={6} placeholder="000000" onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></label>
            {err && <p role="alert" style={{ color: "var(--danger, #e5484d)" }}>{err}</p>}
            {latency.count > 0 && <p>Latencia: {latency.median.toFixed(1)} ms ({quality(latency.median)})</p>}
            <div className="modal-actions">
              <button className="btn" onClick={close}>Cancelar</button>
              <button className="btn primary" disabled={busy || !addr || code.length !== 6} data-testid="pen-net-go" onClick={async () => {
                setBusy(true); setErr("");
                try { await connectNet(addr, code); close(); } catch (e) { setErr(String(e)); } finally { setBusy(false); }
              }}>Conectar</button>
            </div>
          </>
        )}
        {!runningInTauri() && <div className="modal-actions"><button className="btn" onClick={close}>Cerrar</button></div>}
      </div>
    </div>
  );
}
