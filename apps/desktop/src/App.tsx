import { ReviewPanel } from "./review/ReviewPanel";
import { ProjectsDialog } from "./projects/ProjectsDialog";
import { ProjectInfoDialog } from "./projects/ProjectInfoDialog";
import { ScreenRec } from "./screenrec/ScreenRec";
import { LibraryDialog } from "./components/LibraryDialog";
import { DeckTemplateDialog } from "./content/DeckTemplateDialog";
import { FigmaDialog } from "./components/FigmaDialog";
import { PsdDialog } from "./components/PsdDialog";
import { HistoryDialog } from "./versions/HistoryDialog";
import { RecordVoice } from "./video/recorder/RecordVoice";
import { startVersions } from "./versions/auto";
import { StatusCapsule } from "./components/StatusCapsule";
import { toggleQuickMask } from "./quickMask";
import { redoTransformStep, undoTransformStep, useTransform } from "./transformOps";
import { onPasteEvent } from "./clipboardOps";
import { Reminders } from "./content/Reminders";
import { useCallback, useEffect, useRef, type CSSProperties } from "react";
import { joinFromUrl, useSession } from "./multiwin/session";
import { startXfer } from "./multiwin/xfer";
import { DrawMode } from "./draw/DrawMode";
import { DrawWorkspace } from "./draw/DrawWorkspace";
import { isRaster } from "./workspaces";
import { useDraw } from "./draw/drawStore";
import { PadSurface } from "./pen/PadSurface";
import { PenNetDialog } from "./pen/PenNetDialog";
import { usePen } from "./pen/penStore";
import { useApp, type ToolId } from "./store";
import { Recovery } from "./recovery/Recovery";
import { startSessionRecovery } from "./recovery/session";
import { TopBar } from "./components/TopBar";
import { DocTabs } from "./components/DocTabs";
import { RecordingPill } from "./components/RecordingPill";
import { Home } from "./components/Home";
import { NewProjectDialog } from "./components/NewProjectDialog";
import { useNewProject } from "./components/newProject/store";
import { PhotoWorkspace } from "./workspaces/PhotoWorkspace";
import { VectorWorkspace } from "./workspaces/VectorWorkspace";
import { RevealWorkspace } from "./workspaces/RevealWorkspace";
import { UiWorkspace } from "./workspaces/UiWorkspace";
import { exportSelectedFrame } from "./uiActions";
import { importIntoApp } from "./importFile";
import { importSvgFile, importEpsFile } from "./vectorActions";
import { VideoWorkspace } from "./video/VideoWorkspace";
import { BrandWorkspace } from "./workspaces/BrandWorkspace";
import { ContentWorkspace } from "./content/ContentWorkspace";
import { MotionWorkspace } from "./workspaces/MotionWorkspace";
import { exportBitmap, exportBlob, createCanvas } from "./render";
import { proofCanvas } from "./colorMode";
import { startLinkWatcher } from "./linkOps";
import { iccReady, iccRgbaToCmyk, restoreIcc, useIcc } from "./icc";
import { applyInks, approxCmykBytes, encodeTiffCmyk } from "@estudio/document";
import { exportPrintPdf } from "./printOps";
import { withDensity } from "./density";
import { pickFiles, saveFile, androidApp, fileName } from "./platform";
import { hasNativeMenu, initDesktop } from "./desktop";
import { openSystemFile, openSystemPath, readPathAsFile } from "./openFromSystem";
import { FILE_EXTENSIONS, fileKind } from "./fileTypes";
import { startAndroidUpdates } from "./androidUpdate";
import { UpdateCard } from "./components/UpdateCard";
import { UpdateLock } from "./components/UpdateLock";
import { startDesktopUpdateListener } from "./desktopUpdate";
import { loadImportedFonts } from "./projectFonts";
import { fileActions, useFile, warnInterruptedSave } from "./fileStore";
import { desktopFiles } from "./fileio";
import { CloudDialog } from "./components/CloudDialog";
import { AgentsDialog } from "./components/AgentsDialog";
import { ProposalDialog } from "./components/ProposalDialog";
import { startAgentBridge } from "./agent/bridge";
import { AccountsDialog } from "./publish/AccountsDialog";
import { ConfirmDialog } from "./publish/ConfirmDialog";
import "./publish/publish.css";
import { ConflictDialog } from "./components/ConflictDialog";
import { AiDialog } from "./components/AiDialog";
import { PhotoDialog } from "./components/PhotoDialog";
import { ProjectSettingsDialog } from "./components/ProjectSettingsDialog";
import { FilterDialog } from "./components/FilterDialog";
import { RawDialog } from "./components/RawDialog";
import { PdfDialog } from "./components/PdfDialog";
import { RAW_ACCEPT, RAW_EXTENSIONS } from "./rawExt";
import { useAi } from "./ai/aiStore";
import { ColorRequestHost } from "./color";
import { ChromeLayer } from "./chrome/ChromeLayer";
import { useChrome } from "./chrome/chromeStore";
import { BottomSheet } from "./touch/BottomSheet";
import { TouchDock } from "./touch/TouchDock";
import { useSheetMode } from "./touch/useSheetMode";
import { stopHeight } from "./touch/sheet";
import { toggleRightPanel } from "./chrome/panel";
import { Icon } from "./components/Icon";
import { Palette } from "./search/Palette";
import { School } from "./school/School";
import { TeacherPanel } from "./school/TeacherPanel";
import { usePalette } from "./search/paletteStore";
import { setAppActions } from "./search/appActions";
import { ModeMenus } from "./components/PhotoMenus";
import { ShortcutsDialog } from "./shortcuts/ShortcutsDialog";
import { PreferencesDialog } from "./components/PreferencesDialog";
import { BatchDialog } from "./components/BatchDialog";
import { DeepExportDialog } from "./components/DeepExportDialog";
import { MergeDialog } from "./components/MergeDialog";
import { toolForKey } from "./shortcuts/toolKeys";
import { useShortcutDispatch } from "./shortcuts/dispatch";
import { typing } from "./shortcuts/keys";
import { startNativeMenus } from "./menus/native";
import { isDexLayout, useTouch } from "./touch/touchStore";
import { PanelHandles } from "./touch/PanelHandles";
import { canPinPanels } from "./touch/PanelPin";
import { ModBar } from "./touch/ModBar";
import { ContextBar } from "./touch/ContextBar";
import { TouchContextMenu, openMouseCtx } from "./touch/ctxMenu";

