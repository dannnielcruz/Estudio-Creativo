/** Puente con la grabación de pantalla propia de Android (ScreenRecorder.kt): la vista web de la tablet no puede capturar. */
import { invoke } from "@tauri-apps/api/core";

export interface NativeStatus { state: "idle" | "asking" | "recording" | "done" | "error"; seconds: number; level: number; size: number; error: string; sound: boolean; mic: boolean }

export const native = {
  start: (mic: boolean, sound: boolean, maxSeconds: number) => invoke<void>("screenrec_start", { mic, sound, maxSeconds }),
  status: async (): Promise<NativeStatus> => JSON.parse(await invoke<string>("screenrec_status")),
  stop: () => invoke<void>("screenrec_stop"),
  discard: () => invoke<void>("screenrec_discard"),
  /** Lee el MP4 por trozos: entero no cabe de una vez en un mensaje. */
  async read(size: number): Promise<Blob> {
    const parts: ArrayBuffer[] = [];
    for (let offset = 0; offset < size; ) {
      const chunk = await invoke<ArrayBuffer>("screenrec_read", { offset });
      if (!chunk.byteLength) throw new Error("La grabación llegó incompleta.");
      parts.push(chunk); offset += chunk.byteLength;
    }
    return new Blob(parts, { type: "video/mp4" });
  },
};
