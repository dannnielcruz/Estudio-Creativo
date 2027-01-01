import { APP_INTER, EMPTY_FILE_MESSAGE, mergeReview, newestInfo, onlyNotes, reviewNews } from "@estudio/document";
import { getEntry, noteProject } from "./projects/catalog";
import { registerDeep } from "./deepStore";
import { create } from "zustand";
import { forgetAgentAccess } from "./agent/access";
import type { BrushTexture, BrushTip } from "./draw/brushEngine";
import type { WetKind } from "./draw/wet";
import {
  History, reflowStories, syncLivePaint, type HistoryAuthor, addAsset, addLayer, createDocument, duplicateLayer, getLayer, moveLayer,
  newAsset, newRasterLayer, removeLayer, renameDocument, updateLayer,
  uid, type Mask, type OpenedProject,
  type Layer, type StudioDocument, type BlendMode,
} from "@estudio/document";
import type { CommandResponse } from "@estudio/commands";
import { agentRevision, applyAgentRequest } from "./agent/apply";
import type { WorkspaceId } from "./workspaces";
import { textContentHeight, ensureAssets, createCanvas, loadImage, makeThumbnail, pinDocument, releaseUnused, setBitmap } from "./render";
import { materializeSources, paintState } from "./raster";
import { modesUsed } from "./recentModes";
import { isRawFile } from "./rawExt";
import { getRecents, loadProject, saveProject, upsertRecent, type RecentItem } from "./storage";
import { readFileAsDataURL } from "./platform";
import { readProjectBytes } from "./project";
import { adoptProjectFonts, ensureFonts, missingFonts } from "./projectFonts";
import { adoptPackageMedia } from "./video/mediaStore";
import { record } from "./perf";
import { gamutHex } from "./colorMode";

export type CropRatio = "free" | "original" | "1:1" | "3:2" | "2:3" | "4:3" | "3:4" | "5:4" | "4:5" | "16:9" | "9:16";
export type ToolId = "patch" | "patternStamp" | "historyBrush" | "move" | "marquee" | "brush" | "eraser" | "text" | "shape" | "crop" | "zoom" | "hand" | "pen" | "pencil" | "builder" | "livepaint" | "ruler" | "direct" | "width" | "artboard" | "eyedropper" | "bucket" | "gradient" | "lasso" | "polyLasso" | "magLasso" | "quickSelect" | "wand" | "blurBrush" | "sharpenBrush" | "sponge" | "clone" | "smudge" | "dodge" | "heal" | "spot" | "redeye" | "magicEraser" | "bgEraser";
export interface Rect { x: number; y: number; width: number; height: number }

export interface ToolOptions {
  brushSize: number; brushHardness: number; brushOpacity: number;
  /** Separación entre sellos (% del tamaño), estabilizador (0..95) y presión de lápiz sobre el tamaño. */
  brushSpacing: number; brushSmoothing: number; brushPressure: boolean; brushPressureOpacity: boolean; brushCurve: number; brushTip: BrushTip; brushAngle: number; brushScatter: number; brushTexture: BrushTexture; brushWet: WetKind; brushMix: number;
  eraserSize: number;
  /** Borrador mágico y de fondo: tolerancia de color (0..128) y, en el mágico, solo píxeles contiguos. */
  magicTolerance: number; magicContiguous: boolean; bgTolerance: number;
  shapeType: "rect" | "ellipse" | "line"; shapeFill: string; shapeStroke: string; shapeStrokeWidth: number; shapeRadius: number;
  fontFamily: string; fontSize: number; bold: boolean; italic: boolean;
  marqueeShape: "rect" | "ellipse"; wandTolerance: number;
  /** Varita: solo la zona unida al clic; apagado, toda la gama de ese color. */
  wandContiguous: boolean;
  bucketTolerance: number; bucketGap: number; gradientType: "linear" | "radial";
  retouchSize: number; retouchStrength: number; dodgeMode: "dodge" | "burn"; spongeMode: "saturate" | "desaturate"; quickSize: number;
  /** Pincel de historial: paso del historial del que pinta. */
  historyStep: number;
  autoSelect: boolean; cropRatio: CropRatio;
  /** Herramienta Parche: copiar otra zona sobre la selección, o mover la selección y rellenar el hueco. */
  patchMode: "patch" | "move";
}

export interface ViewState { zoom: number; panX: number; panY: number; fitted: boolean; /** Giro de la vista en grados; no se guarda ni se exporta. */ rot?: number }

/** Estado de interfaz que se conserva por espacio de trabajo. */
export interface WorkspaceUi { tool: ToolId; view: ViewState }

interface Toast { id: number; text: string; kind: "info" | "error" }

