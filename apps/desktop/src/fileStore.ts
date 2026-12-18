import { create } from "zustand";
import { uid } from "@estudio/document";
import { buildProjectFile } from "./project";
import { useApp } from "./store";
import { saveFile } from "./platform";
import {
  desktopFiles, joinPath, projectRead, projectStat, projectWrite, sameStat, splitPath,
  type Expect, type Stat,
} from "./fileio";

/**
 * Dónde está guardado el proyecto abierto cuando vive en el disco (o en una carpeta de nube) de la
 * app de escritorio, y qué hacer si ese archivo cambió por fuera. Es estado de interfaz: no entra
 * en el documento ni en el historial. En el navegador `ref` nunca se llena y Guardar descarga el archivo.
 */
export interface FileRef { path: string; sig: Stat }
export interface Conflict { kind: "changed" | "missing"; path: string }

interface FileState {
  ref: FileRef | null;
  conflict: Conflict | null;
  /** El archivo abierto cambió o desapareció en el disco desde que se abrió/guardó. */
  disk: "changed" | "missing" | null;
  /** Diálogo de carpetas de nube. */
  dialog: "open" | "save" | null;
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

/** Elige dónde guardar con el diálogo del sistema (que también concede permiso sobre esa ruta). */
async function pickSavePath(defaultPath: string): Promise<string | null> {
  const { save } = await import("@tauri-apps/plugin-dialog");
  return save({ defaultPath, filters: [{ name: "Proyecto de Estudio", extensions: ["estudio"] }] });
}

/** Escribe el proyecto en `path`. `true` si quedó guardado; `false` si hubo conflicto o error (ya avisado). */
async function writeTo(path: string, expect: Expect, opts: { copy?: boolean } = {}): Promise<boolean> {
  const st = useApp.getState(); const cur = st.doc; if (!cur) return false;
  const d = opts.copy ? { ...cur, id: uid("doc"), name: `${cur.name} (copia)` } : cur;
  try {
    const built = await buildProjectFile(d);
    const out = await projectWrite(path, new Uint8Array(await built.blob.arrayBuffer()), expect);
    if (out.status === "conflict") { set({ conflict: { kind: out.current ? "changed" : "missing", path } }); return false; }
    if (!opts.copy) { set({ ref: { path, sig: out.stat }, conflict: null, disk: null }); await useApp.getState().flush(); }
    const left = built.skippedMedia.length;
    toast(opts.copy ? "Copia guardada (puede perder datos que esta versión no entiende)"
      : left ? `Proyecto guardado; ${left} medio${left > 1 ? "s" : ""} no se incluyó (límite 1 GB o archivo no disponible): reconéctalo al abrir`
      : "Proyecto guardado", left ? "error" : "info");
    return true;
  } catch (e) { toast((e as Error).message || "No se pudo guardar el archivo.", "error"); return false; }
}

export const fileActions = {
  /** Guardar: en su sitio si ya tiene archivo; si no, pregunta dónde (Guardar como). */
  async save() {
    const { ref } = useFile.getState(); const app = useApp.getState();
    if (!app.doc) return;
    if (desktopFiles() && ref && !app.readOnly) { await writeTo(ref.path, { kind: "same", sig: ref.sig }); return; }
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
        if (await saveFile({ blob: built.blob, defaultName: name, filterName: "Proyecto de Estudio", extensions: ["estudio"] })) {
          if (!copy) await useApp.getState().flush();
          const left = built.skippedMedia.length;
          toast(copy ? "Copia guardada (puede perder datos que esta versión no entiende)"
            : left ? `Proyecto guardado; ${left} medio${left > 1 ? "s" : ""} no se incluyó (límite 1 GB o archivo no disponible): reconéctalo al abrir`
            : "Proyecto guardado", left ? "error" : "info");
        }
      } catch { toast("No se pudo guardar el archivo.", "error"); }
      return;
    }
    const dir = useFile.getState().ref ? splitPath(useFile.getState().ref!.path).dir : "";
    const path = await pickSavePath(dir ? joinPath(dir, name) : name);
    if (path) await writeTo(path, { kind: "force" }, { copy }); // el diálogo ya confirmó el reemplazo
  },

  /** Guardar dentro de una carpeta de nube (diálogo propio). `replace`: la persona confirmó reemplazar. */
  async saveToCloud(path: string, replace: boolean): Promise<boolean> {
    return writeTo(path, replace ? { kind: "force" } : { kind: "absent" }, { copy: !!useApp.getState().readOnly });
  },

  /** Abre un proyecto por ruta (carpeta de nube, doble clic del sistema o Abrir) y recuerda su ubicación. */
  async openPath(path: string): Promise<boolean> {
    try {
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
    if (!ref || useApp.getState().readOnly) return;
    try {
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
    if (choice === "overwrite") await writeTo(c.path, { kind: "force" });
    else if (choice === "reload") await fileActions.openPath(c.path);
    else {
      const { dir } = splitPath(c.path); const cur = useApp.getState().doc;
      const path = await pickSavePath(joinPath(dir, `${cur?.name ?? "Proyecto"} (copia en conflicto).estudio`));
      if (path) await writeTo(path, { kind: "force" });
      else set({ conflict: c }); // canceló el diálogo: sigue pendiente la decisión
    }
  },
};
