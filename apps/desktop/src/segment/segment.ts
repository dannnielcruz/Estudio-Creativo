/**
 * Selección automática con modelos locales incluidos en la app (nada sale del equipo): el cielo con PP-MobileSeg
 * y las personas con `person.ts`, el mismo modelo que usa Video.
 */
import { maskCoverage, snapMaskToEdges, resizeMask, type SubjectKind } from "@estudio/document";
import { personMask } from "./person";

export const MODEL_PATH = "models/pp-mobileseg-base-ade20k.onnx";
const SIZE = 512;

export interface Segmentation { data: Uint8ClampedArray; width: number; height: number; coverage: number }

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, { ok(v: { sky: Uint8ClampedArray }): void; fail(e: Error): void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e) => {
    const w = waiting.get(e.data.id); if (!w) return; waiting.delete(e.data.id);
    if (e.data.error) w.fail(new Error(e.data.error)); else w.ok(e.data);
  };
  worker.onerror = (e) => {
    for (const w of waiting.values()) w.fail(new Error(e.message || "No se pudo cargar el modelo"));
    waiting.clear(); worker?.terminate(); worker = null;
  };
  return worker;
}

function draw(src: CanvasImageSource, w: number, h: number): Uint8ClampedArray {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

/**
 * Máscara 0..255 de `kind` en `src` (de `width`×`height`), pegada a los bordes de la imagen.
 * El resultado mide como mucho `maxSide` por su lado largo. `refine: false` es más rápido (video).
 */
export async function segment(src: CanvasImageSource, width: number, height: number, kind: SubjectKind, opts: { maxSide?: number; refine?: boolean } = {}): Promise<Segmentation> {
  const k = Math.min(1, (opts.maxSide ?? 1024) / Math.max(width, height));
  let w = Math.max(1, Math.round(width * k)), h = Math.max(1, Math.round(height * k));
  let data: Uint8ClampedArray;
  if (kind === "person") {
    const found = await personMask(src, width, height, opts.maxSide ?? 1024);
    ({ data, width: w, height: h } = found);
  } else data = resizeMask(await skyProbabilities(src), SIZE, SIZE, w, h);
  if (opts.refine !== false) data = snapMaskToEdges(data, draw(src, w, h), w, h);
  return { data, width: w, height: h, coverage: maskCoverage(data) };
}

async function skyProbabilities(src: CanvasImageSource): Promise<Uint8ClampedArray> {
  const input = draw(src, SIZE, SIZE);
  const id = ++seq;
  const modelUrl = new URL(MODEL_PATH, document.baseURI).href;
  const res = await new Promise<{ sky: Uint8ClampedArray }>((ok, fail) => {
    waiting.set(id, { ok, fail });
    getWorker().postMessage({ id, rgba: input, modelUrl }, [input.buffer]);
  });
  return res.sky;
}
