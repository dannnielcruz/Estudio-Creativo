/**
 * Actualización automática en Android (en escritorio lo hace el actualizador de Tauri).
 * Al abrir busca una versión nueva, la descarga en segundo plano y avisa con una tarjeta;
 * el usuario solo toca «Instalar». Los pasos de red y la instalación viven en src-tauri/src/android_update.rs.
 */
import { create } from "zustand";
import { runningInTauri } from "./platform";
import { useApp } from "./store";

export type UpdateStage = "idle" | "checking" | "downloading" | "ready" | "waiting" | "installing" | "confirm" | "stalled" | "needs_permission" | "error";

interface UpdateState {
  stage: UpdateStage;
  version: string;
  notes: string;
  progress: number;
  error: string;
  dismissed: boolean;
  /** El APK ya está descargado y verificado: se puede (re)intentar instalar. */
  downloaded: boolean;
  check(manual?: boolean): Promise<void>;
  install(): Promise<void>;
  /** Deja de esperar a que termine el trabajo en curso. */
  stopWaiting(): void;
  /** Vuelve a mostrar la confirmación de Android. */
  reopenConfirm(): Promise<void>;
  /** Descarga el APK con el navegador, para instalarlo a mano. */
  openDownload(): Promise<void>;
  dismiss(): void;
}

export const isAndroid = () => typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent) && runningInTauri();

/** Cuánto se espera una respuesta antes de decir que no avanza. */
export const STALL_MS = 45_000;

/** Número del intento en curso: lo que quede de intentos anteriores se descarta. */
let attempt = 0;

/** Códigos de PackageInstaller en palabras. */
export function installFailure(code: number, detail: string): string {
  const why =
    code === 2 ? "La tablet bloqueó la instalación (Play Protect o el Bloqueador automático de Samsung)."
    : code === 3 ? "Se canceló la instalación."
    : code === 4 ? "Android dice que el archivo no es válido."
    : code === 5 ? "Choca con la versión instalada (otra firma o versión)."
    : code === 6 ? "No hay espacio suficiente en la tablet."
    : code === 7 ? "Esta versión no es compatible con la tablet."
    : "Android no pudo instalar la actualización.";
  return detail ? `${why} (${detail})` : why;
}

export const useUpdate = create<UpdateState>((set, get) => ({
  stage: "idle", version: "", notes: "", progress: 0, error: "", dismissed: false, downloaded: false,

  async check(manual = false) {
    if (!isAndroid() || ["checking", "downloading", "installing"].includes(get().stage)) return;
    const { invoke } = await import("@tauri-apps/api/core");
    const { listen } = await import("@tauri-apps/api/event");
    attempt++;
    set({ stage: "checking", error: "", downloaded: false });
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
      set({ stage: "ready", progress: 1, downloaded: true });
    } catch (e) {
      // La comprobación automática falla en silencio (sin red, sin servidor); la manual lo cuenta.
      set({ stage: manual ? "error" : "idle", error: String(e) });
      if (manual) useApp.getState().toast(String(e), "error");
    } finally { off(); }
  },

  async install() {
    const { version, stage, downloaded } = get();
    if (!downloaded || !["ready", "needs_permission", "confirm", "stalled", "error"].includes(stage)) return;
    const id = ++attempt;
    const current = () => id === attempt;
    const { invoke } = await import("@tauri-apps/api/core");
    const { prepareForUpdate, unlockAfterUpdate } = await import("./desktopUpdate");
    set({ stage: "installing", error: "" });
    // Cubre todo lo que puede quedarse sin contestar: guardar, copiar el APK y la respuesta de Android.
    const watchdog = setTimeout(() => { if (current() && get().stage === "installing") set({ stage: "stalled" }); }, STALL_MS);
    const fail = (error: string) => { unlockAfterUpdate(); set({ stage: "error", error }); };
    try {
      // El proyecto queda guardado antes de que Android reinicie la app; si hay un trabajo en curso, se espera.
      const prepared = await prepareForUpdate();
      if (!current()) return;
      if (prepared.status === "busy") {
        set({ stage: "waiting", error: prepared.detail });
        await waitUntilIdle(() => current() && get().stage === "waiting");
        if (current() && get().stage === "waiting") set({ stage: "ready", error: "" });
        return;
      }
      if (prepared.status === "error") throw new Error(`Tu proyecto no se pudo guardar, así que no se instaló. ${prepared.detail}`);
      const r = await invoke<string>("app_update_install", { version });
      if (!current()) return;
      if (r === "needs_permission") { set({ stage: "needs_permission" }); return; }
      // Android contesta después (o nunca): se le pregunta hasta que diga algo definitivo.
      while (current()) {
        await new Promise((res) => setTimeout(res, 1000));
        const status = await invoke<string>("app_update_status");
        if (!current() || status === "success") return;
        if (status === "confirm") set({ stage: "confirm" });
        const failed = /^failed:(\d+):(.*)$/s.exec(status);
        if (failed) return fail(installFailure(Number(failed[1]), failed[2]));
      }
    } catch (e) {
      if (current()) fail(e instanceof Error ? e.message : String(e));
    } finally { clearTimeout(watchdog); }
  },

  stopWaiting() { if (get().stage === "waiting") set({ stage: "ready", error: "" }); },

  async reopenConfirm() {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      if ((await invoke<string>("app_update_confirm")) === "none") await get().install();
    } catch (e) { useApp.getState().toast(String(e), "error"); }
  },

  async openDownload() {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("app_update_browser");
    } catch (e) { useApp.getState().toast(String(e), "error"); }
  },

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
