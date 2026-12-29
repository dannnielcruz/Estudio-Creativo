import { useEffect, useState } from "react";
import { fileActions } from "../fileStore";
import { useAccounts } from "../accountsStore";
import { remoteList, type Account, type RemoteEntry } from "../remoteio";
import { useApp } from "../store";
import { androidApp } from "../platform";
import { Icon } from "./Icon";

const ensureExt = (n: string) => (/\.estudio$/i.test(n.trim()) ? n.trim() : `${n.trim()}.estudio`);
const invalid = (n: string) => !n.trim() || /[\\/:*?"<>|]/.test(n) || n.trim().startsWith(".");
const fmtDate = (s: string | null) => (s && !Number.isNaN(Date.parse(s)) ? new Date(s).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" }) : "");
const fmtSize = (n: number | null) => (n == null ? "" : n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

interface Crumb { id: string | null; name: string }

/** Explorador de una cuenta de nube conectada: abrir, guardar o importar. Todo pasa por Rust (sin red en la interfaz). */
export function RemoteBrowser({ account, mode, onClose }: { account: Account; mode: "open" | "save" | "import"; onClose(): void }) {
  const docName = useApp((s) => s.doc?.name ?? "Proyecto");
  const readOnly = useApp((s) => !!s.readOnly);
  const connect = useAccounts((s) => s.connect);
  const disconnect = useAccounts((s) => s.disconnect);
  const [trail, setTrail] = useState<Crumb[]>([{ id: null, name: account.name }]);
  const [entries, setEntries] = useState<RemoteEntry[] | null>(null);
  const [error, setError] = useState<{ message: string; reauth: boolean } | null>(null);
  const [name, setName] = useState(`${readOnly ? `${docName} (copia)` : docName}.estudio`);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0); // tras volver a conectar se vuelve a listar la misma carpeta
  const here = trail[trail.length - 1];

  useEffect(() => { setTrail([{ id: null, name: account.name }]); }, [account.id, account.name]);
  useEffect(() => {
    let live = true; setEntries(null); setError(null);
    remoteList(account.id, here.id, mode !== "import")
      .then((e) => live && setEntries(e))
      .catch((e: Error & { reauth?: boolean }) => { if (live) { setEntries([]); setError({ message: e.message, reauth: !!e.reauth }); } });
    return () => { live = false; };
  }, [account.id, here.id, mode, reload]);

  const existing = entries?.find((e) => !e.is_dir && e.name.toLowerCase() === ensureExt(name).toLowerCase());
  const doSave = async () => {
    if (invalid(name) || busy) return;
    setBusy(true);
    const ok = await fileActions.saveToRemote(account, here.id, ensureExt(name), existing?.id);
    setBusy(false);
    if (ok) onClose();
    else remoteList(account.id, here.id, true).then(setEntries).catch(() => undefined);
  };
  const act = async (e: RemoteEntry) => {
    if (busy) return;
    if (e.is_dir) { setTrail((t) => [...t, { id: e.id, name: e.name }]); return; }
    if (mode === "save") { setName(e.name); return; }
    setBusy(true);
    if (mode === "open") await fileActions.openRemote(account, e, here.id);
    else await fileActions.importRemote(account, e);
    setBusy(false);
  };

  return (
    <div className="cloud-main" data-testid="remote-browser" data-account={account.id}>
      <div className="cloud-crumbs" aria-label="Ubicación">
        <button className="icon-btn sm" disabled={trail.length < 2} onClick={() => setTrail((t) => t.slice(0, -1))} aria-label="Subir un nivel" data-testid="remote-up">↑</button>
        {trail.map((c, i) => (
          <span key={i}>{i > 0 && " / "}<button className="link" onClick={() => setTrail((t) => t.slice(0, i + 1))}>{c.name}</button></span>
        ))}
        <span className="cloud-spacer" />
        <button className="link" onClick={() => void disconnect(account.id)} data-testid="account-disconnect" title={androidApp() ? "Quita la cuenta de esta app" : "Quita la cuenta de esta app y borra su permiso guardado en el llavero"}>Desconectar cuenta</button>
      </div>
      <ul className="cloud-list" data-testid="remote-list">
        {entries === null && <li className="empty">Cargando…</li>}
        {error && (
          <li className="empty err" role="alert">
            {error.message}
            {error.reauth && <> <button className="btn sm" onClick={() => void connect(account.provider).then((a) => a && setReload((n) => n + 1))} data-testid="account-reconnect">Volver a conectar</button></>}
          </li>
        )}
        {entries?.length === 0 && !error && <li className="empty">Carpeta vacía{mode === "open" ? ": no hay proyectos .estudio aquí." : "."}</li>}
        {entries?.map((e) => (
          <li key={e.id}>
            <button className={"cloud-entry" + (e.is_dir ? " dir" : "")} data-testid={e.is_dir ? "remote-dir" : "remote-file"} data-name={e.name} disabled={busy}
              title={e.name} onClick={() => void act(e)}>
              <Icon name={e.is_dir ? "open" : "file"} size={16} />
              <span className="nm">{e.name}</span>
              <small>{e.is_dir ? "" : [fmtSize(e.size), fmtDate(e.modified)].filter(Boolean).join(" · ")}</small>
            </button>
          </li>
        ))}
      </ul>
      {mode === "import" && <small className="cloud-hint">Elige un archivo para importarlo al proyecto abierto (imagen, SVG o medio de video).</small>}
      {mode === "save" && (
        <footer className="cloud-save">
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Nombre del archivo" data-testid="cloud-name" onKeyDown={(e) => e.key === "Enter" && void doSave()} />
          <button className="btn primary" disabled={invalid(name) || busy} onClick={() => void doSave()} data-testid="cloud-save">{existing ? "Reemplazar" : "Guardar aquí"}</button>
          {existing && <small className="warn">Ya existe un archivo con ese nombre en esta carpeta.</small>}
        </footer>
      )}
    </div>
  );
}
