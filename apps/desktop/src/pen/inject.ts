/**
 * Convierte los eventos de lápiz recibidos en eventos de puntero reales sobre la interfaz, de modo que todas las
 * herramientas (pincel, pluma, mover…) los usen sin cambios. Mapeo absoluto: la superficie de dibujo corresponde al
 * área visible del lienzo del espacio de trabajo activo.
 */
import { mapToRect, type PenEvent } from "./protocol";

const PEN_ID = 7001;
let patched = false;

/** Los eventos sintéticos no tienen un puntero real: `setPointerCapture` fallaría. Se hace tolerante. */
export function patchPointerCapture() {
  if (patched || typeof Element === "undefined") return;
  patched = true;
  for (const name of ["setPointerCapture", "releasePointerCapture"] as const) {
    const orig = Element.prototype[name];
    Element.prototype[name] = function (this: Element, id: number) {
      try { orig.call(this, id); } catch (e) { if (id !== PEN_ID) throw e; }
    };
  }
}

/** El lienzo visible más grande: es la zona a la que se mapea la tableta. */
export function targetCanvas(root: Document = document): HTMLElement | null {
  let best: HTMLElement | null = null, area = 0;
  for (const c of Array.from(root.querySelectorAll<HTMLElement>("canvas, svg.stage, .ui-canvas, .stage"))) {
    const r = c.getBoundingClientRect();
    if (r.width < 80 || r.height < 80) continue;
    const a = r.width * r.height;
    if (a > area) { best = c; area = a; }
  }
  return best;
}

export class PenInjector {
  private down: Element | null = null;
  /** Último punto en pantalla, para pintar el cursor de la tableta. */
  last: { x: number; y: number } | null = null;
  constructor(private getRect: () => { left: number; top: number; width: number; height: number } | null = () => targetCanvas()?.getBoundingClientRect() ?? null) {}

  feed(ev: PenEvent): boolean {
    const rect = this.getRect(); if (!rect) return false;
    const { x, y } = mapToRect(ev, rect);
    this.last = { x, y };
    const target = this.down ?? document.elementFromPoint(x, y);
    if (!target) return false;
    const type = ev.type === "touch" ? "touch" : "pen";
    const init: PointerEventInit = {
      pointerId: PEN_ID, pointerType: type, isPrimary: true, bubbles: true, cancelable: true, composed: true,
      clientX: x, clientY: y, screenX: x, screenY: y, pressure: ev.p, tiltX: Math.round(ev.tx), tiltY: Math.round(ev.ty),
      button: ev.k === "down" || ev.k === "up" ? Math.max(0, ev.btn) : -1, buttons: ev.k === "up" || ev.k === "hover" ? 0 : ev.b || 1,
    };
    const fire = (n: string, t: Element) => t.dispatchEvent(new PointerEvent(n, init));
    if (ev.k === "down") { this.down = target; fire("pointerover", target); fire("pointerdown", target); }
    else if (ev.k === "move") fire("pointermove", target);
    else if (ev.k === "hover") fire("pointermove", target);
    else { fire(ev.k === "up" ? "pointerup" : "pointercancel", target); this.down = null; }
    return true;
  }

  reset() { this.down = null; }
}
