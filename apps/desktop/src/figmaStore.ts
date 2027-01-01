/** Importar de Figma (ADR 0133): la llave vive en el almacén seguro del sistema (Rust); aquí solo se sabe si existe. */
import { addAsset, createUiData, figmaFileKey, figmaImageRefs, importFigma, newAsset, LIMITS, type Asset, type FigmaFile, type FigmaImport, type StudioDocument } from "@estudio/document";
import { create } from "zustand";
import { runningInTauri } from "./platform";
import { loadImage } from "./render";
import { useApp } from "./store";
import { useUi } from "./uiStore";

const invoke = async <T>(cmd: string, args?: Record<string, unknown>): Promise<T> => (await import("@tauri-apps/api/core")).invoke<T>(cmd, args);

interface FigmaState {
  open: boolean; hasToken: boolean | null; busy: string | null; error: string | null; result: FigmaImport | null;
  show(open: boolean): void;
  saveToken(token: string): Promise<boolean>;
  forgetToken(): Promise<void>;
  run(address: string): Promise<void>;
}

/** Sube cada vez que se cierra o se vuelve a empezar: una importación anterior ya no puede tocar el proyecto. */
let generation = 0;

export const useFigma = create<FigmaState>((set, get) => ({
  open: false, hasToken: null, busy: null, error: null, result: null,
  show(open) {
    generation++;
    set({ open, busy: null, error: null, result: null });
    if (!open || !runningInTauri()) return; // en el navegador el diálogo solo explica que falta la app
    void invoke<boolean>("figma_token_has").then((hasToken) => set({ hasToken })).catch((e) => set({ hasToken: false, error: String(e) }));
  },
  async saveToken(token) {
    try { await invoke("figma_token_set", { token }); set({ hasToken: true, error: null }); return true; }
    catch (e) { set({ error: String(e) }); return false; }
  },
  async forgetToken() {
    try { await invoke("figma_token_clear"); set({ hasToken: false, error: null }); }
    catch (e) { set({ error: String(e) }); }
  },
  async run(address) {
    if (get().busy) return;
    const key = figmaFileKey(address);
    if (!key) { set({ error: "Pega la dirección del archivo de Figma (empieza por https://www.figma.com/design/…)." }); return; }
    const mine = ++generation;
    const docId = useApp.getState().doc?.id;
    const alive = () => mine === generation && useApp.getState().doc?.id === docId;
    set({ busy: "Leyendo el archivo de Figma…", error: null, result: null });
    try {
      const file = await figmaJson<FigmaFile>(key, "file");
      if (!alive()) return;
      const images = await downloadImages(key, figmaImageRefs(file), alive, (busy) => { if (alive()) set({ busy }); });
      if (!alive()) return;
      set({ busy: "Traduciendo las capas…" });
      let result: FigmaImport | null = null;
      useApp.getState().commit("Importar de Figma", (d) => {
        result = importFigma(d.ui ?? createUiData(), file, images);
        return result.assets.reduce<StudioDocument>((doc, a) => addAsset(doc, a), { ...d, ui: result.ui });
      });
      const done = result as FigmaImport | null;
      if (!done) throw new Error("No hay un proyecto abierto.");
      if (useApp.getState().workspace !== "ui") useApp.getState().switchWorkspace("ui");
      useUi.getState().setMode("design");
      useUi.getState().setPage(done.pageId);
      set({ busy: null, result: done });
    } catch (e) {
      if (mine === generation) set({ busy: null, error: e instanceof Error ? e.message : String(e) });
    }
  },
}));

interface Raw { status: number; retry_after: number | null; body: string }

async function figmaJson<T>(fileKey: string, what: "file" | "images"): Promise<T> {
  const r = await invoke<Raw>("figma_get", { fileKey, what });
  if (r.status < 200 || r.status > 299) throw new Error(figmaError(r));
  try { return JSON.parse(r.body) as T; }
  catch { throw new Error("La respuesta de Figma no se entiende."); }
}

export function figmaError(r: Pick<Raw, "status" | "retry_after">): string {
  if (r.status === 401 || r.status === 403) return "Figma no dejó leer el archivo. Revisa que tu llave siga vigente, tenga el permiso «file_content:read» y que tu cuenta pueda abrir ese archivo.";
  if (r.status === 404) return "Figma no encontró el archivo. Revisa la dirección.";
  if (r.status === 429) return `Figma pide esperar antes de otra lectura${r.retry_after ? ` (${waitText(r.retry_after)})` : ""}. Con un asiento de solo lectura, Figma permite muy pocas al mes.`;
  return `Figma respondió con un error (${r.status}). Inténtalo de nuevo más tarde.`;
}

const waitText = (s: number) => (s < 90 ? `${s} segundos` : s < 5400 ? `${Math.round(s / 60)} minutos` : s < 172_800 ? `${Math.round(s / 3600)} horas` : `${Math.round(s / 86_400)} días`);

async function downloadImages(key: string, refs: string[], alive: () => boolean, progress: (text: string) => void): Promise<Map<string, Asset>> {
  const out = new Map<string, Asset>();
  if (!refs.length) return out;
  progress("Buscando las imágenes…");
  // Si las imágenes fallan se importa lo demás y el resumen lo avisa.
  let urls: Record<string, string> = {};
  try { urls = (await figmaJson<{ meta?: { images?: Record<string, string> } }>(key, "images")).meta?.images ?? {}; } catch { return out; }
  const queue = refs.filter((r) => typeof urls[r] === "string");
  let done = 0;
  const worker = async () => {
    for (let ref = queue.shift(); ref !== undefined && alive(); ref = queue.shift()) {
      try {
        const { mime, data } = await invoke<{ mime: string; data: string }>("figma_image", { url: urls[ref] });
        const src = `data:${mime};base64,${data}`;
        const img = await loadImage(src);
        const { naturalWidth: w, naturalHeight: h } = img;
        if (w >= 1 && h >= 1 && w <= LIMITS.imageSide && h <= LIMITS.imageSide && w * h <= LIMITS.imageArea) out.set(ref, newAsset(src, w, h, mime));
      } catch { /* queda anotado como imagen que no se pudo descargar */ }
      progress(`Descargando imágenes (${++done})…`);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}
