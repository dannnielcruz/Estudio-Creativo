import { create } from "zustand";
import { cropDocument, getLayer, type RasterLayer } from "@estudio/document";
import { useApp } from "../store";
import { bounds, contextPad, expansion, intersect, pad, rectOf, type Expand, type Rect } from "./geometry";
import { bytesToCanvas, buildMasks, canvasToBytes, clipToHoles, compositeRegion, fitRect, layerImage, placeAsLayer, previewUrl } from "./imaging";
import { getProvider } from "./providers";
import { loadSettings, modelFor, saveSettings, type AiSettings } from "./settings";
import { clearKey, hasKey, makeSend, saveKey } from "./transport";
import { AiError, type AiOp, type ImageBytes } from "./types";

export type AiMode = "generate" | "fill" | "expand" | "background" | "variations";
export const MODE_OP: Record<AiMode, AiOp> = { generate: "generate", fill: "fill", expand: "fill", background: "removeBackground", variations: "variations" };

export interface AiResult { id: number; url: string; apply(): void }

interface AiState {
  open: boolean;
  view: "make" | "settings";
  mode: AiMode;
  prompt: string;
  count: number;
  expand: Expand;
  busy: boolean;
  error: string | null;
  results: AiResult[];
  used: Set<number>;
  settings: AiSettings;
  /** `null` = aún no se consultó. */
  keyReady: Record<string, boolean | null>;
  openDialog(mode?: AiMode): void;
  close(): void;
  set(p: Partial<Pick<AiState, "mode" | "prompt" | "count" | "view" | "expand">>): void;
  setSettings(p: Partial<AiSettings>): void;
  refreshKey(provider?: string): Promise<void>;
  connect(provider: string, key: string): Promise<void>;
  disconnect(provider: string): Promise<void>;
  run(): Promise<void>;
  cancel(): void;
  use(i: number): void;
}

let abort: AbortController | null = null;
let seq = 0;

const DEFAULT_FILL = "Fill the masked area seamlessly so it blends naturally with the rest of the image: same lighting, perspective, texture and style.";

