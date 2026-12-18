import { useCallback, useEffect, useRef } from "react";
import { uid } from "@estudio/document";
import { buildProjectFile } from "./project";
import { useApp, type ToolId } from "./store";
import { TopBar } from "./components/TopBar";
import { Home } from "./components/Home";
import { PhotoWorkspace } from "./workspaces/PhotoWorkspace";
import { VectorWorkspace } from "./workspaces/VectorWorkspace";
import { RevealWorkspace } from "./workspaces/RevealWorkspace";
import { UiWorkspace } from "./workspaces/UiWorkspace";
import { exportSelectedFrame, importImageInto } from "./uiActions";
import { importSvgFile } from "./vectorActions";
import { VideoWorkspace } from "./video/VideoWorkspace";
import { BrandWorkspace } from "./workspaces/BrandWorkspace";
import { MotionWorkspace } from "./workspaces/MotionWorkspace";
import { exportBlob } from "./render";
import { pickFiles, saveFile } from "./platform";
import { clearSelection } from "./components/OptionsBar";
import { hasNativeMenu, initDesktop } from "./desktop";

const isSvg = (f: File) => /\.svg$/i.test(f.name) || f.type === "image/svg+xml";
const KEYS: Record<string, ToolId> = { v: "move", m: "marquee", b: "brush", e: "eraser", t: "text", u: "shape", c: "crop", z: "zoom", h: "hand" };

