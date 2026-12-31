import { useState } from "react";
import { DEFAULT_RAW, openRaw, useRaw, type RawOptions } from "../rawImport";
import { useApp } from "../store";

/** Opciones al abrir un archivo RAW (balance de blancos, tamaño, brillo y lente). */
export function RawDialog() {
  const file = useRaw((s) => s.file); const busy = useRaw((s) => s.busy);
  const [o, setO] = useState<RawOptions>(DEFAULT_RAW);
  if (!file) return null;
  const go = async () => {
    useRaw.getState().setBusy(true);
    try { await openRaw(file, o); useRaw.getState().close(); }
    catch (e) { useRaw.getState().close(); useApp.getState().toast((e as Error).message || "No se pudo abrir el RAW.", "error"); }
  };
  return (
    <div className="modal-scrim" role="presentation" onKeyDown={(e) => { if (e.key === "Escape" && !busy) useRaw.getState().close(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Abrir foto RAW" data-testid="raw-dialog" style={{ width: 400 }}>
        <h2>Abrir foto RAW</h2>
        <p className="hint small" style={{ wordBreak: "break-all" }}>{file.name}</p>
        <label className="opt-line"><span>Balance de blancos</span>
          <select value={o.wb} disabled={busy} data-testid="raw-wb" onChange={(e) => setO({ ...o, wb: e.target.value as RawOptions["wb"] })}>
            <option value="camera">El de la cámara</option><option value="auto">Automático</option>
          </select></label>
        <label className="opt-line"><span>Tamaño</span>
          <select value={o.half ? "half" : "full"} disabled={busy} data-testid="raw-size" onChange={(e) => setO({ ...o, half: e.target.value === "half" })}>
            <option value="full">Completo</option><option value="half">Mitad (4 veces más rápido y ligero)</option>
          </select></label>
        <label className="opt-line"><span>Conservar 16 bits (más calidad, proyecto más pesado)</span>
          <input type="checkbox" checked={o.deep} disabled={busy} data-testid="raw-deep" onChange={(e) => setO({ ...o, deep: e.target.checked })} /></label>
        <label className="opt-line"><span>Brillo automático</span>
          <input type="checkbox" checked={o.autoBright} disabled={busy} onChange={(e) => setO({ ...o, autoBright: e.target.checked })} /></label>
        <label className="opt-line"><span>Sugerir corrección de lente según la focal</span>
          <input type="checkbox" checked={o.lens} disabled={busy} data-testid="raw-lens" onChange={(e) => setO({ ...o, lens: e.target.checked })} /></label>
        <p className="hint small">Se revela a sRGB{o.deep ? " de 16 bits por canal" : " de 8 bits"} y se abre en Revelado; la exposición, el color y la lente se afinan ahí sin tocar la imagen.</p>
        <div className="btn-row" style={{ justifyContent: "flex-end" }}>
          <button className="btn" disabled={busy} onClick={() => useRaw.getState().close()}>Cancelar</button>
          <button className="btn primary" disabled={busy} data-testid="raw-open" onClick={go} autoFocus>{busy ? "Revelando…" : "Abrir"}</button>
        </div>
      </div>
    </div>
  );
}
