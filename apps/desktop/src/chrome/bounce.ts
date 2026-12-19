import { play } from "./sound";

/** Rebote suave de la fila de una capa recién soltada (transform; respeta reduced-motion vía CSS). */
export function bounceRow(id: string) {
  play("drop");
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>(`[data-flip="${CSS.escape(id)}"]`);
    if (!el) return;
    el.classList.remove("dropped"); void el.offsetWidth; el.classList.add("dropped");
    el.addEventListener("animationend", () => el.classList.remove("dropped"), { once: true });
  }));
}