interface AppState {
  screen: "home" | "editor";
  workspace: WorkspaceId;
  theme: "light" | "dark";
  doc: StudioDocument | null;
  dirty: boolean;
  /** Proyecto de una versión más nueva: se muestra, pero no se edita ni se guarda encima. */
  readOnly: { fileVersion: number; message: string } | null;
  activeLayerId: string | null;
  selection: Rect | null;
  /** Forma de la selección cuando no es un rectángulo; `selection` guarda su caja. */
  selMask: Mask | null;
  /** Reglas, guías e imán de Foto (estado de sesión; las guías sí van en el documento). */
  showRulers: boolean;
  /** Capas elegidas en el panel (Ctrl/⌘ o Mayús + clic). Puede estar desfasada: usa `selectedLayerIds`. */
  layerSel: string[];
  setLayerSel(ids: string[]): void;
  /** Cuadrícula de Foto: 0 = oculta, si no el paso en px (también hace de imán). */
  gridSize: number;
  /** Guías automáticas con imán al mover (todos los modos); se recuerda en el equipo. */
  snapEdges: boolean;
  /** Vista de prueba CMYK (solo en pantalla; no cambia el documento ni la exportación). */
  proofCmyk: boolean;
  setProofCmyk(v: boolean): void;
  setGridSize(n: number): void;
  setSnapEdges(v: boolean): void;
  setShowRulers(v: boolean): void;
  /** Qué se edita con pincel, borrador y degradado en la capa activa: sus píxeles o su máscara. */
  editTarget: "layer" | "mask";
  cropRect: Rect | null;
  fg: string; bg: string;
  options: ToolOptions;
  wsUi: Record<WorkspaceId, WorkspaceUi>;
  histLabels: string[]; histIndex: number;
  recents: RecentItem[];
  toasts: Toast[];
  focusTextTick: number;
  /** Estado del autoguardado local: se muestra en la barra superior. */
  saveStatus: "saved" | "pending" | "saving" | "error";
  saveError: string | null;

  setTheme(t: "light" | "dark"): void;
  goHome(): void;
  switchWorkspace(id: WorkspaceId): void;
  setTool(t: ToolId): void;
  setView(v: Partial<ViewState>): void;
  setOptions(o: Partial<ToolOptions>): void;
  setColors(c: Partial<{ fg: string; bg: string }>): void;
  swapColors(): void;
  setSelection(r: Rect | null): void;
  setSelectionMask(m: Mask | null): void;
  setCropRect(r: Rect | null): void;
  setActive(id: string | null): void;
  toast(text: string, kind?: Toast["kind"]): void;

  newProject(o: { name: string; width: number; height: number; background: string | null }, ws?: WorkspaceId): void;
  /** Abre como proyecto nuevo un documento ya preparado (ajustes del diálogo «Crear proyecto»). */
  startProject(doc: StudioDocument, ws?: WorkspaceId): void;
  openDocument(doc: StudioDocument, ws?: WorkspaceId, readOnly?: AppState["readOnly"]): Promise<void>;
  /** Abre bytes de un `.estudio` (paquete o JSON heredado). Lo usan el selector, el arrastre y el doble clic de Tauri. */
  openProjectBytes(bytes: Uint8Array): Promise<void>;
  openRecent(id: string, ws?: WorkspaceId): Promise<void>;
  /** `decoded`: el lienzo ya dibujado de esa imagen, para no descomprimirla otra vez (fotos grandes). */
  openFile(file: File, decoded?: HTMLCanvasElement): Promise<void>;
  importImage(file: File, decoded?: HTMLCanvasElement): Promise<void>;
  rename(name: string): void;

  /** Cambia comentarios u organización del proyecto: se guarda, pero no entra en deshacer (ADR 0120). */
  annotate(fn: (d: StudioDocument) => StudioDocument): void;
  /** Aplica cambio y lo registra en el historial. */
  commit(label: string, fn: (d: StudioDocument) => StudioDocument): void;
  /** Aplica cambio sin historial (arrastre en vivo). */
  preview(fn: (d: StudioDocument) => StudioDocument): void;
  /** Cierra un arrastre: guarda el estado actual en el historial. */
  endPreview(label: string): void;
  /**
   * Agrupa todo lo que se cambie hasta llamar a la función devuelta en un solo paso de deshacer
   * (arrastrar o escribir un valor).
   */
  beginGesture(): () => void;
  /** Lo que hace una función de la app a petición de un agente queda como un solo paso, con su nombre. */
  asAgent(author: HistoryAuthor, label: string, fn: () => Promise<void>): Promise<void>;
  undo(): void; redo(): void; jumpHistory(i: number): void;
  remote: {
    apply(doc: StudioDocument, label: string | null, hist?: { labels: string[]; index: number }): void;
    join(doc: StudioDocument, hist: { labels: string[]; index: number }, ws: WorkspaceId): void;
    promote(): void;
    isMirror(): boolean;
  };

  addPaintLayer(): string;
  duplicateActive(): void;
  deleteActive(): void;
  moveActive(dir: 1 | -1): void;
  patchLayer(id: string, patch: Partial<Layer>, label?: string, live?: boolean): void;
  setBlend(id: string, mode: BlendMode): void;
  flush(): Promise<void>;
  /**
   * Guarda el proyecto actual y los de las demás pestañas y espera a que esté escrito. A diferencia de `flush`,
   * espera el trazo y el guardado en curso, y lanza si algo no se pudo guardar (antes de reiniciar la app).
   */
  saveAll(): Promise<void>;
  /** Oculta el aviso de error de guardado; el reintento automático sigue y el aviso vuelve si falla de nuevo. */
  dismissSaveError(): void;
  /** Cambia el contador de pestañas (se vuelve a leer `tabList()`). */
  tabsTick: number;
  /** Pasa a otro documento abierto; el actual queda en su pestaña con su historial. */
  switchTab(id: string): Promise<void>;
  /** Cierra una pestaña (el documento ya está guardado en el equipo). */
  closeTab(id: string): Promise<void>;
  /** Revisión que un agente debe mandar en su petición; `null` si no hay proyecto abierto. */
  agentRevision(): number | null;
  /** Petición de un agente sobre el proyecto activo (ADR 0075). Los permisos los comprueba quien llama. */
  runAgent(input: unknown, author: HistoryAuthor): CommandResponse;
}