const isSvg = (f: File) => /\.svg$/i.test(f.name) || f.type === "image/svg+xml";

/** Compresión zlib del navegador (la que espera FlateDecode en PDF). */

export default function App() {
  const { screen, workspace, theme, doc, readOnly } = useApp();
  const disk = useFile((s) => s.disk);
  const newProjectRequest = useNewProject((s) => s.request);
  const dropRef = useRef<HTMLDivElement>(null);
  const { focus, panelCollapsed, unpinned, peek, sheets, sheetDrag } = useChrome();
  const isTouch = useTouch((s) => s.isTouch);

  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { void restoreIcc(); startLinkWatcher(); joinFromUrl(); startXfer(); void startSessionRecovery(); warnInterruptedSave(); }, []);
  const sessionRole = useSession((s) => s.role);
  const penRole = usePen((s) => s.role);
  const drawing = useDraw((s) => s.active);
  const fullCanvas = useDraw((s) => s.full);
  const mode = screen === "editor" && doc ? workspace : "home";
  // Los avisos pertenecen a la vista y acción activas: el store los descarta al cambiar de espacio, pantalla o herramienta.

  const onOpen = useCallback(async () => {
    let files: File[];
    if (desktopFiles()) {
      // Escritorio: el diálogo del sistema entrega la ruta, así Guardar puede escribir en el mismo archivo.
      const { open } = await import("@tauri-apps/plugin-dialog");
      // Android filtra por tipo MIME y no conoce `.estudio`: con filtro, los proyectos saldrían en gris.
      const p = await open({ multiple: false, filters: androidApp() ? undefined : [{ name: "Proyectos e imágenes", extensions: [...FILE_EXTENSIONS, "pdf", "ai"] }] });
      if (!p) return;
      const name = await fileName(p);
      if (/\.estudio$/i.test(name)) { await fileActions.openPath(p); return; }
      const file = await readPathAsFile(p);
      const kind = fileKind(file.name);
      if (kind === "video" || kind === "audio") { await openSystemFile(file); return; }
      files = [file];
    } else files = await pickFiles(".estudio,.psd,.pdf,.ai,application/pdf,image/*," + RAW_ACCEPT);
    if (files[0]) { if (isSvg(files[0])) await importSvgFile(files[0]); else if (/\.eps$/i.test(files[0].name)) await importEpsFile(files[0]); else await useApp.getState().openFile(files[0]); }
  }, []);

  const onSave = useCallback(() => fileActions.save(), []);

  const onExport = useCallback(async (t: "png" | "jpg" | "tiff" | "pdf") => {
    const d = useApp.getState().doc; if (!d) return;
    if (useApp.getState().workspace === "ui" && d.ui) {
      if (t === "tiff" || t === "pdf") useApp.getState().toast("TIFF y PDF CMYK son para imágenes de Foto; en UI exporta PNG, JPG o SVG.", "info");
      else await exportSelectedFrame(t);
      return;
    }
    try {
      if (t === "pdf") { await exportPrintPdf(d); return; }
      if (t === "tiff") {
        const flat = await exportBitmap(d);
        const px = flat.getContext("2d")!.getImageData(0, 0, flat.width, flat.height);
        const icc = iccReady() ? useIcc.getState().profile : null;
        const cmyk = icc ? iccRgbaToCmyk(px.data) : approxCmykBytes(px.data);
        if (d.colorMode === "cmyk") applyInks(cmyk, px.data, d.print);
        const tiff = encodeTiffCmyk(px.data, flat.width, flat.height, d.setup?.dpi ?? 300, { cmyk, ...(icc ? { icc: icc.bytes } : {}) });
        const blob = new Blob([tiff as BlobPart], { type: "image/tiff" });
        if (await saveFile({ blob, defaultName: `${d.name}.tif`, filterName: "TIFF CMYK", extensions: ["tif"] })) useApp.getState().toast(icc ? `Exportado como TIFF CMYK con el perfil ${icc.name}` : "Exportado como TIFF CMYK (conversión aproximada: carga un perfil ICC en Editar para una conversión real)");
        return;
      }
      const type = t === "png" ? "image/png" : "image/jpeg";
      let blob: Blob;
      if (d.colorMode === "cmyk") {
        // Documento CMYK: la imagen sale como se ve impresa (prueba de color), no con los colores de pantalla.
        const flat = await exportBitmap(d); proofCanvas(flat);
        const out = type === "image/jpeg" ? flatten(flat) : flat;
        blob = await new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error("export"))), type, 0.92));
      } else blob = await exportBlob(d, type);
      blob = await withDensity(blob, d.setup?.dpi);
      if (await saveFile({ blob, defaultName: `${d.name}.${t}`, filterName: t.toUpperCase(), extensions: [t] })) useApp.getState().toast(`Exportado como ${t.toUpperCase()}`);
    } catch { useApp.getState().toast("No se pudo exportar.", "error"); }
  }, []);

  useEffect(() => {
    let off = () => {}; let cancelled = false;
    void initDesktop({
      newProject: () => useApp.getState().goHome(), open: () => void onOpen(), save: () => void onSave(), saveAs: () => void fileActions.saveAs(),
      cloudOpen: () => useFile.getState().setDialog("open"), cloudSave: () => useFile.getState().setDialog("save"),
      undo: () => { if (!undoTransformStep()) useApp.getState().undo(); }, redo: () => { if (!redoTransformStep()) useApp.getState().redo(); },
      openPath: openSystemPath, fail: (m) => useApp.getState().toast(m, "error"),
    }).then((o) => { if (cancelled) o(); else off = o; });
    return () => { cancelled = true; off(); };
  }, [onOpen, onSave]);

  useEffect(() => {
    setAppActions({ open: () => void onOpen(), save: () => void onSave(), exportAs: (t) => void onExport(t) });
    return () => setAppActions(null);
  }, [onOpen, onSave, onExport]);

  useEffect(() => startAndroidUpdates(), []);
  useEffect(() => void loadImportedFonts(), []);
  useEffect(() => startAgentBridge(), []);
  useEffect(() => startVersions(), []);

  useShortcutDispatch();
  useEffect(() => startNativeMenus(), []);

  // Buscador: Ctrl/⌘ K funciona en cualquier pantalla, también con el foco en un campo de texto.
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); usePalette.getState().toggle(); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (usePalette.getState().open) return;
      const t = e.target as HTMLElement;
      const mod0 = e.metaKey || e.ctrlKey;
      // Con la Transformación libre abierta, ⌘Z/⇧⌘Z deshacen sus pasos (también desde los campos numéricos de su barra).
      if (mod0 && (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y") && useTransform.getState().active && !(t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && (t as HTMLInputElement).type === "text"))) {
        e.preventDefault(); (e.key.toLowerCase() === "y" || e.shiftKey) ? redoTransformStep() : undoTransformStep(); return;
      }
      const st = useApp.getState(); const mod = e.metaKey || e.ctrlKey; const k = e.key.toLowerCase();
      // Archivo: en escritorio lo atiende el menú nativo; en la tablet y en el navegador, aquí (también desde un campo).
      if (mod && !hasNativeMenu() && (k === "s" || k === "o" || (k === "n" && !e.shiftKey))) {
        e.preventDefault();
        if (k === "n") st.goHome(); else void (k === "o" ? onOpen() : e.shiftKey ? fileActions.saveAs() : onSave());
        return;
      }
      if (typing(t, e)) return;
      if (mod && e.key === ".") { e.preventDefault(); toggleRightPanel(); return; }
      if (mod && e.key === "\\") { e.preventDefault(); useChrome.setState((c) => ({ focus: !c.focus })); return; }
      if (e.key === "Escape" && useChrome.getState().focus) { useChrome.getState().setFocus(false); return; }
      if (mod && e.shiftKey && k === "i" && st.screen === "editor" && st.doc) { e.preventDefault(); useAi.getState().openDialog(); return; }
      if (mod && k === "z") { e.preventDefault(); e.shiftKey ? st.redo() : st.undo(); return; }
      if (mod && k === "y") { e.preventDefault(); st.redo(); return; }
      if (mod || st.screen !== "editor" || !isRaster(st.workspace)) return;
      const tool = st.wsUi[st.workspace].tool;
      if (k === "x") { st.swapColors(); return; }
      if (e.key === "[" || e.key === "]") { const key = tool === "eraser" ? "eraserSize" : "brushSize"; const v = st.options[key]; st.setOptions({ [key]: Math.max(1, Math.round(v * (e.key === "]" ? 1.2 : 1 / 1.2))) } as any); return; }
      if (k === "e" && e.shiftKey) { const g: ToolId[] = ["eraser", "bgEraser", "magicEraser"]; const cur = g.indexOf(tool); st.setTool(g[(cur + 1) % g.length]); return; }
      if (e.shiftKey && k === "i") { st.setTool("ruler"); return; }
      if (e.shiftKey && k === "l") { st.setTool(tool === "polyLasso" ? "magLasso" : "polyLasso"); return; }
      if (k === "q" && e.shiftKey) { toggleQuickMask(); return; }
      if (e.shiftKey && k === "w") { st.setTool("quickSelect"); return; }
      if (e.shiftKey && k === "y") { st.setTool("historyBrush"); return; }
      if (e.shiftKey && k === "s") { st.setTool("patternStamp"); return; }
      if (e.shiftKey && k === "j") { st.setTool("patch"); return; }
      if (e.shiftKey && k === "r") { const g: ToolId[] = ["blurBrush", "sharpenBrush", "sponge", "smudge"]; st.setTool(g[(g.indexOf(tool) + 1) % g.length]); return; }
      const ft = toolForKey("foto", k); if (ft) st.setTool(ft as ToolId);
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [onSave, onOpen]);

  useEffect(() => {
    window.addEventListener("paste", onPasteEvent); return () => window.removeEventListener("paste", onPasteEvent);
  }, []);

  useEffect(() => {
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); };
    const drop = async (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return; e.preventDefault();
      for (const f of Array.from(e.dataTransfer.files)) await importIntoApp(f);
    };
    window.addEventListener("dragover", over); window.addEventListener("drop", drop);
    return () => { window.removeEventListener("dragover", over); window.removeEventListener("drop", drop); };
  }, []);

  // Al volver a la ventana se comprueba si el archivo abierto cambió en el disco (sincronizador, otro equipo).
  useEffect(() => {
    if (!desktopFiles()) return;
    const check = () => { if (document.visibilityState === "visible") void fileActions.checkDisk(); };
    window.addEventListener("focus", check); document.addEventListener("visibilitychange", check);
    return () => { window.removeEventListener("focus", check); document.removeEventListener("visibilitychange", check); };
  }, []);

  useEffect(() => startDesktopUpdateListener(), []);

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { void useApp.getState().flush(); void e; };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, []);

  useEffect(() => {
    document.addEventListener("contextmenu", openMouseCtx, true);
    return () => document.removeEventListener("contextmenu", openMouseCtx, true);
  }, []);
  const sheetMode = useSheetMode();
  const editor = screen === "editor" && doc;
  // Tablet en vertical: los paneles van en la hoja inferior (no en el modo Dibujo a pantalla completa ni con ellos ocultos).
  const sheet = sheetMode && editor && !(drawing && fullCanvas) ? (sheets[doc.id] ?? "low") : null;
  const sheetShown = !!sheet && !panelCollapsed && !focus;
  return (
    <div className="app" ref={dropRef} data-input={isTouch ? "touch" : "pointer"} data-dex={isDexLayout(isTouch, navigator.userAgent) || undefined} data-workspace={mode} data-focus={focus && !!editor} data-draw={(drawing && fullCanvas && !!editor) || undefined} data-panel={panelCollapsed ? "collapsed" : "open"} data-unpin-left={(!sheetMode && canPinPanels(isTouch) && unpinned.left) || undefined} data-unpin-right={(!sheetMode && canPinPanels(isTouch) && unpinned.right) || undefined} data-peek={peek ?? undefined} data-sheet={sheet ?? undefined} data-sheet-drag={sheetDrag !== null || undefined} style={sheet ? ({ "--sheet-low": `${sheetShown ? stopHeight("low", window.innerHeight) : 0}px`, "--sheet-h": `${sheetDrag ?? stopHeight(sheet, window.innerHeight)}px` } as CSSProperties) : undefined}>
      {penRole === "pad" && <PadSurface />}
      <PenNetDialog />
      <TopBar onOpen={onOpen} onSave={onSave} onExport={onExport} />
      {(sessionRole === "joining" || sessionRole === "failed") && (
        <div className="readonly-banner" role="status" data-testid="join-status">
          {sessionRole === "joining"
            ? <span>Conectando con el proyecto de la otra ventana…</span>
            : <><b>No se encontró el proyecto.</b><span>Abre esta ventana desde Ventana → Abrir otra ventana, con el proyecto abierto en la ventana principal.</span></>}
        </div>
      )}
      {editor && <DocTabs />}
      <ReviewPanel />
      <ProjectsDialog />
      <ProjectInfoDialog />
      <RecordingPill />
      {editor && !sheetMode && <PanelHandles />}
      {sheetShown && <BottomSheet />}
      {sheetMode && editor && workspace !== "marca" && workspace !== "contenido" && <div className="float-dock"><TouchDock /></div>}
      {editor && <ContextBar />}
      {editor && <ModBar />}
      <TouchContextMenu />
      {doc && readOnly && screen === "editor" && (
        <div className="readonly-banner" role="alert" data-testid="readonly-banner">
          <b>Solo lectura</b>
          <span>Este proyecto es de una versión más nueva de la app (formato {readOnly.fileVersion}). Puedes verlo, pero no se editará ni se guardará encima: actualiza la app para trabajar en él.</span>
          <button className="btn sm" onClick={() => void onSave()} data-testid="save-copy">Guardar copia</button>
        </div>
      )}
      {disk && editor && (
        <div className="readonly-banner" role="alert" data-testid="disk-banner">
          <b>{disk === "missing" ? "El archivo ya no está" : "El archivo cambió en el disco"}</b>
          <span>{disk === "missing"
            ? "Se movió o se borró fuera de la app. Al guardar podrás volver a crearlo o guardar una copia."
            : "Otra app, otro equipo o el sincronizador de tu nube lo modificó. Si lo recargas pierdes los cambios que no hayas guardado; si lo ignoras, al guardar te preguntaremos qué hacer."}</span>
          {disk === "changed" && <button className="btn sm" onClick={() => void fileActions.reload()} data-testid="disk-reload">Recargar</button>}
          <button className="btn sm" onClick={() => fileActions.dismissDisk()} data-testid="disk-dismiss">Ignorar</button>
        </div>
      )}
      <Recovery area="modo" key={editor ? `${mode}:${doc.id}` : "home"}>
        {editor && workspace !== "foto" && <ModeMenus ws={workspace} />}
        {editor && workspace === "foto" && <PhotoWorkspace />}
        {editor && workspace === "dibujo" && <DrawWorkspace />}
        {editor && workspace === "marca" && <BrandWorkspace />}
        {editor && workspace === "contenido" && <ContentWorkspace />}
      {editor && <Reminders />}
        {editor && workspace === "vector" && <VectorWorkspace />}
        {editor && workspace === "revelado" && <RevealWorkspace />}
        {editor && workspace === "video" && <VideoWorkspace />}
        {editor && workspace === "motion" && <MotionWorkspace />}
        {editor && workspace === "ui" && <UiWorkspace />}
        {!editor && <Home onOpen={onOpen} />}
      </Recovery>
      {editor && workspace === "foto" && (
        <button className="fab" title="Importar imagen como capa" onClick={async () => { const f = await pickFiles("image/*", true); for (const x of f) await useApp.getState().importImage(x); }}>＋ Imagen</button>
      )}
      <button className="btn focus-exit" onClick={() => useChrome.getState().setFocus(false)} tabIndex={focus ? 0 : -1} title="Salir del modo enfoque (Esc)"><Icon name="fit" size={16} /> Salir del enfoque</button>
      {drawing && editor && <DrawMode />}
      {newProjectRequest && <NewProjectDialog initial={newProjectRequest.mode} onClose={useNewProject.getState().close} />}
      <ChromeLayer />
      <ColorRequestHost />
      <CloudDialog />
      <AgentsDialog />
      <ProposalDialog />
      <AccountsDialog />
      <ConfirmDialog />
      <ConflictDialog />
      <AiDialog />
      <PhotoDialog />
      <ProjectSettingsDialog />
      <FilterDialog />
      <RawDialog />
      <PdfDialog />
      <School />
      <TeacherPanel />
      <Palette />
      <PreferencesDialog />
      <BatchDialog />
      <DeepExportDialog />
      <MergeDialog />
      <LibraryDialog />
      <DeckTemplateDialog />
      <FigmaDialog />
      <PsdDialog />
      <HistoryDialog />
      <RecordVoice />
      <ScreenRec />
      <ShortcutsDialog />
      <UpdateCard />
      <UpdateLock />
      <StatusCapsule />
    </div>
  );
}

/** Aplana sobre blanco (JPG no tiene transparencia). */
function flatten(c: HTMLCanvasElement): HTMLCanvasElement {
  const f = createCanvas(c.width, c.height); const x = f.getContext("2d")!;
  x.fillStyle = "#ffffff"; x.fillRect(0, 0, f.width, f.height); x.drawImage(c, 0, 0);
  return f;
}
