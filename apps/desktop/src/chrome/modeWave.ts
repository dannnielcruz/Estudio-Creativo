import { reducedMotion } from "./flip";
import { useAppearance } from "../appearanceStore";

/** Al cambiar de modo, el color del modo nuevo se expande desde el punto pulsado (solo transform/opacity). */
export function modeWave(from: HTMLElement | null, ws: string) {
  if (!from || reducedMotion() || !useAppearance.getState().tint) return;
  const app = document.querySelector<HTMLElement>(".app");
  if (!app) return;
  const r = from.getBoundingClientRect();
  const a = app.getBoundingClientRect();
  const x = r.left + r.width / 2 - a.left, y = r.top + r.height / 2 - a.top;
  const far = Math.hypot(Math.max(x, a.width - x), Math.max(y, a.height - y));
  const el = document.createElement("div");
  el.className = "mode-wave";
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = `left:${x - far}px;top:${y - far}px;width:${far * 2}px;height:${far * 2}px;--wave:var(--ws-${ws})`;
  app.append(el);
  el.addEventListener("animationend", () => el.remove(), { once: true });
  setTimeout(() => el.remove(), 900);
}
