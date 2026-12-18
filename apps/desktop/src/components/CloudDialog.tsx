import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../store";
import { fileActions, useFile } from "../fileStore";
import { cloudFolders, cloudList, joinPath, type CloudFolder, type Entry } from "../fileio";
import { Icon } from "./Icon";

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

/** Abrir o guardar un proyecto dentro de las carpetas de iCloud Drive, OneDrive, Dropbox y Google Drive de este equipo. */
export function CloudDialog() {
  const mode = useFile((s) => s.dialog);
  const setDialog = useFile((s) => s.setDialog);
  const docName = useApp((s) => s.doc?.name ?? "Proyecto");
  const readOnly = useApp((s) => !!s.readOnly);
  const [roots, setRoots] = useState<CloudFolder[] | null>(null);
  const [root, setRoot] = useState<CloudFolder | null>(null);
  const [dir, setDir] = useState("");
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mode) return;
    setRoots(null); setRoot(null); setEntries(null); setError(""); setBusy(false);
    setName(`${readOnly ? `${docName} (copia)` : docName}.estudio`);
    cloudFolders().then((r) => { setRoots(r); if (r[0]) { setRoot(r[0]); setDir(r[0].path); } }).catch((e: Error) => { setRoots([]); setError(e.message); });
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!mode || !root) return;
    let live = true; setEntries(null); setError("");
    cloudList(dir).then((e) => live && setEntries(e)).catch((e: Error) => { if (live) { setEntries([]); setError(e.message); } });
    return () => { live = false; };
  }, [mode, root, dir]);

  useEffect(() => {
    if (!mode) return;
    boxRef.current?.focus();
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") setDialog(null); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [mode, setDialog]);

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

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && setDialog(null)}>
      <div className="modal cloud-dialog" role="dialog" aria-modal="true" aria-label={mode === "open" ? "Abrir desde la nube" : "Guardar en la nube"} data-testid="cloud-dialog" tabIndex={-1} ref={boxRef}>
        <header className="modal-head">
          <h2>{mode === "open" ? "Abrir desde la nube" : "Guardar en la nube"}</h2>
          <button className="icon-btn sm" onClick={() => setDialog(null)} aria-label="Cerrar"><Icon name="x" size={16} /></button>
        </header>
        {roots === null && <p className="empty">Buscando carpetas de nube…</p>}
        {roots && roots.length === 0 && (
          <div className="empty" data-testid="cloud-none">
            <p><b>No encontramos carpetas de nube en este equipo.</b></p>
            <p>Instala e inicia sesión en la app de escritorio de iCloud Drive, OneDrive, Dropbox o Google Drive: su carpeta sincronizada aparecerá aquí sola. Mientras tanto puedes usar Abrir y Guardar como con cualquier carpeta.</p>
            {error && <p className="err">{error}</p>}
          </div>
        )}
        {roots && roots.length > 0 && (
          <div className="cloud-body">
            <nav className="cloud-roots" aria-label="Servicios">
              {roots.map((r) => (
                <button key={r.id} className={"cloud-root" + (root?.id === r.id ? " on" : "")} data-testid="cloud-root" data-provider={r.provider}
                  onClick={() => { setRoot(r); setDir(r.path); }}>
                  <Icon name="cloud" size={16} /> <span>{r.label}</span>
                </button>
              ))}
            </nav>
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
          </div>
        )}
      </div>
    </div>
  );
}