/** Documentos abiertos en pestañas: el actual vive en el store; los demás esperan aquí con su historial. */
interface ParkedDoc { doc: StudioDocument; hist: History<StudioDocument>; activeLayerId: string | null; wsUi: Record<WorkspaceId, WorkspaceUi>; readOnly: AppState["readOnly"]; workspace: WorkspaceId }
const parked = new Map<string, ParkedDoc>();
let tabIds: string[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let history: History<StudioDocument> | null = null;
/** Agrupación abierta por `beginGesture`: cuántos la usan y la etiqueta del último cambio. */
let gesture: { depth: number; label: string | null; agent?: { author: HistoryAuthor; label: string } } | null = null;
/** Ventana espejo de un proyecto compartido (ADR 0056): no guarda ni lleva el historial; lo pide al anfitrión. */
let mirrorMode = false;
/** Puente con la sincronía entre ventanas (multiwin/session.ts). */
export const syncHooks: {
  local?: (kind: "commit" | "preview" | "history", label?: string) => void;
  request?: (op: "undo" | "redo" | { jump: number }) => void;
  leave?: () => void;
} = {};
export const isMirror = () => mirrorMode;
export const historyState = (i: number): StudioDocument | undefined => history?.list[i]?.state;
export const historyInfo = () => ({ labels: history ? history.list.map((e) => e.label) : [], index: history?.position ?? 0 });
let toastId = 0;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let releaseTimer: ReturnType<typeof setTimeout> | undefined;
let saving = false, saveAgain = false, firstDirtyAt = 0, retryAttempt = 0;
/** Autoguardado: espera 3 s sin cambios, pero nunca más de 15 s desde el primer cambio sin guardar. */
const SAVE_IDLE_MS = 3000, SAVE_MAX_WAIT_MS = 15000;

const describeSaveError = (e: unknown) => {
  const err = e as { name?: string; message?: string };
  if (err?.name === "QuotaExceededError") return "No hay espacio de almacenamiento en este equipo.";
  return err?.message ? `No se pudo guardar: ${err.message}` : "No se pudo guardar el proyecto.";
};

const defaultView = (): ViewState => ({ zoom: 1, panX: 0, panY: 0, fitted: true });
const freshWsUi = (): Record<WorkspaceId, WorkspaceUi> => ({
  foto: { tool: "move", view: defaultView() }, dibujo: { tool: "brush", view: defaultView() }, vector: { tool: "move", view: defaultView() },
  revelado: { tool: "move", view: defaultView() }, video: { tool: "move", view: defaultView() },
  motion: { tool: "move", view: defaultView() }, ui: { tool: "move", view: defaultView() },
  marca: { tool: "move", view: defaultView() }, contenido: { tool: "move", view: defaultView() },
});

const storedSnap = () => { try { return localStorage.getItem("estudio.snap") !== "0"; } catch { return true; } };
const storedTheme = (): "light" | "dark" => {
  try {
    const t = localStorage.getItem("estudio.theme");
    if (t === "light" || t === "dark") return t;
  } catch { /* noop */ }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
};

export const useApp = create<AppState>((set, get) => {
  const syncHist = () => {
    if (mirrorMode) return;
    if (!history) return set({ histLabels: [], histIndex: 0 });
    set({ histLabels: history.list.map((e) => e.label), histIndex: history.position });
    scheduleRelease();
  };
  const scheduleSave = () => {
    if (!firstDirtyAt) firstDirtyAt = Date.now();
    clearTimeout(saveTimer);
    const wait = Math.max(0, Math.min(SAVE_IDLE_MS, firstDirtyAt + SAVE_MAX_WAIT_MS - Date.now()));
    saveTimer = setTimeout(() => { void get().flush(); }, wait);
    if (get().saveStatus !== "error" && get().saveStatus !== "saving") set({ saveStatus: "pending" });
  };
  /** Libera versiones y bitmaps que ya no usa ningún estado del historial. */
  const scheduleRelease = () => {
    clearTimeout(releaseTimer);
    releaseTimer = setTimeout(() => {
      const docs = history ? history.list.map((e) => e.state) : [];
      const cur = get().doc; if (cur && !docs.includes(cur)) docs.push(cur);
      for (const p of parked.values()) { for (const e of p.hist.list) docs.push(e.state); if (!docs.includes(p.doc)) docs.push(p.doc); }
      releaseUnused(docs);
    }, 1500);
  };
  /** Espera a que lo pendiente esté guardado (el documento que se aparca no debe perder cambios). */
  /** El último documento que quedó guardado. */
  let written: StudioDocument | null = null;
  const settle = async () => {
    // Lo que ya está escrito tal cual no se reescribe al cambiar de documento: sus bytes quedan intactos
    // (un agente entra en una copia y el original no se vuelve a tocar, ADR 0080).
    if (!saving && !get().dirty && get().doc === written) return;
    for (let i = 0; i < 4; i++) {
      await get().flush();
      while (saving) await sleep(40);
      if (!get().dirty) break;
    }
  };
  /** Deja el documento actual en su pestaña antes de abrir otro. */
  const parkCurrent = () => {
    const { doc, activeLayerId, wsUi, readOnly, workspace } = get();
    if (!doc || !history) return;
    if (!tabIds.includes(doc.id)) tabIds.push(doc.id);
    parked.set(doc.id, { doc, hist: history, activeLayerId, wsUi, readOnly, workspace });
  };
  const adoptTab = (doc: StudioDocument) => {
    const cur = get().doc;
    if (cur && cur.id !== doc.id) parkCurrent();
    parked.delete(doc.id); // si ya estaba en una pestaña, esta copia la reemplaza
    if (!tabIds.includes(doc.id)) tabIds.push(doc.id);
    set({ tabsTick: get().tabsTick + 1 });
  };
  const applyDoc = (doc: StudioDocument) => {
    const active = get().activeLayerId;
    pinDocument(doc);
    const nextActive = active && getLayer(doc, active) ? active : doc.layers.at(-1)?.id ?? null;
    const hasMask = !!(nextActive && getLayer(doc, nextActive)?.mask);
    set({ doc, dirty: !mirrorMode, activeLayerId: nextActive, ...(hasMask ? {} : { editTarget: "layer" as const }) });
    if (!mirrorMode) scheduleSave();
  };

  /** Cierra la agrupación abierta (también antes de deshacer o de cambiar de documento). */
  const flushGesture = () => {
    const g = gesture; gesture = null;
    const { doc, readOnly } = get();
    if (!g || g.label === null || !doc || !history || readOnly || (!mirrorMode && history.current === doc)) return;
    const flowed = reflowStories(doc, history.current, textContentHeight);
    if (flowed !== doc) applyDoc(flowed);
    if (!mirrorMode) history.push(flowed, g.agent?.label ?? g.label, g.agent?.author);
    syncHist();
    syncHooks.local?.("commit", g.label);
  };
  /** Deshacer y rehacer cambian el diseño, no lo que se comentó ni la organización del proyecto. */
  const keepNotes = (state: StudioDocument) => {
    const cur = get().doc;
    if (!cur || (state.review === cur.review && state.info === cur.info)) return state;
    const next = { ...state };
    if (cur.review) next.review = cur.review; else delete next.review;
    if (cur.info) next.info = cur.info; else delete next.info;
    return history!.replace(next);
  };
  return {
    screen: "home", workspace: "foto", theme: storedTheme(), doc: null, dirty: false, readOnly: null,
    activeLayerId: null, selection: null, selMask: null, showRulers: false, layerSel: [], gridSize: 0, snapEdges: storedSnap(), proofCmyk: false, editTarget: "layer", cropRect: null,
    fg: "#111111", bg: "#ffffff",
    options: {
      brushSize: 24, brushHardness: 70, brushOpacity: 100, brushSpacing: 12, brushSmoothing: 0, brushPressure: true, brushPressureOpacity: false, brushCurve: 0, brushTip: "round", brushAngle: 0, brushScatter: 0, brushTexture: "none", brushWet: "none", brushMix: 50, eraserSize: 40, magicTolerance: 32, magicContiguous: true, bgTolerance: 30,
      shapeType: "rect", shapeFill: "#6d5efc", shapeStroke: "#111111", shapeStrokeWidth: 0, shapeRadius: 0,
      fontFamily: APP_INTER, fontSize: 72, bold: false, italic: false,
      marqueeShape: "rect", wandTolerance: 32, wandContiguous: true,
      bucketTolerance: 32, bucketGap: 0, gradientType: "linear",
      retouchSize: 40, retouchStrength: 50, dodgeMode: "dodge", spongeMode: "desaturate", quickSize: 30, historyStep: 0,
      autoSelect: true, cropRatio: "free", patchMode: "patch",
    },
    wsUi: freshWsUi(), histLabels: [], histIndex: 0,
    recents: getRecents(), toasts: [], focusTextTick: 0, saveStatus: "saved", saveError: null, tabsTick: 0,

    setTheme(t) { try { localStorage.setItem("estudio.theme", t); } catch { /* noop */ } set({ theme: t }); },
    goHome() { void get().flush(); set({ screen: "home", recents: getRecents(), toasts: [] }); },
    switchWorkspace(id) { set({ workspace: id, screen: get().doc ? "editor" : "home", cropRect: null, toasts: [] }); },
    setTool(t) {
      const { workspace, wsUi } = get();
      set({ wsUi: { ...wsUi, [workspace]: { ...wsUi[workspace], tool: t } }, cropRect: t === "crop" ? get().cropRect : null, toasts: [] });
    },
    setView(v) {
      const { workspace, wsUi } = get();
      set({ wsUi: { ...wsUi, [workspace]: { ...wsUi[workspace], view: { ...wsUi[workspace].view, ...v } } } });
    },
    setOptions(o) { set({ options: { ...get().options, ...o } }); },
    setColors(c) {
      const snap = get().doc?.colorMode === "cmyk" ? gamutHex : (x: string) => x;
      set({ fg: snap(c.fg ?? get().fg), bg: snap(c.bg ?? get().bg) });
    },
    swapColors() { set({ fg: get().bg, bg: get().fg }); },
    setProofCmyk(v) { set({ proofCmyk: v }); },
    setGridSize(n) { set({ gridSize: Math.max(0, Math.round(n)) }); },
    setSnapEdges(v) { try { localStorage.setItem("estudio.snap", v ? "1" : "0"); } catch { /* sin almacenamiento */ } set({ snapEdges: v }); },
    setShowRulers(v) { set({ showRulers: v }); },
    setSelection(r) { set({ selection: r, selMask: null }); },
    setSelectionMask(m) { set({ selMask: m, selection: m ? { x: m.x, y: m.y, width: m.width, height: m.height } : null }); },
    setCropRect(r) { set({ cropRect: r }); },
    setLayerSel(ids) { set({ layerSel: ids, activeLayerId: ids.length ? ids[ids.length - 1] : get().activeLayerId }); },
    setActive(id) { set({ layerSel: id ? [id] : [], activeLayerId: id, editTarget: id === get().activeLayerId ? get().editTarget : "layer" }); },
    toast(text, kind = "info") {
      const id = ++toastId;
      set({ toasts: [...get().toasts, { id, text, kind }] });
      setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), 3500);
    },

    newProject(o, ws) { get().startProject(createDocument(o), ws); },
    startProject(doc, ws) {
      flushGesture();
      if (mirrorMode) { mirrorMode = false; syncHooks.leave?.(); }
      if (get().doc) void get().flush(); // el anterior queda guardado en su pestaña
      adoptTab(doc);
      pinDocument(doc);
      history = new History(doc, "Nuevo proyecto");
      const wsUi = freshWsUi();
      set({ toasts: [], doc, dirty: true, screen: "editor", workspace: ws ?? get().workspace, activeLayerId: null,
        selection: null, selMask: null, cropRect: null, wsUi });
      syncHist(); scheduleSave();
    },
    async openDocument(doc, ws, readOnly = null) {
      flushGesture();
      if (mirrorMode) { mirrorMode = false; syncHooks.leave?.(); }
      await ensureAssets(doc);
      await ensureFonts(doc);
      if (get().doc && get().doc!.id !== doc.id) await settle();
      adoptTab(doc);
      pinDocument(doc);
      history = new History(doc, "Abrir proyecto");
      clearTimeout(saveTimer);
      set({ toasts: [], doc, dirty: false, readOnly, screen: "editor", workspace: ws ?? get().workspace,
        activeLayerId: doc.layers.at(-1)?.id ?? null, selection: null, selMask: null, cropRect: null, wsUi: freshWsUi() });
      syncHist();
      if (readOnly) return; // nada se escribe de un proyecto que esta versión no entiende por completo
      const thumb = makeThumbnail(doc), modes = modesUsed(doc);
      upsertRecent({ id: doc.id, name: doc.name, width: doc.width, height: doc.height, updatedAt: Date.now(), thumb, modes });
      await noteProject(doc, { thumb, modes }).catch(() => undefined);
      await saveProject(doc).then(() => { written = doc; }, () => undefined);
      set({ recents: getRecents() });
    },
    async openProjectBytes(bytes) {
      const opened: OpenedProject = await readProjectBytes(bytes);
      await adoptPackageMedia(opened.doc.timeline.media, opened.media);
      await adoptProjectFonts(opened.fonts);
      await forgetAgentAccess(opened.doc.id);
      // Lo comentado u organizado en este equipo no se pierde al abrir una copia del archivo que no lo traía.
      if (get().doc?.id === opened.doc.id) await get().flush();
      const known = opened.readOnly ? undefined : await getEntry(opened.doc.id).catch(() => undefined);
      const kept = reviewNews(opened.doc.review, known?.review);
      const review = mergeReview(opened.doc.review, known?.review), info = newestInfo(opened.doc.info, known?.info);
      const doc = known ? { ...opened.doc, ...(review ? { review } : {}), ...(info ? { info } : {}) } : opened.doc;
      await get().openDocument(doc, "foto", opened.readOnly);
      const notes: string[] = [];
      if (kept) notes.push(`Se conservaron ${kept} comentario${kept > 1 ? "s" : ""} o respuesta${kept > 1 ? "s" : ""} de este equipo que el archivo no traía: guarda para que viajen con él.`);
      if (opened.readOnly) notes.push("Proyecto de una versión más nueva: se abre solo para ver; no se guardará encima.");
      else if (opened.migratedFrom !== null) notes.push(`Proyecto actualizado desde el formato v${opened.migratedFrom}. Al guardar se convierte al paquete nuevo.`);
      if (opened.missingMedia.length) notes.push(`Faltan ${opened.missingMedia.length} archivos de medios: reconéctalos en Video.`);
      const missing = missingFonts(opened.doc);
      if (missing.length) notes.push(`Este equipo no tiene ${missing.map((f) => `«${f}»`).join(", ")}: se ve con otra letra.`);
      if (notes.length) get().toast(notes.join(" "), opened.readOnly || opened.missingMedia.length ? "error" : "info");
    },
    async openRecent(id, ws) {
      try {
        // Reabrir el que ya está en memoria: primero se guarda, o se leería la copia de antes.
        if (get().doc?.id === id) await settle();
        const doc = await loadProject(id);
        if (!doc) return get().toast("No se encontró el proyecto guardado.", "error");
        await get().openDocument(doc, ws);
      } catch { get().toast("No se pudo abrir el proyecto.", "error"); }
    },
    async openFile(file, decoded) {
      try {
        if (!file.size) return get().toast(EMPTY_FILE_MESSAGE, "error");
        if (/\.estudio$/i.test(file.name) || file.type === "application/json" || file.type === "application/zip") {
          await get().openProjectBytes(new Uint8Array(await file.arrayBuffer()));
        } else if (isRawFile(file)) {
          (await import("./rawImport")).useRaw.getState().ask(file);
        } else if (/\.(pdf|ai)$/i.test(file.name) || file.type === "application/pdf") {
          (await import("./pdfImport")).usePdfChoice.setState({ file });
        } else if (/\.psd$/i.test(file.name) || file.type === "image/vnd.adobe.photoshop") {
          await (await import("./psdImport")).openPsdFile(file);
        } else if (file.type.startsWith("image/")) {
          const size = decoded ?? await loadImage(await readFileAsDataURL(file));
          const width = "naturalWidth" in size ? size.naturalWidth : size.width, height = "naturalHeight" in size ? size.naturalHeight : size.height;
          get().newProject({ name: file.name.replace(/\.[^.]+$/, ""), width, height, background: null }, "foto");
          await get().importImage(file, decoded);
        } else get().toast("Formato no compatible.", "error");
      } catch (e) { get().toast((e as Error).message || "No se pudo abrir el archivo.", "error"); }
    },
    async importImage(file, decoded) {
      const { doc } = get();
      if (!doc) return;
      if (isRawFile(file)) { (await import("./rawImport")).useRaw.getState().ask(file); return; }
      try {
        const src = await readFileAsDataURL(file);
        const img = decoded ? null : await loadImage(src);
        const w = decoded?.width ?? img!.naturalWidth, h = decoded?.height ?? img!.naturalHeight;
        const asset = newAsset(src, w, h, file.type || "image/png");
        const c = decoded ?? createCanvas(w, h);
        if (img) c.getContext("2d")!.drawImage(img, 0, 0);
        setBitmap(asset.id, c);
        registerDeep(asset);
        // ajustar al lienzo si es más grande
        const s = Math.min(1, doc.width / w, doc.height / h);
        const lw = Math.round(w * s), lh = Math.round(h * s);
        const layer = { ...newRasterLayer(doc, file.name.replace(/\.[^.]+$/, ""), asset.id, { width: lw, height: lh }),
          x: Math.round((doc.width - lw) / 2), y: Math.round((doc.height - lh) / 2) };
        get().commit("Importar imagen", (d) => addLayer(addAsset(d, asset), layer, get().activeLayerId));
        set({ activeLayerId: layer.id });
      } catch { get().toast("No se pudo importar la imagen.", "error"); }
    },
    rename(name) { get().commit("Renombrar proyecto", (d) => renameDocument(d, name)); },

    annotate(fn) {
      flushGesture();
      const { doc, readOnly } = get();
      if (!doc || !history || readOnly) return;
      const changed = fn(doc);
      if (changed === doc) return;
      const next = { ...changed, updatedAt: Date.now() };
      if (!mirrorMode) history.replace(next);
      applyDoc(next);
      syncHooks.local?.("commit", "Comentarios");
    },
    commit(label, fn) {
      const { doc, readOnly } = get();
      if (!doc || !history || readOnly) return;
      const changed = syncLivePaint(fn(doc));
      // Los marcos de texto enlazados se vuelven a repartir tras cada cambio.
      const next = changed === doc ? changed : reflowStories(changed, doc, textContentHeight);
      if (next === doc && (mirrorMode || history.current === doc)) return;
      if (gesture) { gesture.label = label; applyDoc(next); syncHooks.local?.("preview"); return; }
      if (!mirrorMode) history.push(next, label);
      applyDoc(next); syncHist();
      syncHooks.local?.("commit", label);
    },
    preview(fn) {
      const { doc, readOnly } = get();
      if (doc && !readOnly) { applyDoc(syncLivePaint(fn(doc))); syncHooks.local?.("preview"); }
    },
    beginGesture() {
      const g = (gesture ??= { depth: 0, label: null });
      g.depth++;
      let open = true;
      return () => {
        if (!open) return;
        open = false;
        if (gesture === g && --g.depth === 0) flushGesture();
      };
    },
    async asAgent(author, label, fn) {
      flushGesture();
      const end = get().beginGesture();
      gesture!.agent = { author, label };
      try { await fn(); } finally { end(); }
    },
    endPreview(label) {
      const { doc, readOnly } = get();
      if (!doc || !history || readOnly) return;
      if (gesture) { gesture.label = label; return; }
      // Mientras se escribe o se arrastra no se reparte; al terminar, sí.
      const flowed = reflowStories(doc, history.current, textContentHeight);
      if (flowed !== doc) applyDoc(flowed);
      if (!mirrorMode) history.push(flowed, label);
      syncHist();
      syncHooks.local?.("commit", label);
    },
    undo() {
      flushGesture();
      if (get().readOnly) return;
      if (mirrorMode) return syncHooks.request?.("undo");
      if (history?.canUndo) { applyDoc(keepNotes(history.undo())); syncHist(); syncHooks.local?.("history"); }
    },
    redo() {
      flushGesture();
      if (get().readOnly) return;
      if (mirrorMode) return syncHooks.request?.("redo");
      if (history?.canRedo) { applyDoc(keepNotes(history.redo())); syncHist(); syncHooks.local?.("history"); }
    },
    jumpHistory(i) {
      flushGesture();
      if (!history || get().readOnly) return;
      if (mirrorMode) return syncHooks.request?.({ jump: i });
      applyDoc(keepNotes(history.jump(i))); syncHist(); syncHooks.local?.("history");
    },

    /** Sincronía entre ventanas (ADR 0056): documento y etiquetas que llegan de otra ventana. */
    remote: {
      /** Cambio que viene de fuera. `label` = entrada de historial (solo el anfitrión la guarda). */
      apply(doc, label, hist) {
        pinDocument(doc);
        if (label && !mirrorMode && history) {
          if (onlyNotes(history.current, doc)) history.replace(doc); else history.push(doc, label);
        }
        applyDoc(doc);
        if (mirrorMode) { set(hist ? { histLabels: hist.labels, histIndex: hist.index } : {}); return; }
        syncHist();
      },
      /** Entra a un proyecto compartido como espejo. */
      join(doc, hist, ws) {
        adoptTab(doc); pinDocument(doc);
        mirrorMode = true;
        history = new History(doc, "Sesión compartida");
        clearTimeout(saveTimer);
        set({ toasts: [], doc, dirty: false, readOnly: null, screen: "editor", workspace: ws, activeLayerId: doc.layers.at(-1)?.id ?? null,
          layerSel: [], selection: null, selMask: null, cropRect: null, wsUi: freshWsUi(), histLabels: hist.labels, histIndex: hist.index, saveStatus: "saved" });
      },
      /** El anfitrión se fue: esta ventana toma el historial y el guardado. */
      promote() {
        const doc = get().doc; if (!doc) return;
        mirrorMode = false;
        history = new History(doc, "Sesión compartida");
        set({ dirty: true }); syncHist(); scheduleSave();
      },
      isMirror: () => mirrorMode,
    },

    addPaintLayer() {
      const { doc, activeLayerId } = get();
      if (!doc) return "";
      const n = doc.layers.filter((l) => l.kind === "raster").length + 1;
      const layer = newRasterLayer(doc, `Capa ${n}`);
      get().commit("Nueva capa", (d) => addLayer(d, layer, activeLayerId));
      set({ activeLayerId: layer.id });
      return layer.id;
    },
    duplicateActive() {
      const { activeLayerId } = get();
      if (!activeLayerId) return;
      let created: string | null = null;
      get().commit("Duplicar capa", (d) => { const r = duplicateLayer(d, activeLayerId); created = r.layer?.id ?? null; return r.doc; });
      if (created) set({ activeLayerId: created });
    },
    deleteActive() {
      const { activeLayerId, doc } = get();
      if (!activeLayerId || !doc) return;
      const idx = doc.layers.findIndex((l) => l.id === activeLayerId);
      get().commit("Eliminar capa", (d) => removeLayer(d, activeLayerId));
      const after = get().doc!;
      set({ activeLayerId: after.layers[Math.min(idx, after.layers.length - 1)]?.id ?? null });
    },
    moveActive(dir) {
      const { activeLayerId, doc } = get();
      if (!activeLayerId || !doc) return;
      const idx = doc.layers.findIndex((l) => l.id === activeLayerId);
      get().commit("Reordenar capa", (d) => moveLayer(d, activeLayerId, idx + dir));
    },
    patchLayer(id, patch, label = "Editar capa", live = false) {
      if (live) get().preview((d) => updateLayer(d, id, patch));
      else get().commit(label, (d) => updateLayer(d, id, patch));
    },
    setBlend(id, mode) { get().commit("Modo de mezcla", (d) => updateLayer(d, id, { blendMode: mode })); },

    agentRevision() {
      const { doc } = get();
      return doc ? agentRevision(doc) : null;
    },
    runAgent(input, author) {
      const { doc, readOnly } = get();
      const busy = gesture !== null || !!readOnly || mirrorMode;
      const result = applyAgentRequest({ doc, history, busy, input, author });
      if (result.doc) { applyDoc(result.doc); syncHist(); syncHooks.local?.("commit", result.label); }
      return result.response;
    },

    async switchTab(id) {
      flushGesture();
      const cur = get().doc;
      if (cur?.id === id || !parked.has(id)) return;
      await settle();
      const p = parked.get(id); if (!p) return;
      parkCurrent();
      parked.delete(id);
      await ensureAssets(p.doc);
      pinDocument(p.doc);
      history = p.hist;
      clearTimeout(saveTimer);
      set({ toasts: [], doc: p.doc, dirty: false, readOnly: p.readOnly, screen: "editor", workspace: p.workspace, activeLayerId: p.activeLayerId,
        layerSel: p.activeLayerId ? [p.activeLayerId] : [], selection: null, selMask: null, cropRect: null, wsUi: p.wsUi, editTarget: "layer", saveStatus: "saved", tabsTick: get().tabsTick + 1 });
      syncHist();
    },
    async closeTab(id) {
      flushGesture();
      const cur = get().doc;
      if (cur?.id === id) {
        await settle();
        const i = tabIds.indexOf(id);
        const next = tabIds[i + 1] ?? tabIds[i - 1];
        tabIds = tabIds.filter((t) => t !== id);
        if (next && parked.has(next)) { await get().switchTab(next); parked.delete(id); }
        else { history = null; clearTimeout(saveTimer); set({ doc: null, dirty: false, screen: "home", selection: null, selMask: null, activeLayerId: null, layerSel: [], recents: getRecents() }); syncHist(); }
      } else { parked.delete(id); tabIds = tabIds.filter((t) => t !== id); }
      set({ tabsTick: get().tabsTick + 1 });
    },
    async saveAll() {
      for (let i = 0; paintState.active; i++) {
        if (i >= 600) throw new Error("Hay un trazo sin terminar.");
        await sleep(100);
      }
      const current = () => !!get().doc && !get().readOnly && !mirrorMode;
      if (current()) {
        for (let i = 0; i < 5; i++) {
          while (saving) await sleep(40);
          await get().flush();
          while (saving) await sleep(40);
          if (get().saveStatus === "error") throw new Error(get().saveError ?? "No se pudo guardar el proyecto.");
          if (!get().dirty) break;
        }
        if (get().dirty) throw new Error("No se pudo terminar de guardar el proyecto.");
      }
      for (const p of parked.values()) {
        if (p.readOnly) continue;
        try { await saveProject(p.doc); } catch (e) { throw new Error(describeSaveError(e), { cause: e }); }
      }
    },
    dismissSaveError() { set({ saveStatus: get().dirty ? "pending" : "saved", saveError: null }); },
    async flush() {
      const { doc, readOnly } = get();
      if (!doc || readOnly || mirrorMode) return;
      // No se guarda en medio de un trazo; se reintenta enseguida.
      if (paintState.active) { clearTimeout(saveTimer); saveTimer = setTimeout(() => { void get().flush(); }, 800); return; }
      if (saving) { saveAgain = true; return; }
      saving = true; clearTimeout(saveTimer); clearTimeout(retryTimer); firstDirtyAt = 0;
      set({ saveStatus: "saving" });
      try {
        const t0 = performance.now();
        await materializeSources(doc); // solo codifica las capas de pintura que cambiaron
        record("autosave:encode", performance.now() - t0);
        const t1 = performance.now();
        await saveProject(doc);
        written = doc;
        const t2 = performance.now();
        const thumb = makeThumbnail(doc);
        upsertRecent({ id: doc.id, name: doc.name, width: doc.width, height: doc.height, updatedAt: Date.now(), thumb, modes: modesUsed(doc) });
        record("autosave:save", t2 - t1); record("autosave:thumb", performance.now() - t2);
        retryAttempt = 0;
        const unchanged = get().doc === doc;
        set({ dirty: unchanged ? false : get().dirty, saveStatus: unchanged ? "saved" : "pending", saveError: null, recents: getRecents() });
      } catch (e) {
        // Fallo visible: la barra superior muestra el error y se reintenta con espera creciente.
        retryAttempt++;
        const first = retryAttempt === 1;
        set({ saveStatus: "error", saveError: describeSaveError(e) });
        if (first) get().toast("El autoguardado falló. Tu trabajo sigue abierto; reintentando.", "error");
        retryTimer = setTimeout(() => { void get().flush(); }, Math.min(60_000, 5000 * 2 ** (retryAttempt - 1)));
      } finally {
        saving = false;
        if (saveAgain) { saveAgain = false; scheduleSave(); }
      }
    },
  };
});


/** Capas elegidas en el panel que siguen existiendo; siempre incluye la activa. */
export function selectedLayerIds(st: { doc: { layers: { id: string }[] } | null; activeLayerId: string | null; layerSel: string[] }): string[] {
  if (!st.doc) return [];
  const live = new Set(st.doc.layers.map((l) => l.id));
  const sel = st.layerSel.filter((id) => live.has(id));
  if (st.activeLayerId && live.has(st.activeLayerId) && !sel.includes(st.activeLayerId)) return [st.activeLayerId];
  return sel;
}

/** Pestañas abiertas (la actual con su nombre vivo). Se relee al cambiar `tabsTick` o el documento. */
export function tabList(): { id: string; name: string }[] {
  const cur = useApp.getState().doc;
  return tabIds.filter((id) => id === cur?.id || parked.has(id)).map((id) => ({ id, name: id === cur?.id ? cur.name : parked.get(id)!.doc.name }));
}
