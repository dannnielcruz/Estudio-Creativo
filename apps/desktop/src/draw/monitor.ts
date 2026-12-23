/** El lienzo en un monitor externo (tableta Android). Opción apagada de inicio; cualquier fallo la apaga y ya está. */
import { create } from "zustand";
import { runningInTauri } from "../platform";
import { useApp } from "../store";
import { createMirror, type Send } from "./mirror";

export const monitorSupported = () => runningInTauri() && /Android/i.test(navigator.userAgent);

const invokeNative: Send = async (action, data = "") => {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<boolean>("external_monitor", { action, data });
};

function grabCanvas(): string | null {
  const src = document.querySelector<HTMLCanvasElement>(".viewport .stage canvas");
  if (!src) return null;
  const k = Math.min(1, 1920 / Math.max(src.width, src.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k));
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85).split(",")[1] ?? null;
}

const mirror = createMirror(invokeNative, grabCanvas, () => {
  useMonitor.setState({ on: false });
  useApp.getState().toast("Se perdió el monitor externo.", "info");
});

export const useMonitor = create<{ on: boolean; toggle(): Promise<void>; stop(): void }>((set, get) => ({
  on: false,
  async toggle() {
    if (get().on) { get().stop(); return; }
    const ok = await mirror.start();
    set({ on: ok });
    if (!ok) useApp.getState().toast("No se detectó un monitor externo.", "info");
  },
  stop() { if (get().on) mirror.stop(); set({ on: false }); },
}));

let timer = 0;
/** La avisa el lienzo cada vez que se repinta. Sin monitor no cuesta nada. */
export function canvasPainted() {
  if (!useMonitor.getState().on || timer) return;
  timer = window.setTimeout(() => { timer = 0; mirror.changed(); }, 80);
}
