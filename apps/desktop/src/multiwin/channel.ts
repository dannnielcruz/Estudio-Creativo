/**
 * Canal entre ventanas (ADR 0056). En Tauri usa los eventos de la app (llegan a todas las webviews);
 * en el navegador (y en las pruebas E2E con dos páginas) usa BroadcastChannel.
 */
import { runningInTauri } from "../platform";

export interface SyncMsg { t: string; doc: string; from: string; to?: string; [k: string]: unknown }
export interface Channel { post(m: SyncMsg): void; listen(fn: (m: SyncMsg) => void): void; close(): void }

const NAME = "estudio-sync";

export function openChannel(name: string = NAME): Channel {
  const listeners: ((m: SyncMsg) => void)[] = [];
  const emit = (m: SyncMsg) => { for (const l of listeners) l(m); };
  if (runningInTauri()) {
    let ready: Promise<{ emit: (e: string, p: unknown) => Promise<void> }> | null = null;
    let unlisten: (() => void) | null = null;
    ready = import("@tauri-apps/api/event").then(async (ev) => {
      unlisten = await ev.listen<SyncMsg>(name, (e) => emit(e.payload));
      return { emit: (n: string, p: unknown) => ev.emit(n, p) };
    });
    return {
      post: (m) => { void ready!.then((r) => r.emit(name, m)); },
      listen: (fn) => { listeners.push(fn); },
      close: () => { unlisten?.(); },
    };
  }
  const bc = new BroadcastChannel(name);
  bc.onmessage = (e) => emit(e.data as SyncMsg);
  return { post: (m) => bc.postMessage(m), listen: (fn) => { listeners.push(fn); }, close: () => bc.close() };
}
