import { useCallback, useEffect, useState } from "react";
import { create } from "zustand";
import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { BUDGET_CHOICES, budgetMB, createVersion, deleteVersion, listVersions, onVersionsChange, setBudgetMB, totalBytes, usedBytes, type VersionInfo } from "./store";
import { openVersionCopy, restoreVersion, versionName } from "./restore";
import "./versions.css";

export const useVersions = create<{ open: boolean; show(v: boolean): void }>((set) => ({ open: false, show: (open) => set({ open }) }));

export const fmtSize = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : b < 1024 ** 3 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${(b / 1024 ** 3).toFixed(2)} GB`);
export function fmtWhen(at: number, now = Date.now()) {
  const d = new Date(at);
  const time = d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  const day = days === 0 ? "Hoy" : days === 1 ? "Ayer" : d.toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" });
  return `${day}, ${time}`;
}

export function HistoryDialog() {
  const open = useVersions((s) => s.open);
  return open ? <Body /> : null;
}

function Body() {
  const doc = useApp((s) => s.doc); const readOnly = useApp((s) => s.readOnly);
  const [list, setList] = useState<VersionInfo[] | null>(null);
  const [all, setAll] = useState(0);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [budget, setBudget] = useState(budgetMB());
  const docId = doc?.id;
  const reload = useCallback(() => {
    if (!docId) return;
    void listVersions(docId).then(setList).catch(() => setList([]));
    void totalBytes().then(setAll).catch(() => undefined);
  }, [docId]);
  useEffect(() => { reload(); return onVersionsChange(reload); }, [reload]);
  if (!doc) return null;
  const close = () => useVersions.getState().show(false);
  const toast = useApp.getState().toast;
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); }
    catch (e) { toast((e as Error).message || "No se pudo completar.", "error"); }
    finally { setBusy(false); }
  };
  return (
    <div className="modal-scrim" role="presentation" onKeyDown={(e) => { if (e.key === "Escape") close(); e.stopPropagation(); }} onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="modal versions" role="dialog" aria-modal="true" aria-label="Historial de versiones" data-testid="versions-dialog">
        <h2>Historial de versiones</h2>
        <p className="hint small">Se guarda sola al abrir, al pulsar Guardar y cada 10 minutos mientras trabajas. Vive en este equipo; no viaja dentro del archivo .estudio.</p>
        {!readOnly && (
          <form className="versions-new" onSubmit={(e) => { e.preventDefault(); void run(async () => { await createVersion(useApp.getState().doc!, "manual", name); setName(""); toast("Versión guardada."); }); }}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre (opcional): «antes de cambiar colores»" maxLength={80} aria-label="Nombre de la versión" data-testid="version-name" />
            <button className="btn primary sm" disabled={busy} data-testid="version-create">Guardar versión ahora</button>
          </form>
        )}
        {list === null ? <p className="hint small">Cargando…</p> : !list.length ? <p className="hint small" data-testid="versions-empty">Todavía no hay versiones de este proyecto.</p> : (
          <ul className="versions-list">
            {list.map((v) => (
              <li key={v.id} data-testid="version-row">
                {v.thumb ? <img src={v.thumb} alt="" /> : <span className="versions-nothumb"><Icon name="image" size={18} /></span>}
                <span className="versions-info">
                  <b>{fmtWhen(v.at)}</b>
                  <span className="hint small" data-testid="version-label">{versionName(v)} · {v.width} × {v.height}</span>
                </span>
                <span className="versions-actions">
                  {!readOnly && <button className="btn sm" disabled={busy} data-testid="version-restore" onClick={() => void run(async () => { await restoreVersion(v.id); toast("Versión restaurada. La anterior quedó en el historial y puedes deshacer."); close(); })}>Restaurar</button>}
                  <button className="btn sm" disabled={busy} data-testid="version-copy" onClick={() => void run(async () => { await openVersionCopy(v.id, v.at); close(); })}>Abrir como copia</button>
                  <button className="icon-btn sm" disabled={busy} title="Borrar esta versión" aria-label="Borrar esta versión" data-testid="version-delete" onClick={() => void run(() => deleteVersion(v.id))}><Icon name="trash" size={15} /></button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="versions-foot">
          <span className="hint small" data-testid="versions-space">Este proyecto: {fmtSize(usedBytes(list ?? []))}. Todo el historial: {fmtSize(all)}.</span>
          <label className="hint small">Tope
            <select value={budget} data-testid="versions-budget" onChange={(e) => { const mb = Number(e.target.value); setBudget(mb); void run(() => setBudgetMB(mb)); }}>
              {BUDGET_CHOICES.map((mb) => <option key={mb} value={mb}>{mb < 1024 ? `${mb} MB` : `${mb / 1024} GB`}</option>)}
            </select>
          </label>
          <button className="btn" onClick={close}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}
