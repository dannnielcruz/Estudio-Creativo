/**
 * Antes de instalar una actualización (ADR 0066): avisar de trabajos en curso, guardar de verdad y anotar
 * qué había abierto. En escritorio Rust (src-tauri/src/update_prep.rs) lo pide a todas las ventanas y solo
 * instala si todas contestan «ok»; en Android lo llama androidUpdate.ts.
 */
import { create } from "zustand";
import { useAi } from "./ai/aiStore";
import { trackedTasks } from "./busy";
import { useContent } from "./content/contentStore";
import { useTimelapse } from "./draw/timelapse";
import { useFile } from "./fileStore";
import { isContentUri, runningInTauri } from "./platform";
import { useRaw } from "./rawImport";
import { tabList, useApp } from "./store";
import { rememberForUpdate, forgetUpdate } from "./updateSession";
import { useSubs } from "./video/subtitles/subtitleStore";

/** Pantalla de espera mientras se instala: evita cambios que ya no entrarían en el guardado. */
export const useUpdateLock = create<{ locked: boolean }>(() => ({ locked: false }));

/** Nombres (sin repetir) de lo que se perdería al reiniciar ahora. */
export function runningTasks(): string[] {
  const out = new Set(trackedTasks());
  if (useAi.getState().busy) out.add("una generación con IA");
  if (useContent.getState().busy) out.add("una exportación");
  if (useRaw.getState().busy) out.add("un revelado RAW");
  const subs = useSubs.getState();
  if (subs.progress !== null) out.add("una transcripción de subtítulos");
  if (subs.download) out.add("la descarga de un modelo de subtítulos");
  if (useTimelapse.getState().busy) out.add("un video del proceso de dibujo");
  if (useTimelapse.getState().recording) out.add("una grabación del proceso de dibujo");
  return [...out];
}

export type Prepared = { status: "ok"; paths: string[] } | { status: "busy"; detail: string } | { status: "error"; detail: string };

const isSecondWindow = () => new URLSearchParams(location.search).size > 0;

/** `probe`: solo mirar si hay algo en curso, sin guardar ni bloquear. */
export async function prepareForUpdate(probe = false): Promise<Prepared> {
  const busy = runningTasks();
  if (busy.length) return { status: "busy", detail: busy.join(", ") };
  if (probe) return { status: "ok", paths: [] };
  try {
    await useApp.getState().saveAll();
  } catch (e) {
    return { status: "error", detail: (e as Error).message };
  }
  const { doc, screen, workspace, readOnly } = useApp.getState();
  const ref = useFile.getState().ref;
  if (!isSecondWindow() && doc && screen === "editor" && !readOnly) {
    rememberForUpdate({ id: doc.id, workspace, tabs: tabList().map((t) => t.id), ref });
  }
  return { status: "ok", paths: ref && !ref.remote && !isContentUri(ref.path) ? [ref.path] : [] };
}

export function unlockAfterUpdate() {
  forgetUpdate();
  useUpdateLock.setState({ locked: false });
}

/** Escritorio: atiende las peticiones de Rust. Devuelve cómo dejar de escuchar. */
export function startDesktopUpdateListener(): () => void {
  if (!runningInTauri() || /Android/i.test(navigator.userAgent)) return () => {};
  const offs: (() => void)[] = [];
  let stopped = false;
  void (async () => {
    const { invoke } = await import("@tauri-apps/api/core");
    const { listen } = await import("@tauri-apps/api/event");
    const ask = await listen<{ id: number; probe: boolean }>("update-prepare", async ({ payload }) => {
      let reply: Prepared;
      try {
        reply = await prepareForUpdate(payload.probe);
      } catch (e) {
        reply = { status: "error", detail: String((e as Error).message ?? e) };
      }
      if (reply.status === "ok" && !payload.probe) useUpdateLock.setState({ locked: true });
      await invoke("update_prepare_reply", { id: payload.id, reply }).catch(() => undefined);
    });
    const cancel = await listen("update-cancel", () => unlockAfterUpdate());
    if (stopped) { ask(); cancel(); } else offs.push(ask, cancel);
  })();
  return () => { stopped = true; offs.forEach((f) => f()); };
}
