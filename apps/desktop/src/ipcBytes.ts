/**
 * Entregar archivos a un comando de Rust. En Mac y Windows los bytes viajan en binario. En Android Tauri los
 * convierte en una lista JSON que ocupa decenas de veces más y cierra la app con un video o un proyecto
 * grande: allí se mandan por trozos en base64 a un archivo temporal (`src-tauri/src/ipc_body.rs`).
 */
import { androidApp } from "./platform";

export const CHUNK = 512 * 1024;

function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function invokeBytes<T>(cmd: string, bytes: Uint8Array, headers: Record<string, string> = {}): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  if (!androidApp()) return invoke<T>(cmd, bytes, { headers });
  const id = await invoke<string>("stage_begin");
  try {
    for (let offset = 0; offset < bytes.length; offset += CHUNK)
      await invoke("stage_chunk", { id, offset, data: base64(bytes.subarray(offset, offset + CHUNK)) });
    return await invoke<T>(cmd, new Uint8Array(0), { headers: { ...headers, "x-staged": id, "x-staged-size": String(bytes.length) } });
  } finally {
    await invoke("stage_drop", { id }).catch(() => undefined);
  }
}
