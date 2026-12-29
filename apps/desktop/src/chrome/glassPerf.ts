/**
 * Fluidez del cristal en este equipo. Mientras la vista del lienzo se mueve (Foto y Vector) se mide el tiempo
 * entre cuadros; con suficiente movimiento, si no se sostiene, se avisa una sola vez para pasar a barras opacas.
 * Se decide al terminar el gesto (nunca a mitad) y no se vuelve atrás solo, para no alternar entre los dos.
 */
import { useApp } from "../store";
import { createMeter } from "./glassMeter";

export const AUTO_KEY = "estudio.glass.auto.v1";
/** La vista se considera quieta tras este tiempo sin cambios. */
const STILL_MS = 120;

export function watchGlassFluency(opts: { active: () => boolean; onSlow: () => void }) {
  if (typeof window === "undefined" || !window.requestAnimationFrame) return;
  let meter = createMeter();
  let lastMove = 0, running = false, idleMs = 1000 / 60;

  /** Cuadro en reposo de esta pantalla: mediana de unos pocos. */
  const measureIdle = () => {
    const gaps: number[] = [];
    let last = 0;
    const step = (t: number) => {
      if (running) return;
      if (last) gaps.push(t - last);
      last = t;
      if (gaps.length < 20) requestAnimationFrame(step);
      else idleMs = Math.min(1000 / 30, gaps.sort((a, b) => a - b)[10]!);
    };
    requestAnimationFrame(step);
  };

  const run = () => {
    running = true;
    let last = 0;
    const step = (t: number) => {
      if (last) meter.frame(t - last);
      last = t;
      if (performance.now() - lastMove < STILL_MS) { requestAnimationFrame(step); return; }
      running = false;
      const slow = meter.slow(idleMs);
      if (slow === null) return;
      meter = createMeter();
      if (slow && opts.active()) {
        opts.onSlow();
        useApp.getState().toast("Barras opacas para mover el lienzo con fluidez. Puedes cambiarlo en Apariencia.", "info");
      }
      else measureIdle();
    };
    requestAnimationFrame(step);
  };

  measureIdle();
  useApp.subscribe((s, prev) => {
    if (s.wsUi === prev.wsUi || (s.workspace !== "foto" && s.workspace !== "vector") || s.workspace !== prev.workspace) return;
    const a = s.wsUi[s.workspace].view, b = prev.wsUi[s.workspace].view;
    // Solo pan, zoom y giro hechos por la persona; el ajuste automático no cuenta.
    if (a.fitted || (a.panX === b.panX && a.panY === b.panY && a.zoom === b.zoom && a.rot === b.rot) || !opts.active()) return;
    lastMove = performance.now();
    if (!running) run();
  });
}
