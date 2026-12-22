import { reducedMotion } from "./reduced";

/**
 * Salidas de lo que React desmonta (diálogos, hojas, menús contextuales, avisos): se anima una copia inerte,
 * por el mismo camino por el que entró. La copia no recibe clics ni foco, así que nada espera a la animación.
 * Los canvas, los valores y el scroll se copian para que no parpadee vacía.
 */
const SURFACES = ".modal-scrim:not(.palette-scrim), .vid-modal, .ms-scrim, .menu-sheet, .touch-ctx, .school, .ws-picker, .tool-fly, .font-pop, .toasts > .toast";
const EXIT_MS = 140;

/** Hasta dónde viaja la superficie al irse (`scale` y `translate` no pisan el `transform` que ya tenga). */
function away(el: Element): Keyframe {
  if (el.matches(".menu-sheet")) return { translate: "100% 0" };
  if (el.matches(".school")) return { translate: "0 24px", opacity: 0 };
  if (el.matches(".toast")) return { translate: "0 16px", scale: 0.92, opacity: 0 };
  return { scale: 0.96, opacity: 0 };
}

function copyState(from: Element, to: Element) {
  const src = from.querySelectorAll("canvas, input, textarea, select"), dst = to.querySelectorAll("canvas, input, textarea, select");
  src.forEach((s, i) => {
    const d = dst[i];
    if (s instanceof HTMLCanvasElement && d instanceof HTMLCanvasElement) {
      if (s.width && s.height) d.getContext("2d")?.drawImage(s, 0, 0);
    } else if (s instanceof HTMLInputElement && d instanceof HTMLInputElement) {
      if (s.type !== "file") d.value = s.value;
      d.checked = s.checked;
    } else if (d && "value" in d) (d as HTMLSelectElement).value = (s as HTMLSelectElement).value;
  });
}

function ghost(el: HTMLElement, parent: Element) {
  const copy = el.cloneNode(true) as HTMLElement;
  copyState(el, copy);
  for (const n of [copy, ...copy.querySelectorAll("*")]) for (const a of ["id", "data-testid", "role", "aria-modal", "name"]) n.removeAttribute(a);
  copy.setAttribute("data-ghost", "");
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  parent.appendChild(copy);
  const reduced = reducedMotion();
  const timing = { duration: EXIT_MS, easing: "ease-in", fill: "forwards" as const };
  // El velo solo se funde; la tarjeta de dentro es la que encoge.
  const scrim = copy.matches(".modal-scrim, .vid-modal, .ms-scrim");
  if (scrim && !reduced && copy.firstElementChild) copy.firstElementChild.animate([{ scale: 0.96 }], timing);
  const end = scrim || reduced ? { opacity: 0 } : away(copy);
  const done = () => copy.remove();
  copy.animate([end], timing).finished.then(done, done);
}

export function installExitMotion() {
  new MutationObserver((changes) => {
    for (const c of changes)
      for (const node of c.removedNodes) {
        if (!(node instanceof HTMLElement) || node.isConnected || node.hasAttribute("data-ghost") || !node.matches(SURFACES) || document.hidden) continue;
        const parent = (c.target as Element).isConnected ? (c.target as Element) : (document.querySelector(".app") ?? document.body);
        ghost(node, parent);
      }
  }).observe(document.body, { childList: true, subtree: true });
}
