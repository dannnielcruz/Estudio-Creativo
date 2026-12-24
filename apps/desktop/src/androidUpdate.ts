/**
 * Actualización automática en Android (en escritorio lo hace el actualizador de Tauri).
 * Al abrir busca una versión nueva, la descarga en segundo plano y avisa con una tarjeta;
 * el usuario solo toca «Instalar». Los pasos de red y la instalación viven en src-tauri/src/android_update.rs.
 */
import { create } from "zustand";
import { runningInTauri } from "./platform";
import { useApp } from "./store";

export type UpdateStage = "idle" | "checking" | "downloading" | "ready" | "waiting" | "installing" | "needs_permission" | "error";

interface UpdateState {
  stage: UpdateStage;
  version: string;
  notes: string;
  progress: number;
  error: string;
  dismissed: boolean;
  check(manual?: boolean): Promise<void>;
  install(): Promise<void>;
  /** Deja de esperar a que termine el trabajo en curso. */
  stopWaiting(): void;
  dismiss(): void;
}

export const isAndroid = () => typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent) && runningInTauri();

export const useUpdate = create<UpdateState>((set, get) => ({
  stage: "idle", version: "", notes: "", progress: 0, error: "", dismissed: false,

  async check(manual = false) {
    if (!isAndroid() || ["checking", "downloading", "installing"].includes(get().stage)) return;
    const { invoke } = await import("@tauri-apps/api/core");
    const { listen } = await import("@tauri-apps/api/event");
    set({ stage: "checking", error: "" });
    let off = () => {};
    try {
      const info = await invoke<{ version: string; notes: string } | null>("app_update_check");
      if (!info) {
        set({ stage: "idle" });
        if (manual) useApp.getState().toast("Ya tienes la última versión.");
        return;
      }
      set({ stage: "downloading", version: info.version, notes: info.notes, progress: 0, dismissed: false });
      off = await listen<number>("app-update-progress", (e) => set({ progress: e.payload }));
      await invoke("app_update_download", { version: info.version });
      set({ stage: "ready", progress: 1 });
    } catch (e) {
      // La comprobación automática falla en silencio (sin red, sin servidor); la manual lo cuenta.
      set({ stage: manual ? "error" : "idle", error: String(e) });
      if (manual) useApp.getState().toast(String(e), "error");
    } finally { off(); }
  },

  async install() {
    const { version, stage } = get();
    if (stage !== "ready" && stage !== "needs_permission") return;
    const { invoke } = await import("@tauri-apps/api/core");
    const { prepareForUpdate } = await import("./desktopUpdate");
    set({ stage: "installing", error: "" });
    try {
      // El proyecto queda guardado antes de que Android reinicie la app; si hay un trabajo en curso, se espera.
      const prepared = await prepareForUpdate();
      if (prepared.status === "busy") {
        set({ stage: "waiting", error: prepared.detail });
        await waitUntilIdle(() => get().stage === "waiting");
        if (get().stage === "waiting") set({ stage: "ready", error: "" });
        return;
      }
      if (prepared.status === "error") throw new Error(`Tu proyecto no se pudo guardar, así que no se instaló. ${prepared.detail}`);
      const r = await invoke<string>("app_update_install", { version });
      set({ stage: r === "needs_permission" ? "needs_permission" : "installing" });
    } catch (e) { set({ stage: "error", error: e instanceof Error ? e.message : String(e) }); }
  },

  stopWaiting() { if (get().stage === "waiting") set({ stage: "ready", error: "" }); },

  dismiss() { set({ dismissed: true }); },
}));

async function waitUntilIdle(stillWanted: () => boolean) {
  const { runningTasks } = await import("./desktopUpdate");
  while (stillWanted() && runningTasks().length) await new Promise((r) => setTimeout(r, 1000));
}

/** Comprobación al abrir (con un respiro para no competir con el arranque). Devuelve cómo cancelar. */
export function startAndroidUpdates(): () => void {
  if (!isAndroid()) return () => {};
  const t = setTimeout(() => void useUpdate.getState().check(false), 8000);
  return () => clearTimeout(t);
}
