import { create } from "zustand";
import { mergeReview, openProject, reviewNews, uid } from "@estudio/document";
import { buildProjectFile } from "./project";
import { useApp } from "./store";
import { fileName, isContentUri, saveFile, writeContentUri } from "./platform";
import { withTask } from "./busy";
import {
  desktopFiles, joinPath, projectRead, projectStat, projectWrite, sameStat, splitPath,
  type Expect, type Stat,
} from "./fileio";
import { remoteRead, remoteStat, remoteWrite, type RemoteEntry, type RemoteExpect, type Account } from "./remoteio";
import { importIntoApp } from "./importFile";
import { versionOnSave } from "./versions/auto";

/**
 * Dónde está guardado el proyecto abierto cuando vive en el disco (o en una carpeta de nube) de la
 * app de escritorio, y qué hacer si ese archivo cambió por fuera. Es estado de interfaz: no entra
 * en el documento ni en el historial. En el navegador `ref` nunca se llena y Guardar descarga el archivo.
 */
/** Una tipografía cuya licencia no permite viajar con el archivo: se avisa una vez. */
const told = new Set<string>();
function noteFonts(restricted: string[]) {
  const fresh = restricted.filter((f) => !told.has(f));
  if (!fresh.length) return;
  fresh.forEach((f) => told.add(f));
  useApp.getState().toast(`${fresh.map((f) => `«${f}»`).join(", ")} no va dentro del archivo porque su licencia no lo permite: en otro equipo sin esa fuente se verá distinta.`, "info");
}

export interface RemoteRef {
  account: string;
  accountName: string;
  provider: string;
  /** Id del archivo en la nube (vacío si todavía no existe) y de su carpeta (`null` = raíz). */
  id: string;
  parent: string | null;
  name: string;
  /** Última revisión conocida: si cambia en la nube, el archivo cambió por fuera. */
  rev: string;
}
/** `path` es la ruta local o, para archivos de una cuenta de nube, un texto para mostrar (`remote` tiene los datos reales). */
export interface FileRef { path: string; sig: Stat; remote?: RemoteRef }
export interface Conflict { kind: "changed" | "missing"; path: string; remote?: RemoteRef }

interface FileState {
  ref: FileRef | null;
  conflict: Conflict | null;
  /** El archivo abierto cambió o desapareció en el disco desde que se abrió/guardó. */
  disk: "changed" | "missing" | null;
  /** Diálogo de carpetas de nube. */
  dialog: "open" | "save" | "import" | null;
  setDialog(d: FileState["dialog"]): void;
}

export const useFile = create<FileState>((set) => ({
  ref: null, conflict: null, disk: null, dialog: null,
  setDialog: (dialog) => set({ dialog }),
}));

// Un proyecto distinto (nuevo, reciente, otro archivo) nunca hereda la ubicación del anterior.
let lastDocId: string | null = null;
useApp.subscribe((s) => {
  const id = s.doc?.id ?? null;
  if (id !== lastDocId) { lastDocId = id; useFile.setState({ ref: null, conflict: null, disk: null }); }
});

const toast = (m: string, kind: "info" | "error" = "info") => useApp.getState().toast(m, kind);
const set = useFile.setState;

/** Error de una cuenta de nube. Si la sesión caducó, dice dónde reconectar y que no se perdió nada. */
const remoteError = (e: unknown, fallback: string) => {
  const err = e as Error & { reauth?: boolean };
  toast(err.reauth
    ? "La sesión de tu cuenta de nube caducó. Tu proyecto sigue abierto: ve a Nube → Abrir desde la nube, elige la cuenta, pulsa «Volver a conectar» y guarda de nuevo."
    : err.message || fallback, "error");
};

/** Elige dónde guardar con el diálogo del sistema (que también concede permiso sobre esa ruta). */
async function pickSavePath(defaultPath: string): Promise<string | null> {
  const { save } = await import("@tauri-apps/plugin-dialog");
  return save({ defaultPath, filters: [{ name: "Proyecto de Estudio", extensions: ["estudio"] }] });
}

/**
 * Antes de escribir encima de un archivo que cambió, trae los comentarios que tenga: reemplazar el diseño no debe
 * borrar lo que otra persona comentó en esa versión.
 */
async function keepReview(read: () => Promise<Uint8Array>) {
  try {
    const other = (await openProject(await read())).doc;
    const app = useApp.getState();
    if (!app.doc || other.id !== app.doc.id || !reviewNews(app.doc.review, other.review)) return;
    app.annotate((d) => ({ ...d, review: mergeReview(d.review, other.review)! }));
  } catch { /* el archivo de antes no se puede leer: se escribe lo actual */ }
}