export const useAi = create<AiState>((set, get) => ({
  open: false, view: "make", mode: "generate", prompt: "", count: 2,
  expand: { top: 0, right: 256, bottom: 0, left: 256 },
  busy: false, error: null, results: [], used: new Set(),
  settings: loadSettings(), keyReady: {},

  openDialog(mode) {
    set({ open: true, error: null, ...(mode ? { mode, view: "make" as const } : {}) });
    void get().refreshKey();
  },
  close() { get().cancel(); set({ open: false, results: [], used: new Set(), error: null }); },
  set(p) { set(p.mode && p.mode !== get().mode ? { ...p, results: [], used: new Set(), error: null } : p); },
  setSettings(p) { const s = { ...get().settings, ...p }; saveSettings(s); set({ settings: s }); void get().refreshKey(s.provider); },

  async refreshKey(provider) {
    const id = provider ?? get().settings.provider;
    try { const ok = await hasKey(id); set((s) => ({ keyReady: { ...s.keyReady, [id]: ok } })); } catch { set((s) => ({ keyReady: { ...s.keyReady, [id]: false } })); }
  },
  async connect(provider, key) {
    try { await saveKey(provider, key); set({ error: null }); await get().refreshKey(provider); } catch (e) { set({ error: (e as Error).message }); throw e; }
  },
  async disconnect(provider) { await clearKey(provider); await get().refreshKey(provider); },

  cancel() { abort?.abort(); abort = null; set({ busy: false }); },
  use(i) {
    const r = get().results[i]; if (!r) return;
    r.apply();
    set((s) => ({ used: new Set(s.used).add(r.id) }));
    useApp.getState().toast("Imagen añadida como capa nueva.");
  },

  async run() {
    const st = get(); const app = useApp.getState(); const doc = app.doc;
    if (st.busy || !doc || app.readOnly) return;
    const provider = getProvider(st.settings.provider);
    const model = modelFor(st.settings, provider.id);
    const op = MODE_OP[st.mode];
    if (!provider.capabilities[op]) { set({ error: `${provider.label} no ofrece esta función. Elige otro proveedor en Ajustes.` }); return; }
    const prompt = st.prompt.trim();
    if (st.mode === "generate" && prompt.length < 2) { set({ error: "Describe la imagen que quieres crear." }); return; }
    if (st.mode === "variations" && provider.id === "stability" && prompt.length < 2) { set({ error: "Describe en una frase qué debe conservar o cambiar la variación." }); return; }

    abort = new AbortController();
    const ctl = abort;
    set({ busy: true, error: null, results: [], used: new Set() });
    const send = makeSend(provider.id, ctl.signal);
    const quality = st.settings.quality;
    try {
      let results: AiResult[] = [];
      const wrap = async (imgs: ImageBytes[], build: (c: HTMLCanvasElement) => () => void): Promise<AiResult[]> =>
        Promise.all(imgs.map(async (img) => { const c = await bytesToCanvas(img); return { id: ++seq, url: previewUrl(c), apply: build(c) }; }));

      if (st.mode === "generate") {
        const size = provider.workSize(doc.width, doc.height, "generate");
        const imgs = await provider.generate({ prompt, size, n: st.count, quality }, send, model);
        results = await wrap(imgs, (c) => () => { const r = fitRect(doc, c.width, c.height); placeAsLayer(c, { name: "Imagen IA", rect: r, label: "Crear con IA" }); });
      } else if (st.mode === "fill" || st.mode === "expand") {
        let workDoc = doc; let holes: Rect[]; let expandTo: Rect | null = null;
        if (st.mode === "fill") {
          const sel = app.selection ? intersect(rectOf(app.selection), { x: 0, y: 0, width: doc.width, height: doc.height }) : null;
          if (!sel || sel.width < 8 || sel.height < 8) throw new AiError("Haz primero una selección en Foto con la herramienta de selección.", "input");
          holes = [sel];
        } else {
          const e = st.expand;
          if (!(e.top || e.right || e.bottom || e.left)) throw new AiError("Elige cuánto quieres ampliar y hacia qué lados.", "input");
          const x = expansion(doc.width, doc.height, e);
          expandTo = x.crop; holes = x.holes; workDoc = cropDocument(doc, x.crop);
          if (Math.max(workDoc.width, workDoc.height) > 8192) throw new AiError("El lienzo ampliado sería demasiado grande (máximo 8192 px por lado).", "input");
        }
        const bbox = bounds(holes);
        const region = pad(bbox, contextPad(bbox), { x: 0, y: 0, width: workDoc.width, height: workDoc.height });
        const size = provider.workSize(region.width, region.height, "fill");
        const img = await canvasToBytes(await compositeRegion(workDoc, region, size));
        const masks = await buildMasks(size, holes, region);
        const imgs = await provider.fill({ prompt: prompt || DEFAULT_FILL, image: img, mask: masks.alpha, maskWhite: masks.white, size, n: st.count, quality }, send, model);
        const label = st.mode === "fill" ? "Rellenar con IA" : "Expandir con IA";
        results = await wrap(imgs, (c) => () => {
          const piece = clipToHoles(c, region, holes, bbox);
          placeAsLayer(piece, { name: st.mode === "fill" ? "Relleno IA" : "Expansión IA", rect: bbox, label, expandTo });
        });
      } else {
        // quitar fondo / variaciones: parten de la capa raster activa (o de toda la composición)
        const layer = getLayer(doc, app.activeLayerId);
        const raster = layer?.kind === "raster" && layer.assetId ? (layer as RasterLayer) : null;
        if (st.mode === "background" && !raster) throw new AiError("Selecciona la capa de imagen a la que quieres quitarle el fondo.", "input");
        const target: Rect = raster ? { x: raster.x, y: raster.y, width: raster.width, height: raster.height } : { x: 0, y: 0, width: doc.width, height: doc.height };
        const size = provider.workSize(target.width, target.height, op);
        const canvas = raster ? layerImage(raster, size) : await compositeRegion(doc, target, size);
        if (!canvas) throw new AiError("Esa capa aún no tiene imagen.", "input");
        const image = await canvasToBytes(canvas);
        if (st.mode === "background") {
          const imgs = await provider.removeBackground({ image, size }, send, model);
          results = await wrap(imgs, (c) => () => placeAsLayer(c, { name: `${raster!.name} (sin fondo)`, rect: target, label: "Quitar fondo con IA", hideId: raster!.id, aboveId: raster!.id }));
        } else {
          const imgs = await provider.variations({ prompt, image, size, n: st.count, quality }, send, model);
          results = await wrap(imgs, (c) => () => placeAsLayer(c, { name: `${raster?.name ?? "Variación"} (variación)`, rect: target, label: "Variación con IA", aboveId: raster?.id ?? null }));
        }
      }
      if (ctl.signal.aborted) return;
      set({ results, busy: false });
    } catch (e) {
      if (ctl.signal.aborted || (e instanceof AiError && e.kind === "cancel")) { set({ busy: false }); return; }
      set({ busy: false, error: e instanceof AiError ? e.message : "No se pudo completar la operación. Inténtalo de nuevo." });
    } finally { if (abort === ctl) abort = null; }
  },
}));

declare global { interface Window { __ai?: typeof useAi } }
if (import.meta.env.DEV && typeof window !== "undefined") window.__ai = useAi;
