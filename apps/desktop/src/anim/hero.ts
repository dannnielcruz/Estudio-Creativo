import { useApp } from "../store";
import { reducedMotion } from "./reduced";
import { springTiming } from "./tokens";

/**
 * §3.5: la miniatura de un proyecto reciente crece hasta el lienzo al abrirlo y regresa a su sitio al volver al Inicio.
 * Solo observa el cambio de pantalla: la apertura nunca espera a la animación.
 */
const STAGE = ".ws .stage, .ws .mo-stage, .ws canvas";
const thumb = (id: string) => document.querySelector<HTMLImageElement>(`.recent[data-flip="${CSS.escape(id)}"] .thumb img`);

/** Imagen flotante que viaja de un rectángulo a otro (solo `transform` y `opacity`). */
function fly(src: string, from: DOMRect, to: () => DOMRect | null, fadeAtEnd: boolean) {
  const img = document.createElement("img");
  img.src = src;
  img.alt = "";
  img.className = "hero-ghost";
  img.setAttribute("aria-hidden", "true");
  Object.assign(img.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  document.body.appendChild(img);
  let tries = 0;
  const go = () => {
    const r = to();
    if ((!r || !r.width) && ++tries < 40) return void requestAnimationFrame(go);
    if (!r || !r.width) return img.remove();
    // La imagen conserva su proporción dentro del destino.
    const k = Math.min(r.width / from.width, r.height / from.height);
    const x = r.left + (r.width - from.width * k) / 2 - from.left, y = r.top + (r.height - from.height * k) / 2 - from.top;
    const frames: Keyframe[] = [{ transform: "none", opacity: 1 }, { opacity: 1, offset: 0.6 }, { transform: `translate(${x}px, ${y}px) scale(${k})`, opacity: fadeAtEnd ? 0 : 1 }];
    img.animate(frames, { ...springTiming("hero"), fill: "forwards" }).finished.then(() => img.remove(), () => img.remove());
  };
  requestAnimationFrame(go);
}

export function installHero() {
  // El suscriptor corre antes de que React repinte: la pantalla anterior aún está ahí para medirla.
  useApp.subscribe((s, prev) => {
    if (s.screen === prev.screen || reducedMotion()) return;
    if (s.screen === "editor" && s.doc) {
      const from = thumb(s.doc.id);
      if (from) fly(from.src, from.getBoundingClientRect(), () => document.querySelector(STAGE)?.getBoundingClientRect() ?? null, true);
    } else if (s.screen === "home" && prev.doc) {
      const id = prev.doc.id, src = s.recents.find((r) => r.id === id)?.thumb, stage = document.querySelector(STAGE)?.getBoundingClientRect();
      if (src && stage?.width) fly(src, stage, () => thumb(id)?.getBoundingClientRect() ?? null, true);
    }
  });
}
