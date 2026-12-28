/** Más abajo en un panel con desplazamiento: se trae a la vista. */
const reachable = (e: Element) => {
  const r = e.getBoundingClientRect();
  return !!r.width && !!r.height && r.right > 0 && r.left < window.innerWidth && !!e.closest(".sidepanel");
};

const visible = (e: Element) => {
  const r = e.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  // Lo que queda fuera de la pantalla no sirve de señal.
  return (
    r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight && getComputedStyle(e).visibility !== "hidden"
  );
};

/** Control que el maestro debe resaltar: el primer candidato visible; en tablet, si no se ve, ☰, el panel o la pestaña que lo recupera. */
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
  if (via === "menu") return [...document.querySelectorAll('[data-testid="menu-open"]')].find(visible) ?? null;
  // El panel está fijo: se señala él, o la pestaña para recuperarlo si está oculto.
  const sel = via === "left" ? ['[data-testid="panel-restore-left"]', ".ws .sidepanel:is(.narrow,.vid-left,.ct-left)"] : ['[data-testid="panel-restore"]', ".ws .sidepanel:not(.narrow,.vid-left,.ct-left)"];
  return sel.map((s) => document.querySelector(s)).find((e) => !!e && visible(e)) ?? null;
}
