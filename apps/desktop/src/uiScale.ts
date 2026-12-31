/**
 * Tamaño de la interfaz: agranda o achica toda la app como el «escalado de interfaz» del sistema.
 * En Mac y Windows lo hace la propia vista web (Tauri `setZoom`); en la tablet (y en el navegador) la etiqueta
 * `viewport`. En los dos casos cambia el ancho útil, así que la app se reacomoda sola y los punteros no se descuadran.
 */
import { androidApp, runningInTauri } from "./platform";

export const UI_SCALES = [0.9, 1, 1.15, 1.3] as const;
export type UiScale = (typeof UI_SCALES)[number];
export const isUiScale = (v: unknown): v is UiScale => (UI_SCALES as readonly unknown[]).includes(v);
export const scaleLabel = (s: number) => `${Math.round(s * 100)} %`;

/** Ancho y alto mínimos, en puntos CSS, con los que cada disposición cabe entera. */
export const MIN_DESKTOP = { width: 1000, height: 620 };
export const MIN_TOUCH = { width: 700, height: 560 };

/** El tamaño que de verdad se aplica: nunca deja menos espacio del mínimo (una ventana chica lo recorta). */
export function effectiveScale(chosen: number, width: number, height: number, min: { width: number; height: number }): number {
  if (chosen <= 1 || !width || !height) return chosen;
  return Math.max(1, Math.min(chosen, Math.floor(Math.min(width / min.width, height / min.height) * 100) / 100));
}

let applied = 1;
/** Aumento aplicado por la etiqueta `viewport`: los lienzos lo necesitan para seguir nítidos. */
let cssZoom = 1;
export const appliedScale = () => applied;
export const pixelRatio = () => (window.devicePixelRatio || 1) * cssZoom;

const setViewportScale = () => !runningInTauri() || androidApp();

function setViewport(scale: number) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta) return;
  meta.content = scale === 1
    ? "width=device-width, initial-scale=1.0"
    : `initial-scale=${scale}, minimum-scale=${scale}, maximum-scale=${scale}`;
}

/** Aplica el tamaño elegido y devuelve el que quedó. */
export async function applyUiScale(chosen: number): Promise<number> {
  if (typeof document === "undefined") return chosen;
  if (setViewportScale()) {
    // El ancho real no cambia con el aumento: es el ancho útil por el aumento que ya hay.
    const min = window.matchMedia?.("(pointer: coarse)").matches || androidApp() ? MIN_TOUCH : MIN_DESKTOP;
    const next = effectiveScale(chosen, window.innerWidth * cssZoom, window.innerHeight * cssZoom, min);
    if (next !== cssZoom) { cssZoom = next; setViewport(next); }
    applied = next;
  } else {
    try {
      const [{ getCurrentWindow }, { getCurrentWebview }] = await Promise.all([import("@tauri-apps/api/window"), import("@tauri-apps/api/webview")]);
      const win = getCurrentWindow();
      const size = (await win.innerSize()).toLogical(await win.scaleFactor());
      const next = effectiveScale(chosen, size.width, size.height, MIN_DESKTOP);
      if (next !== applied) { await getCurrentWebview().setZoom(next); applied = next; }
    } catch (e) {
      console.error("No se pudo cambiar el tamaño de la interfaz", e);
    }
  }
  document.documentElement.dataset.uiScale = String(applied);
  return applied;
}
