import { project, rubberband, VelocityTracker } from "../anim/gesture";

const LEFT = ".narrow,.vid-left,.motion-left,.ct-left,.ui-left";

/** Si el cajón debe quedar abierto al soltar: `offset` es cuánto le falta para estar abierto, hacia su borde. */
export function drawerTarget(offset: number, velocity: number, width: number) {
  return offset + project(velocity, 0.99) < width / 2;
}

/**
 * Arrastre 1:1 del cajón de un panel desanclado. `offset` 0 es abierto y `width` cerrado; pasado el abierto ofrece
 * resistencia. Al soltar decide el impulso, y la transición de la hoja de estilos hace el resto desde donde quedó.
 */
export function drawerDrag(side: "left" | "right", opening: boolean, x0: number, t0: number) {
  const all = [...document.querySelectorAll<HTMLElement>(".ws-body > .sidepanel, .ws-body > .ui-right")].filter((p) => p.matches(LEFT) === (side === "left") && getComputedStyle(p).position === "absolute");
  if (!all.length) return null;
  const width = Math.max(...all.map((p) => p.offsetWidth));
  const dir = side === "right" ? 1 : -1;
  const speed = new VelocityTracker();
  speed.add(x0, 0, t0);
  let offset = opening ? width : 0, last = x0;
  const paint = () => {
    const shown = offset < 0 ? rubberband(offset, width / 4) : Math.min(offset, width + 24);
    for (const p of all) { p.style.transition = "none"; p.style.translate = `${shown * dir}px 0`; p.style.visibility = "visible"; }
  };
  paint();
  return {
    side,
    move(x: number, t: number) {
      offset += (x - last) * dir;
      last = x;
      speed.add(x, 0, t);
      paint();
    },
    /** `null` en `t` = gesto cancelado: se queda como estaba. */
    release(t: number | null) {
      const open = t === null ? !opening : drawerTarget(offset, speed.get(t).x * dir, width);
      for (const p of all) { p.style.transition = ""; void p.offsetWidth; }
      // Quitar el estilo en el mismo cuadro en que cambia el estado: la transición parte de donde está el dedo.
      queueMicrotask(() => { for (const p of all) { p.style.translate = ""; p.style.visibility = ""; } });
      return open;
    },
  };
}
