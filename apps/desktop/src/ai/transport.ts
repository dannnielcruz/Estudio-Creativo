/**
 * Transportes de red para los proveedores.
 *  · Escritorio (Tauri): la petición viaja por el comando `ai_http` de Rust, que añade la llave
 *    del llavero del sistema. La interfaz nunca ve la llave y la CSP no permite red externa.
 *  · Navegador (versión web, pruebas): la llave solo vive en memoria de la pestaña y se envía con `fetch`.
 */
import { runningInTauri } from "../platform";
import { b64ToBytes, bytesToB64 } from "./http";
import { AiError, type HttpRequest, type HttpResponse, type Send } from "./types";

const BASES: Record<string, string> = { openai: "https://api.openai.com", stability: "https://api.stability.ai" };

/** Llaves de la sesión en el navegador (nunca en localStorage ni en el proyecto). */
const sessionKeys = new Map<string, string>();

export const isDesktop = runningInTauri;

export async function hasKey(provider: string): Promise<boolean> {
  if (!isDesktop()) return sessionKeys.has(provider);
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<boolean>("ai_key_has", { provider });
}

export async function saveKey(provider: string, key: string): Promise<void> {
  const k = key.trim();
  if (!isDesktop()) {
    if (k.length < 8 || /\s/.test(k)) throw new AiError("La llave no parece válida.", "input");
    sessionKeys.set(provider, k);
    return;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  try { await invoke("ai_key_set", { provider, key: k }); } catch (e) { throw new AiError(String(e), "input"); }
}

export async function clearKey(provider: string): Promise<void> {
  if (!isDesktop()) { sessionKeys.delete(provider); return; }
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("ai_key_clear", { provider });
}

export function makeSend(provider: string, signal?: AbortSignal): Send {
  return isDesktop() ? tauriSend(provider, signal) : webSend(provider, signal);
}

const abortErr = () => new AiError("Cancelado.", "cancel");

function tauriSend(provider: string, signal?: AbortSignal): Send {
  return async (r: HttpRequest): Promise<HttpResponse> => {
    if (signal?.aborted) throw abortErr();
    const { invoke } = await import("@tauri-apps/api/core");
    const request = {
      path: r.path, json: r.json ?? null, fields: r.fields ?? null, accept: r.accept ?? null,
      files: r.files?.map((f) => ({ name: f.name, filename: f.filename, mime: f.mime, data: bytesToB64(f.data) })) ?? null,
    };
    try {
      // `invoke` no se puede cancelar a medias: si la persona cancela, se descarta el resultado.
      const res = await Promise.race([
        invoke<{ status: number; content_type: string; body: string }>("ai_http", { provider, request }),
        new Promise<never>((_, rej) => signal?.addEventListener("abort", () => rej(abortErr()), { once: true })),
      ]);
      return { status: res.status, contentType: res.content_type, body: b64ToBytes(res.body) };
    } catch (e) {
      if (e instanceof AiError) throw e;
      throw new AiError(String(e), "network");
    }
  };
}

function webSend(provider: string, signal?: AbortSignal): Send {
  return async (r) => {
    const key = sessionKeys.get(provider);
    if (!key) throw new AiError("Falta la llave de este proveedor. Agrégala en Ajustes de IA.", "auth");
    const base = BASES[provider];
    if (!base) throw new AiError("Proveedor desconocido.", "input");
    const headers: Record<string, string> = { Authorization: `Bearer ${key}` };
    if (r.accept) headers.Accept = r.accept;
    let body: BodyInit | undefined;
    if (r.files?.length || (r.fields && !r.json)) {
      const f = new FormData();
      for (const [k, v] of Object.entries(r.fields ?? {})) f.append(k, v);
      for (const file of r.files ?? []) f.append(file.name, new Blob([file.data as BlobPart], { type: file.mime }), file.filename);
      body = f;
    } else if (r.json !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(r.json); }
    try {
      const res = await fetch(base + r.path, { method: "POST", headers, body, signal, redirect: "error" });
      return { status: res.status, contentType: res.headers.get("content-type") ?? "", body: new Uint8Array(await res.arrayBuffer()) };
    } catch (e) {
      if ((e as Error).name === "AbortError") throw abortErr();
      throw new AiError("No se pudo conectar con el proveedor. Revisa tu conexión.", "network");
    }
  };
}