/** Escribe el proyecto en `path`. `true` si quedó guardado; `false` si hubo conflicto o error (ya avisado). */
const writeTo = (path: string, expect: Expect, opts: { copy?: boolean } = {}) => withTask("un archivo que se está guardando", () => writeFileNow(path, expect, opts));
async function writeFileNow(path: string, expect: Expect, opts: { copy?: boolean }): Promise<boolean> {
  const st = useApp.getState(); const cur = st.doc; if (!cur) return false;
  const d = opts.copy ? { ...cur, id: uid("doc"), name: `${cur.name} (copia)` } : cur;
  try {
    const built = await buildProjectFile(d);
    noteFonts(built.restrictedFonts);
    const bytes = new Uint8Array(await built.blob.arrayBuffer());
    const out = isContentUri(path) ? await writeContent(path, bytes, d.name) : await projectWrite(path, bytes, expect);
    if (out.status === "conflict") { set({ conflict: { kind: out.current ? "changed" : "missing", path } }); return false; }
    if (!opts.copy) { set({ ref: { path, sig: out.stat }, conflict: null, disk: null }); await useApp.getState().flush(); versionOnSave(); }
    const left = built.skippedMedia.length;
    toast(opts.copy ? "Copia guardada (puede perder datos que esta versión no entiende)"
      : left ? `Proyecto guardado; ${left} medio${left > 1 ? "s" : ""} no se incluyó (límite 1 GB o archivo no disponible): reconéctalo al abrir`
      : "Proyecto guardado", left ? "error" : "info");
    return true;
  } catch (e) { toast((e as Error).message || "No se pudo guardar el archivo.", "error"); return false; }
}

/** Marca de un guardado en curso: si la app se cierra a la mitad, al volver se avisa. */
const PENDING = "estudio.escritura";

/**
 * Android: Rust escribe encima, comprueba leyendo y restaura lo anterior si falla (content.rs). Antes se pone al
 * día la copia de la app, que es la que queda si todo lo demás se corta.
 */
async function writeContent(uri: string, bytes: Uint8Array, name: string): Promise<{ status: "ok"; stat: Stat }> {
  await useApp.getState().flush();
  localStorage.setItem(PENDING, name);
  try { await writeContentUri(uri, bytes); }
  finally { localStorage.removeItem(PENDING); }
  return { status: "ok", stat: { mtime: 0, size: bytes.length } };
}

/** Al arrancar: ¿quedó un guardado a medias? */
export function warnInterruptedSave() {
  const name = localStorage.getItem(PENDING);
  if (name === null) return;
  localStorage.removeItem(PENDING);
  toast(`El último guardado de «${name}» se interrumpió y ese archivo puede estar incompleto. Ábrelo desde Recientes y guárdalo de nuevo.`, "error");
}

const PROVIDER_LABEL: Record<string, string> = { gdrive: "Google Drive", onedrive: "OneDrive", dropbox: "Dropbox" };
const remoteLabel = (r: Pick<RemoteRef, "provider" | "name">) => `${PROVIDER_LABEL[r.provider] ?? r.provider} · ${r.name}`;
const stripExt = (n: string) => n.replace(/\.estudio$/i, "");

type RemoteTarget = Omit<RemoteRef, "rev" | "id"> & { id?: string };

/** Guarda el proyecto en una cuenta de nube. `true` si quedó guardado; `false` si hubo conflicto o error (ya avisado). */
const writeRemote = (t: RemoteTarget, expect: RemoteExpect, opts: { copy?: boolean } = {}) => withTask("un guardado en la nube", () => writeRemoteNow(t, expect, opts));
async function writeRemoteNow(t: RemoteTarget, expect: RemoteExpect, opts: { copy?: boolean }): Promise<boolean> {
  const st = useApp.getState(); const cur = st.doc; if (!cur) return false;
  const d = opts.copy ? { ...cur, id: uid("doc"), name: `${cur.name} (copia)` } : cur;
  try {
    const built = await buildProjectFile(d);
    noteFonts(built.restrictedFonts);
    const bytes = new Uint8Array(await built.blob.arrayBuffer());
    const out = await remoteWrite(t.account, { parent: t.parent, name: t.name, id: t.id }, expect, bytes);
    if (out.status === "conflict") {
      set({ conflict: { kind: out.current ? "changed" : "missing", path: remoteLabel(t), remote: { ...t, id: t.id ?? "", rev: out.current ?? "" } } });
      return false;
    }
    if (!opts.copy) {
      const remote: RemoteRef = { ...t, id: out.id, rev: out.rev };
      set({ ref: { path: remoteLabel(t), sig: { mtime: 0, size: bytes.length }, remote }, conflict: null, disk: null });
      await useApp.getState().flush();
      versionOnSave();
    }
    const left = built.skippedMedia.length;
    toast(left ? `Proyecto guardado en ${PROVIDER_LABEL[t.provider]}; ${left} medio${left > 1 ? "s" : ""} no se incluyó (límite 1 GB o archivo no disponible)`
      : opts.copy ? `Copia guardada en ${PROVIDER_LABEL[t.provider]}` : `Proyecto guardado en ${PROVIDER_LABEL[t.provider]}`, left ? "error" : "info");
    return true;
  } catch (e) { remoteError(e, "No se pudo guardar en la nube."); return false; }
}

