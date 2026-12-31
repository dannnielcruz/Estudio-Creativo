/** Puente con el motor de voz en Rust (`src-tauri/src/speech.rs`). Solo existe en la app instalada. */
import { invokeBytes } from "../../ipcBytes";
import { runningInTauri } from "../../platform";
import type { Word } from "@estudio/document";

export type ModelId = "base" | "small" | "turbo";
export interface ModelState { id: ModelId; bytes: number; downloaded: boolean }

export const MODEL_INFO: Record<ModelId, { name: string; hint: string }> = {
  base: { name: "Rápido", hint: "Para borradores y equipos modestos; se equivoca más." },
  small: { name: "Equilibrado", hint: "Buena precisión en español. Recomendado." },
  turbo: { name: "Preciso", hint: "El mejor oído para audios difíciles; pide más memoria y tarda varias veces más, sobre todo en la tablet." },
};

/** En la copia para agentes no hay Tauri: el paquete pone el mismo motor detrás de esta dirección. */
let inCopy = false;
export async function detectCopyEngine() { inCopy = (await fetch("/speech").catch(() => null))?.ok ?? false; }
export const engineAvailable = () => inCopy || runningInTauri();

const core = () => import("@tauri-apps/api/core");

export async function listModels(): Promise<ModelState[]> {
  // En la copia el paquete baja el modelo al usarlo.
  if (inCopy) return [{ id: "base", bytes: 59_707_625, downloaded: true }, { id: "small", bytes: 190_085_487, downloaded: true }];
  return (await core()).invoke<ModelState[]>("speech_models");
}
export async function downloadModel(id: ModelId, onProgress: (bytes: number) => void): Promise<void> {
  const { invoke, Channel } = await core();
  const progress = new Channel<number>();
  progress.onmessage = onProgress;
  await invoke("speech_download", { id, progress });
}
export async function deleteModel(id: ModelId): Promise<void> { await (await core()).invoke("speech_delete", { id }); }
export async function cancelSpeech(): Promise<void> { if (!inCopy) await (await core()).invoke("speech_cancel"); }
export async function releaseSpeech(): Promise<void> { if (!inCopy) await (await core()).invoke("speech_release"); }

/** `audio` = PCM mono de 16 kHz. Devuelve palabras con tiempos relativos al tramo. */
export async function transcribeChunk(audio: Float32Array, model: ModelId, language: string, first: boolean): Promise<{ words: Word[]; language: string }> {
  const bytes = new Uint8Array(audio.buffer, audio.byteOffset, audio.byteLength);
  if (inCopy) {
    const response = await fetch(`/speech?model=${model}&lang=${language}`, { method: "POST", body: bytes.slice() });
    if (!response.ok) throw new Error(await response.text());
    return response.json();
  }
  return invokeBytes("speech_transcribe", bytes, { "x-model": model, "x-lang": language, "x-first": first ? "1" : "0" });
}
