/// <reference lib="webworker" />
/** Corre PP-MobileSeg fuera del hilo de la interfaz. Entra una imagen 512×512 y sale la probabilidad de cielo (las personas van con person.ts). */
import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";

const SIZE = 512, SKY = 2;
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
let session: Promise<ort.InferenceSession> | null = null;

function load(modelUrl: string) {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm: wasmUrl };
  session ??= ort.InferenceSession.create(modelUrl, { executionProviders: ["wasm"] });
  session.catch(() => { session = null; });
  return session;
}

self.onmessage = async (e: MessageEvent<{ id: number; rgba: Uint8ClampedArray; modelUrl: string }>) => {
  const { id, rgba, modelUrl } = e.data;
  try {
    const s = await load(modelUrl);
    const n = SIZE * SIZE, x = new Float32Array(3 * n);
    for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) x[c * n + i] = (rgba[i * 4 + c] / 255 - MEAN[c]) / STD[c];
    const res = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", x, [1, 3, SIZE, SIZE]) });
    const logits = res[s.outputNames[0]].data as Float32Array; const classes = logits.length / n;
    const sky = new Uint8ClampedArray(n);
    for (let i = 0; i < n; i++) {
      let max = -Infinity; for (let c = 0; c < classes; c++) max = Math.max(max, logits[c * n + i]);
      let sum = 0; for (let c = 0; c < classes; c++) sum += Math.exp(logits[c * n + i] - max);
      sky[i] = (Math.exp(logits[SKY * n + i] - max) / sum) * 255;
    }
    self.postMessage({ id, sky }, { transfer: [sky.buffer] });
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
