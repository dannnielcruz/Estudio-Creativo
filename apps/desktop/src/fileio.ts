/**
 * Puente con los comandos de Rust para abrir/guardar proyectos en disco y en carpetas de nube
 * (`src-tauri/src/cloud.rs`). Solo existe en la app de escritorio; en el navegador no se usa.
 * Los archivos se leen y escriben siempre con estos comandos para que el guardado sea atómico y
 * se detecten cambios hechos por fuera (otro equipo, el sincronizador, otra ventana).
 */
import { invokeBytes } from "./ipcBytes";
import { runningInTauri } from "./platform";

/** Firma de un archivo: fecha de modificación (µs) y tamaño. Si cambia, el archivo cambió. */
export interface Stat { mtime: number; size: number }
export type Provider = "icloud" | "onedrive" | "dropbox" | "gdrive";
export interface CloudFolder { id: string; provider: Provider; label: string; path: string }
export interface Entry { name: string; path: string; is_dir: boolean; stat: Stat | null; placeholder: boolean }
export type WriteOutcome = { status: "ok"; stat: Stat } | { status: "conflict"; current: Stat | null };
/** `absent`: el archivo no debe existir · `same`: debe seguir igual a esta firma · `force`: reemplazar sin comprobar. */
export type Expect = { kind: "absent" } | { kind: "same"; sig: Stat } | { kind: "force" };

/** Como `call`, para los comandos que reciben un archivo. */
export async function sendBytes<T>(cmd: string, bytes: Uint8Array, headers: Record<string, string>): Promise<T> {
  try {
    return await invokeBytes<T>(cmd, bytes, headers);
  } catch (e) {
    throw new Error(typeof e === "string" ? e : (e as Error)?.message || "Error del sistema de archivos.", { cause: e });
  }
}

export const desktopFiles = runningInTauri;
/** Abrir, guardar e importar desde la nube. En la tablet solo hay cuenta de Google Drive (sin carpetas sincronizadas). */
export const cloudAvailable = () => runningInTauri();

async function call<T>(cmd: string, args?: unknown, headers?: Record<string, string>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  try {
    return await invoke<T>(cmd, args as never, headers ? { headers } : undefined);
  } catch (e) {
    throw new Error(typeof e === "string" ? e : (e as Error)?.message || "Error del sistema de archivos.", { cause: e });
  }
}

export const cloudFolders = () => call<CloudFolder[]>("cloud_folders");
export const cloudList = (path: string) => call<Entry[]>("cloud_list", { path });
export const cloudScan = (path: string) => call<Entry[]>("cloud_scan", { path });
export const projectStat = (path: string) => call<Stat | null>("project_stat", { path });

export async function projectRead(path: string): Promise<Uint8Array> {
  const r = await call<ArrayBuffer | number[]>("project_read", { path });
  return r instanceof ArrayBuffer ? new Uint8Array(r) : new Uint8Array(r);
}

export function projectWrite(path: string, bytes: Uint8Array, expect: Expect): Promise<WriteOutcome> {
  const headers: Record<string, string> = { "x-path": encodeURIComponent(path), "x-expect": expect.kind };
  if (expect.kind === "same") { headers["x-mtime"] = String(expect.sig.mtime); headers["x-size"] = String(expect.sig.size); }
  return sendBytes<WriteOutcome>("project_write", bytes, headers);
}

export const sameStat = (a: Stat | null, b: Stat | null) => (a === null || b === null ? a === b : a.mtime === b.mtime && a.size === b.size);

/** Carpeta contenedora y nombre con el separador que use la ruta (Mac `/`, Windows `\`). */
export function splitPath(p: string): { dir: string; name: string; sep: string } {
  const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
  if (i < 0) return { dir: "", name: p, sep: "/" };
  return { dir: p.slice(0, i) || p.slice(0, 1), name: p.slice(i + 1), sep: p[i] };
}
export const joinPath = (dir: string, name: string) => {
  const sep = dir.includes("\\") && !dir.includes("/") ? "\\" : "/";
  return dir.endsWith(sep) ? dir + name : dir + sep + name;
};
