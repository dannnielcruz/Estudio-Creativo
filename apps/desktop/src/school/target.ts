/** Más abajo en un panel con desplazamiento: se trae a la vista. */
const reachable = (e: Element) => {
  const r = e.getBoundingClientRect();
  return !!r.width && !!r.height && r.right > 0 && r.left < window.innerWidth && !!e.closest(".sidepanel");
};

const visible = (e: Element) => {
  const r = e.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  // Un cajón cerrado queda fuera de la pantalla.
  return (
    r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight && getComputedStyle(e).visibility !== "hidden"
  );
};

/** Control que el maestro debe resaltar: el primer candidato visible; en tablet, si no se ve, ☰ o la pestaña del cajón. */
export function pulseTarget(target: string | undefined, via: "menu" | "left" | "right" | undefined, touch: boolean): Element | null {
  for (const sel of target?.split(" | ") ?? []) {
    const hit = [...document.querySelectorAll(sel)].find(visible);
    if (hit) return hit;
    const below = [...document.querySelectorAll(sel)].find(reachable);
    if (below) {
      below.scrollIntoView({ block: "nearest" });
      return below;
    }
  }
  if (!touch || !via) return null;
  const sel = via === "menu" ? '[data-testid="menu-open"]' : `[data-testid="handle-${via}"]`;
  // En Revelado el panel está fijo (sin pestaña): se señala el propio panel, o la pestaña para recuperarlo.
  const fallback = via === "right" ? ['[data-testid="panel-restore"]', ".sidepanel.reveal-side"] : [];
  return [sel, ...fallback].map((s) => document.querySelector(s)).find((e) => !!e && visible(e)) ?? null;
}
