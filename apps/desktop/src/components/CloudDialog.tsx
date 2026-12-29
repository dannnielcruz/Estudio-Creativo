import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../store";
import { fileActions, useFile } from "../fileStore";
import { cloudFolders, cloudList, joinPath, type CloudFolder, type Entry } from "../fileio";
import { useAccounts } from "../accountsStore";
import { androidApp } from "../platform";
import type { Account } from "../remoteio";
import { Icon } from "./Icon";
import { RemoteBrowser } from "./RemoteBrowser";

const trimSep = (s: string) => s.replace(/[\\/]+$/, "");
const norm = (s: string) => trimSep(s).replace(/\\/g, "/");

/** Migas de pan de `dir` relativas a la raíz del proveedor. */
function crumbs(root: CloudFolder, dir: string): { label: string; path: string }[] {
  const out = [{ label: root.label, path: root.path }];
  const rel = norm(dir).slice(norm(root.path).length).split("/").filter(Boolean);
  let acc = root.path;
  for (const part of rel) { acc = joinPath(acc, part); out.push({ label: part, path: acc }); }
  return out;
}

const ensureExt = (n: string) => (/\.estudio$/i.test(n.trim()) ? n.trim() : `${n.trim()}.estudio`);
const invalid = (n: string) => !n.trim() || /[\\/:*?"<>|]/.test(n) || n.trim().startsWith(".");

type Source = { kind: "folder"; id: string } | { kind: "account"; id: string };
const TITLES = { open: "Abrir desde la nube", save: "Guardar en la nube", import: "Importar desde la nube" } as const;

/**
 * Abrir, guardar o importar con la nube: carpetas sincronizadas de este equipo (iCloud Drive, OneDrive,
 * Dropbox, Google Drive) y cuentas conectadas por OAuth (Google Drive, OneDrive, Dropbox).
 */
export function CloudDialog() {
  const mode = useFile((s) => s.dialog);
  const setDialog = useFile((s) => s.setDialog);
  const docName = useApp((s) => s.doc?.name ?? "Proyecto");
  const readOnly = useApp((s) => !!s.readOnly);
  const [roots, setRoots] = useState<CloudFolder[] | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const accounts = useAccounts();
  const [dir, setDir] = useState("");
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mode) return;
    setRoots(null); setSource(null); setEntries(null); setError(""); setBusy(false);
    setName(`${readOnly ? `${docName} (copia)` : docName}.estudio`);
    void accounts.refresh();
    // En la tablet no hay carpetas sincronizadas: solo la cuenta conectada.
    (androidApp() ? Promise.resolve<CloudFolder[]>([]) : cloudFolders()).then((r) => {
      setRoots(r);
      if (mode !== "import" && r[0]) { setSource({ kind: "folder", id: r[0].id }); setDir(r[0].path); }
    }).catch((e: Error) => { setRoots([]); setError(e.message); });
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sin carpetas locales (o al importar): se abre la primera cuenta conectada.
  useEffect(() => {
    if (!mode || source || roots === null || !accounts.loaded) return;
    if (mode === "import" || roots.length === 0) { const a = accounts.accounts[0]; if (a) setSource({ kind: "account", id: a.id }); }
  }, [mode, source, roots, accounts.loaded, accounts.accounts]);

  // Una cuenta recién conectada se abre sola; una desconectada deja de estar seleccionada.
  useEffect(() => {
    if (source?.kind === "account" && accounts.loaded && !accounts.accounts.some((a) => a.id === source.id)) setSource(null);
  }, [accounts.accounts, accounts.loaded, source]);

  useEffect(() => {
    if (!mode || source?.kind !== "folder" || !dir) return;
    let live = true; setEntries(null); setError("");
    cloudList(dir).then((e) => live && setEntries(e)).catch((e: Error) => { if (live) { setEntries([]); setError(e.message); } });
    return () => { live = false; };
  }, [mode, source, dir]);

  useEffect(() => {
    if (!mode) return;
    boxRef.current?.focus();
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") setDialog(null); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [mode, setDialog]);

  const root = source?.kind === "folder" ? roots?.find((r) => r.id === source.id) ?? null : null;
  const account: Account | null = source?.kind === "account" ? accounts.accounts.find((a) => a.id === source.id) ?? null : null;
  const trail = useMemo(() => (root ? crumbs(root, dir) : []), [root, dir]);
  if (!mode) return null;

  const exists = !!entries?.some((e) => !e.is_dir && e.name.toLowerCase() === ensureExt(name).toLowerCase());
  const doSave = async () => {
    if (invalid(name) || busy) return;
    setBusy(true);
    const ok = await fileActions.saveToCloud(joinPath(dir, ensureExt(name)), exists);
    setBusy(false);
    if (ok) setDialog(null); else cloudList(dir).then(setEntries).catch(() => undefined); // p. ej. apareció un archivo con ese nombre
  };
  const doOpen = async (e: Entry) => { if (busy || e.placeholder) return; setBusy(true); const ok = await fileActions.openPath(e.path); setBusy(false); if (ok) setDialog(null); };
  const up = trail.length > 1 ? trail[trail.length - 2].path : null;
  const showFolders = mode !== "import" && roots && roots.length > 0;
  // Los servicios sin registrar (falta el client ID) no se ofrecen: un botón muerto confunde.
  const available = accounts.providers.filter((p) => p.configured);
  const tablet = androidApp();

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && setDialog(null)}>
      <div className="modal cloud-dialog" role="dialog" aria-modal="true" aria-label={TITLES[mode]} data-testid="cloud-dialog" tabIndex={-1} ref={boxRef}>
        <header className="modal-head">
          <h2>{TITLES[mode]}</h2>
          <button className="icon-btn sm" onClick={() => setDialog(null)} aria-label="Cerrar"><Icon name="x" size={16} /></button>
        </header>
        {roots === null && <p className="empty">Buscando carpetas de nube…</p>}
        {roots && (
          <div className="cloud-body">
            <nav className="cloud-roots" aria-label="Servicios">
              {showFolders && <h3 className="cloud-group">En este equipo</h3>}
              {showFolders && roots.map((r) => (
                <button key={r.id} className={"cloud-root" + (source?.kind === "folder" && source.id === r.id ? " on" : "")} data-testid="cloud-root" data-provider={r.provider}
                  onClick={() => { setSource({ kind: "folder", id: r.id }); setDir(r.path); }}>
                  <Icon name="cloud" size={16} /> <span>{r.label}</span>
                </button>
              ))}
              <h3 className="cloud-group">Cuentas en línea</h3>
              {accounts.accounts.map((a) => (
                <button key={a.id} className={"cloud-root" + (source?.kind === "account" && source.id === a.id ? " on" : "")} data-testid="account-item" data-provider={a.provider}
                  onClick={() => setSource({ kind: "account", id: a.id })} title={a.name}>
                  <Icon name="cloud" size={16} /> <span>{a.name}<small>{accounts.providers.find((p) => p.provider === a.provider)?.label}</small></span>
                </button>
              ))}
              {available.map((p) => (
                <button key={p.provider} className="cloud-root cloud-connect" data-testid={`connect-${p.provider}`} disabled={!!accounts.connecting}
                  title={tablet && p.provider === "gdrive" ? `Elegir tu cuenta de ${p.label}` : `Iniciar sesión en ${p.label} desde tu navegador`}
                  onClick={async () => { const a = await accounts.connect(p.provider); if (a) setSource({ kind: "account", id: a.id }); }}>
                  <span>+ Conectar {p.label}</span>
                </button>
              ))}
              {accounts.loaded && accounts.providers.length > 0 && available.length === 0 && accounts.accounts.length === 0 && (
                <small className="cloud-note" data-testid="accounts-unavailable">{tablet ? "Esta versión no puede conectar Google Drive. Puedes usar Abrir y Guardar como, que muestran Drive si tienes su app." : "Esta versión todavía no puede conectar Google Drive, OneDrive ni Dropbox en línea. Mientras tanto, instala la app de escritorio de tu nube: su carpeta aparecerá en «En este equipo»."}</small>
              )}
              {accounts.error && !account && <small className="cloud-note err" role="alert">{accounts.error}</small>}
              {!tablet && <small className="cloud-note">iCloud Drive: Apple no permite conectarlo directamente; usa su carpeta sincronizada (aparece arriba si está instalada).</small>}
            </nav>
            {accounts.connecting ? (
              <div className="cloud-main"><div className="empty" role="status" data-testid="connecting">
                <p><b>Esperando el inicio de sesión…</b></p>
                <p>{!tablet ? "Termina de iniciar sesión y aceptar los permisos en la ventana del navegador que se abrió." : accounts.connecting === "gdrive" ? "Elige tu cuenta y acepta los permisos en la ventana de Google." : "Inicia sesión y acepta los permisos en el navegador; al terminar, vuelve a Estudio Creativo."} Tu contraseña nunca pasa por esta app.</p>
                <button className="btn" onClick={() => accounts.cancel()} data-testid="connect-cancel">Cancelar</button>
              </div></div>
            ) : account ? (
              <RemoteBrowser account={account} mode={mode} onClose={() => setDialog(null)} />
            ) : root ? (
              <div className="cloud-main">
                <div className="cloud-crumbs" aria-label="Ubicación">
                  <button className="icon-btn sm" disabled={!up} onClick={() => up && setDir(up)} aria-label="Subir un nivel" data-testid="cloud-up">↑</button>
                  {trail.map((c, i) => (
                    <span key={c.path}>{i > 0 && " / "}<button className="link" onClick={() => setDir(c.path)}>{c.label}</button></span>
                  ))}
                </div>
                <ul className="cloud-list" data-testid="cloud-list">
                  {entries === null && <li className="empty">Cargando…</li>}
                  {entries?.length === 0 && !error && <li className="empty">Carpeta vacía{mode === "open" ? ": no hay proyectos .estudio aquí." : "."}</li>}
                  {error && <li className="empty err">{error}</li>}
                  {entries?.map((e) => (
                    <li key={e.path}>
                      <button className={"cloud-entry" + (e.is_dir ? " dir" : "")} data-testid={e.is_dir ? "cloud-dir" : "cloud-file"} data-name={e.name}
                        disabled={!e.is_dir && mode === "save" ? false : !e.is_dir && e.placeholder}
                        title={e.placeholder ? "Aún no se descargó a este equipo: ábrelo una vez desde tu carpeta para descargarlo." : e.name}
                        onClick={() => (e.is_dir ? setDir(e.path) : mode === "open" ? void doOpen(e) : setName(e.name))}>
                        <Icon name={e.is_dir ? "open" : "file"} size={16} />
                        <span className="nm">{e.name}</span>
                        <small>{e.placeholder ? "Sin descargar" : e.stat ? new Date(e.stat.mtime / 1000).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" }) : ""}</small>
                      </button>
                    </li>
                  ))}
                </ul>
                {mode === "save" && (
                  <footer className="cloud-save">
                    <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Nombre del archivo" data-testid="cloud-name"
                      onKeyDown={(e) => e.key === "Enter" && void doSave()} />
                    <button className={"btn primary"} disabled={invalid(name) || busy} onClick={() => void doSave()} data-testid="cloud-save">
                      {exists ? "Reemplazar" : "Guardar aquí"}
                    </button>
                    {exists && <small className="warn">Ya existe un archivo con ese nombre en esta carpeta.</small>}
                  </footer>
                )}
              </div>
            ) : (
              <div className="cloud-main"><div className="empty" data-testid="cloud-none">
                {roots.length === 0 && mode !== "import" && !tablet ? (
                  <>
                    <p><b>No encontramos carpetas de nube en este equipo.</b></p>
                    <p>Instala e inicia sesión en la app de escritorio de iCloud Drive, OneDrive, Dropbox o Google Drive: su carpeta sincronizada aparecerá aquí sola. Mientras tanto puedes usar Abrir y Guardar como con cualquier carpeta.</p>
                  </>
                ) : <p><b>Elige una cuenta o una carpeta.</b></p>}
                {available.length > 0 && <p>También puedes conectar tu cuenta de {available.map((p) => p.label).join(", ")} para explorar sus archivos desde aquí, sin instalar nada más.</p>}
                {(error || accounts.error) && <p className="err" role="alert">{accounts.error || error}</p>}
              </div></div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
