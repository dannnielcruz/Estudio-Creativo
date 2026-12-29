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

export const engineAvailable = () => runningInTauri();

const core = () => import("@tauri-apps/api/core");

export async function listModels(): Promise<ModelState[]> {
  return (await core()).invoke<ModelState[]>("speech_models");
}
export async function downloadModel(id: ModelId, onProgress: (bytes: number) => void): Promise<void> {
  const { invoke, Channel } = await core();
  const progress = new Channel<number>();
  progress.onmessage = onProgress;
  await invoke("speech_download", { id, progress });
}
export async function deleteModel(id: ModelId): Promise<void> { await (await core()).invoke("speech_delete", { id }); }
export async function cancelSpeech(): Promise<void> { await (await core()).invoke("speech_cancel"); }
export async function releaseSpeech(): Promise<void> { await (await core()).invoke("speech_release"); }

/** `audio` = PCM mono de 16 kHz. Devuelve palabras con tiempos relativos al tramo. */
export async function transcribeChunk(audio: Float32Array, model: ModelId, language: string, first: boolean): Promise<{ words: Word[]; language: string }> {
  const bytes = new Uint8Array(audio.buffer, audio.byteOffset, audio.byteLength);
  return invokeBytes("speech_transcribe", bytes, { "x-model": model, "x-lang": language, "x-first": first ? "1" : "0" });
}
