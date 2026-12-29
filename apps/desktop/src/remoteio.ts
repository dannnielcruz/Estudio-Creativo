/**
 * Puente con las cuentas de nube conectadas por OAuth (`src-tauri/src/accounts.rs`). La interfaz
 * nunca ve tokens ni habla con la red: solo pide listar, bajar y subir a Rust, que usa el llavero
 * del sistema. En la tablet, Google Drive lo autoriza Android (`google_native.rs`).
 */
import { invokeBytes } from "./ipcBytes";
import { runningInTauri } from "./platform";

export type RemoteProvider = "gdrive" | "onedrive" | "dropbox";
export interface ProviderInfo { provider: RemoteProvider; label: string; configured: boolean }
export interface Account { id: string; provider: RemoteProvider; name: string }
export interface RemoteEntry { id: string; name: string; is_dir: boolean; size: number | null; modified: string | null; rev: string | null }
export interface RemoteMeta { id: string; name: string; size: number; rev: string }
/** `absent`: no debe existir · `same`: debe seguir en esta revisión · `force`: reemplazar sin comprobar. */
export type RemoteExpect = { kind: "absent" } | { kind: "same"; rev: string } | { kind: "force" };
export type RemoteOutcome = { status: "ok"; id: string; rev: string } | { status: "conflict"; current: string | null };

/** Error de las cuentas; `reauth` = la sesión caducó y hay que volver a conectar. */
export class RemoteError extends Error {
  reauth: boolean;
  constructor(message: string, reauth = false) { super(message); this.reauth = reauth; }
}

export const accountsAvailable = runningInTauri;

async function call<T>(cmd: string, args?: unknown, headers?: Record<string, string>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  try {
    return await (args instanceof Uint8Array ? invokeBytes<T>(cmd, args, headers) : invoke<T>(cmd, args as never));
  } catch (e) {
    const m = typeof e === "string" ? e : (e as Error)?.message || "Error al hablar con la nube.";
    throw m.startsWith("REAUTH:") ? new RemoteError(m.slice(7), true) : new RemoteError(m);
  }
}

export const listProviders = () => call<ProviderInfo[]>("accounts_providers");
export const listAccounts = () => call<Account[]>("accounts_list");
export const connectAccount = (provider: RemoteProvider) => call<Account>("account_connect", { provider });
export const cancelConnect = () => call<void>("account_cancel_connect");
export const disconnectAccount = (account: string) => call<void>("account_disconnect", { account });
export const remoteList = (account: string, parent: string | null, projectsOnly: boolean) => call<RemoteEntry[]>("remote_list", { account, parent, projectsOnly });
export const remoteStat = (account: string, id: string) => call<RemoteMeta | null>("remote_stat", { account, id });

export async function remoteRead(account: string, id: string): Promise<Uint8Array> {
  const r = await call<ArrayBuffer | number[]>("remote_read", { account, id });
  return r instanceof ArrayBuffer ? new Uint8Array(r) : new Uint8Array(r);
}

export function remoteWrite(account: string, t: { parent: string | null; name: string; id?: string }, expect: RemoteExpect, bytes: Uint8Array): Promise<RemoteOutcome> {
  const h: Record<string, string> = { "x-account": account, "x-name": encodeURIComponent(t.name), "x-expect": expect.kind };
  if (t.parent) h["x-parent"] = encodeURIComponent(t.parent);
  if (t.id) h["x-id"] = encodeURIComponent(t.id);
  if (expect.kind === "same") h["x-rev"] = encodeURIComponent(expect.rev);
  return call<RemoteOutcome>("remote_write", bytes, h);
}