const targetOf = (r: RemoteRef): RemoteTarget => ({ account: r.account, accountName: r.accountName, provider: r.provider, id: r.id || undefined, parent: r.parent, name: r.name });

export const fileActions = {
  /** Guardar: en su sitio si ya tiene archivo; si no, pregunta dónde (Guardar como). */
  async save() {
    const { ref } = useFile.getState(); const app = useApp.getState();
    if (!app.doc) return;
    if (desktopFiles() && ref?.remote && !app.readOnly) { await writeRemote(targetOf(ref.remote), { kind: "same", rev: ref.remote.rev }); return; }
    // El permiso de Android sobre un archivo puede caducar (p. ej. tras reiniciar la app): entonces se pregunta otra vez.
    if (desktopFiles() && ref && !app.readOnly) {
      const saved = await writeTo(ref.path, { kind: "same", sig: ref.sig });
      if (saved || !isContentUri(ref.path)) return;
    }
    await fileActions.saveAs();
  },

  /** Guardar como: diálogo del sistema (navegador: descarga). Un proyecto de versión más nueva solo guarda copia. */
  async saveAs(suggestedName?: string) {
    const app = useApp.getState(); const cur = app.doc; if (!cur) return;
    const copy = !!app.readOnly;
    const name = suggestedName ?? `${copy ? `${cur.name} (copia)` : cur.name}.estudio`;
    if (!desktopFiles()) {
      try {
        const d = copy ? { ...cur, id: uid("doc"), name: `${cur.name} (copia)` } : cur;
        const built = await buildProjectFile(d);
        noteFonts(built.restrictedFonts);
        if (await saveFile({ blob: built.blob, defaultName: name, filterName: "Proyecto de Estudio", extensions: ["estudio"] })) {
          if (!copy) { await useApp.getState().flush(); versionOnSave(); }
          const left = built.skippedMedia.length;
          toast(copy ? "Copia guardada (puede perder datos que esta versión no entiende)"
            : left ? `Proyecto guardado; ${left} medio${left > 1 ? "s" : ""} no se incluyó (límite 1 GB o archivo no disponible): reconéctalo al abrir`
            : "Proyecto guardado", left ? "error" : "info");
        }
      } catch { toast("No se pudo guardar el archivo.", "error"); }
      return;
    }
    const prev = useFile.getState().ref?.path;
    const dir = prev && !isContentUri(prev) ? splitPath(prev).dir : "";
    const path = await pickSavePath(dir ? joinPath(dir, name) : name);
    if (path) await writeTo(path, { kind: "force" }, { copy }); // el diálogo ya confirmó el reemplazo
  },

  /** Guardar dentro de una carpeta de nube (diálogo propio). `replace`: la persona confirmó reemplazar. */
  async saveToCloud(path: string, replace: boolean): Promise<boolean> {
    return writeTo(path, replace ? { kind: "force" } : { kind: "absent" }, { copy: !!useApp.getState().readOnly });
  },

  /** Guardar dentro de una carpeta de una cuenta de nube. `existingId`: la persona confirmó reemplazar ese archivo. */
  async saveToRemote(account: Account, parent: string | null, name: string, existingId?: string): Promise<boolean> {
    const t: RemoteTarget = { account: account.id, accountName: account.name, provider: account.provider, parent, name, id: existingId };
    return writeRemote(t, existingId ? { kind: "force" } : { kind: "absent" }, { copy: !!useApp.getState().readOnly });
  },

  /** Abre un proyecto de una cuenta de nube y recuerda dónde está. */
  async openRemote(account: Account, entry: Pick<RemoteEntry, "id" | "name">, parent: string | null): Promise<boolean> {
    try {
      const meta = await remoteStat(account.id, entry.id); // antes de bajar: si cambia entre medio, al guardar se detecta
      if (!meta) throw new Error("El archivo ya no existe en la nube.");
      const bytes = await remoteRead(account.id, entry.id);
      await useApp.getState().openProjectBytes(bytes);
      const remote: RemoteRef = { account: account.id, accountName: account.name, provider: account.provider, id: entry.id, parent, name: entry.name, rev: meta.rev };
      set({ ref: { path: remoteLabel(remote), sig: { mtime: 0, size: meta.size }, remote }, conflict: null, disk: null, dialog: null });
      return true;
    } catch (e) { remoteError(e, "No se pudo abrir el archivo de la nube."); return false; }
  },

  /** Baja un archivo de una cuenta de nube y lo importa al proyecto abierto (capa, medio, SVG…). */
  async importRemote(account: Account, entry: Pick<RemoteEntry, "id" | "name">): Promise<boolean> {
    try {
      const bytes = await remoteRead(account.id, entry.id);
      const file = new File([bytes as BlobPart], entry.name);
      await importIntoApp(file);
      set({ dialog: null });
      return true;
    } catch (e) { remoteError(e, "No se pudo importar el archivo."); return false; }
  },

  /** Vuelve a abrir el archivo actual desde su ubicación (disco o nube). */
  async reload() {
    const { ref } = useFile.getState(); if (!ref) return;
    if (ref.remote) await fileActions.openRemote({ id: ref.remote.account, name: ref.remote.accountName, provider: ref.remote.provider as Account["provider"] }, { id: ref.remote.id, name: ref.remote.name }, ref.remote.parent);
    else await fileActions.openPath(ref.path);
  },

  /** Abre un proyecto por ruta (carpeta de nube, doble clic del sistema o Abrir) y recuerda su ubicación. */
  async openPath(path: string): Promise<boolean> {
    try {
      if (isContentUri(path)) {
        // Android: el selector solo presta permiso de lectura, así que no se recuerda el archivo y
        // el primer Guardar pregunta dónde.
        const { readFile } = await import("@tauri-apps/plugin-fs");
        await useApp.getState().openProjectBytes(await readFile(path));
        set({ ref: null, conflict: null, disk: null, dialog: null });
        return true;
      }
      const sig = await projectStat(path);
      if (!sig) throw new Error("El archivo ya no existe.");
      const bytes = await projectRead(path);
      await useApp.getState().openProjectBytes(bytes);
      set({ ref: { path, sig }, conflict: null, disk: null, dialog: null });
      return true;
    } catch (e) { toast((e as Error).message || "No se pudo abrir el archivo.", "error"); return false; }
  },

  /** ¿Cambió el archivo abierto mientras trabajábamos? Se llama al volver a la ventana. */
  async checkDisk() {
    const { ref } = useFile.getState();
    if (!ref || useApp.getState().readOnly || isContentUri(ref.path)) return;
    try {
      if (ref.remote) {
        const m = await remoteStat(ref.remote.account, ref.remote.id);
        const disk = m === null ? "missing" : m.rev === ref.remote.rev ? null : "changed";
        if (useFile.getState().ref === ref) set({ disk });
        return;
      }
      const now = await projectStat(ref.path);
      const disk = now === null ? "missing" : sameStat(now, ref.sig) ? null : "changed";
      if (useFile.getState().ref === ref) set({ disk });
    } catch { /* ruta ya no autorizada u otro error: se dirá al guardar */ }
  },

  dismissDisk() { set({ disk: null }); },

  async resolveConflict(choice: "overwrite" | "copy" | "reload" | "cancel") {
    const c = useFile.getState().conflict; if (!c) return;
    if (choice === "cancel") { set({ conflict: null }); return; }
    set({ conflict: null });
    if (c.remote) {
      const t = targetOf(c.remote);
      const remoteId = c.remote.id, account = c.remote.account;
      if (choice === "overwrite" && c.kind !== "missing" && remoteId) await keepReview(() => remoteRead(account, remoteId));
      if (choice === "overwrite") await writeRemote(c.kind === "missing" ? { ...t, id: undefined } : t, { kind: "force" });
      else if (choice === "reload") await fileActions.reload();
      else await writeRemote({ ...t, id: undefined, name: `${stripExt(c.remote.name)} (copia en conflicto).estudio` }, { kind: "absent" });
      return;
    }
    if (choice === "overwrite") {
      if (c.kind !== "missing" && !isContentUri(c.path)) await keepReview(() => projectRead(c.path));
      await writeTo(c.path, { kind: "force" });
    }
    else if (choice === "reload") await fileActions.openPath(c.path);
    else {
      const { dir } = splitPath(c.path); const cur = useApp.getState().doc;
      const path = await pickSavePath(joinPath(dir, `${cur?.name ?? "Proyecto"} (copia en conflicto).estudio`));
      if (path) await writeTo(path, { kind: "force" });
      else set({ conflict: c }); // canceló el diálogo: sigue pendiente la decisión
    }
  },
};