export default function App() {
  const { screen, workspace, theme, doc, toasts, readOnly } = useApp();
  const dropRef = useRef<HTMLDivElement>(null);

  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const tool = useApp((s) => s.wsUi[s.workspace].tool);
  const mode = screen === "editor" && doc ? workspace : "home";
  // Los avisos pertenecen a la vista y acción activas: al cambiar de espacio, pantalla o herramienta se descartan.
  useEffect(() => { useApp.setState({ toasts: [] }); }, [mode, tool]);

  const onOpen = useCallback(async () => {
    const files = await pickFiles(".estudio,image/*");
    if (files[0]) { if (isSvg(files[0])) await importSvgFile(files[0]); else await useApp.getState().openFile(files[0]); }
  }, []);

  const onSave = useCallback(async () => {
    const st = useApp.getState(); const cur = st.doc; if (!cur) return;
    // Un proyecto de versión más nueva nunca se guarda encima: solo se permite una copia nueva.
    const copy = !!st.readOnly;
    const d = copy ? { ...cur, id: uid("doc"), name: `${cur.name} (copia)` } : cur;
    try {
      const built = await buildProjectFile(d);
      if (await saveFile({ blob: built.blob, defaultName: `${d.name}.estudio`, filterName: "Proyecto de Estudio", extensions: ["estudio"] })) {
        if (!copy) await useApp.getState().flush();
        const left = built.skippedMedia.length;
        useApp.getState().toast(copy ? "Copia guardada (puede perder datos que esta versión no entiende)" : left ? `Proyecto guardado; ${left} medio${left > 1 ? "s" : ""} no se incluyó (límite 1 GB o archivo no disponible): reconéctalo al abrir` : "Proyecto guardado", left ? "error" : "info");
      }
    } catch { useApp.getState().toast("No se pudo guardar el archivo.", "error"); }
  }, []);

  const onExport = useCallback(async (t: "png" | "jpg") => {
    const d = useApp.getState().doc; if (!d) return;
    if (useApp.getState().workspace === "ui" && d.ui) { await exportSelectedFrame(t); return; }
    try {
      const blob = await exportBlob(d, t === "png" ? "image/png" : "image/jpeg");
      if (await saveFile({ blob, defaultName: `${d.name}.${t}`, filterName: t.toUpperCase(), extensions: [t] })) useApp.getState().toast(`Exportado como ${t.toUpperCase()}`);
    } catch { useApp.getState().toast("No se pudo exportar.", "error"); }
  }, []);

  useEffect(() => {
    let off = () => {}; let cancelled = false;
    void initDesktop({
      newProject: () => useApp.getState().goHome(), open: () => void onOpen(), save: () => void onSave(),
      undo: () => useApp.getState().undo(), redo: () => useApp.getState().redo(),
      openFile: (f) => useApp.getState().openFile(f), fail: (m) => useApp.getState().toast(m, "error"),
    }).then((o) => { if (cancelled) o(); else off = o; });
    return () => { cancelled = true; off(); };
  }, [onOpen, onSave]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; if (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      const st = useApp.getState(); const mod = e.metaKey || e.ctrlKey; const k = e.key.toLowerCase();
      if (mod && k === "z") { e.preventDefault(); e.shiftKey ? st.redo() : st.undo(); return; }
      if (mod && k === "y") { e.preventDefault(); st.redo(); return; }
      if (mod && k === "s" && !hasNativeMenu()) { e.preventDefault(); void onSave(); return; }
      if (mod && k === "o" && !hasNativeMenu()) { e.preventDefault(); void onOpen(); return; }
      if (mod && k === "j") { e.preventDefault(); st.duplicateActive(); return; }
      if (mod && k === "a" && st.doc) { e.preventDefault(); st.setSelection({ x: 0, y: 0, width: st.doc.width, height: st.doc.height }); return; }
      if (mod && k === "d") { e.preventDefault(); st.setSelection(null); return; }
      if (mod || st.screen !== "editor" || st.workspace !== "foto") return;
      if ((e.key === "Delete" || e.key === "Backspace") && st.selection && st.activeLayerId) { e.preventDefault(); clearSelection(st.commit, st.selection, st.activeLayerId); return; }
      if ((e.key === "Delete" || e.key === "Backspace") && st.activeLayerId) { e.preventDefault(); st.deleteActive(); return; }
      if (k === "x") { st.swapColors(); return; }
      if (e.key === "[" || e.key === "]") { const key = st.wsUi.foto.tool === "eraser" ? "eraserSize" : "brushSize"; const v = st.options[key]; st.setOptions({ [key]: Math.max(1, Math.round(v * (e.key === "]" ? 1.2 : 1 / 1.2))) } as any); return; }
      if (KEYS[k]) st.setTool(KEYS[k]);
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [onSave, onOpen]);

  useEffect(() => {
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); };
    const drop = async (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return; e.preventDefault();
      const st = useApp.getState();
      for (const f of Array.from(e.dataTransfer.files)) {
        if (st.workspace === "ui" && st.doc?.ui && st.screen === "editor" && f.type.startsWith("image/") && !isSvg(f)) await importImageInto(f, null);
        else if (isSvg(f) && (st.workspace === "vector" || !st.doc)) await importSvgFile(f);
        else if (st.doc && st.screen === "editor" && f.type.startsWith("image/")) await st.importImage(f); else await st.openFile(f);
      }
    };
    window.addEventListener("dragover", over); window.addEventListener("drop", drop);
    return () => { window.removeEventListener("dragover", over); window.removeEventListener("drop", drop); };
  }, []);

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { void useApp.getState().flush(); void e; };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, []);

  const editor = screen === "editor" && doc;
  return (
    <div className="app" ref={dropRef} data-workspace={mode}>
      <TopBar onOpen={onOpen} onSave={onSave} onExport={onExport} />
      {doc && readOnly && screen === "editor" && (
        <div className="readonly-banner" role="alert" data-testid="readonly-banner">
          <b>Solo lectura</b>
          <span>Este proyecto es de una versión más nueva de la app (formato {readOnly.fileVersion}). Puedes verlo, pero no se editará ni se guardará encima: actualiza la app para trabajar en él.</span>
          <button className="btn sm" onClick={() => void onSave()} data-testid="save-copy">Guardar copia</button>
        </div>
      )}
      {editor && workspace === "foto" && <PhotoWorkspace />}
      {editor && workspace === "marca" && <BrandWorkspace />}
      {editor && workspace === "vector" && <VectorWorkspace />}
      {editor && workspace === "revelado" && <RevealWorkspace />}
      {editor && workspace === "video" && <VideoWorkspace />}
      {editor && workspace === "motion" && <MotionWorkspace />}
      {editor && workspace === "ui" && <UiWorkspace />}
      {!editor && <Home onOpen={onOpen} />}
      {editor && workspace === "foto" && (
        <button className="fab" title="Importar imagen como capa" onClick={async () => { const f = await pickFiles("image/*", true); for (const x of f) await useApp.getState().importImage(x); }}>＋ Imagen</button>
      )}
      <div className="toasts">{toasts.map((t) => <div key={t.id} role="status" className={"toast " + t.kind} onClick={() => useApp.setState({ toasts: useApp.getState().toasts.filter((x) => x.id !== t.id) })}>{t.text}</div>)}</div>
    </div>
  );
}
