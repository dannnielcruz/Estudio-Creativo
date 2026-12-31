/** Puente con los grabadores propios de Android (ScreenRecorder.kt) y Mac (screenrec/mac.rs): su vista web no puede capturar. */
import { invoke } from "@tauri-apps/api/core";

export interface NativeStatus { state: "idle" | "asking" | "recording" | "done" | "error"; seconds: number; level: number; size: number; error: string; sound: boolean; mic: boolean }

export const native = {
  /** Pantallas y ventanas que se pueden elegir en Mac: [identificador, nombre]. */
  sources: () => invoke<[string, string][]>("screenrec_sources"),
  start: (source: string, mic: boolean, sound: boolean, maxSeconds: number) => invoke<void>("screenrec_start", { source, mic, sound, maxSeconds }),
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
