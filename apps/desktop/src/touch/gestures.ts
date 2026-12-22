import { useEffect, useRef, type RefObject } from "react";
import { kindOf } from "./penInput";
import { useTouch } from "./touchStore";
import { drawFlag } from "../draw/flag";

/** Duraciones y distancias de los gestos de un dedo (ms, px). */
export const TAP_MAX_MS = 300, LONG_MS = 500, DOUBLE_MS = 350, DOUBLE_DIST = 36, MOVE_SLOP = 10;

/** Mientras se envían eventos sintéticos, los gestos y la navegación táctil los ignoran. */
let synth = 0;
export const isSynthetic = () => synth > 0;

/** Qué hace un toque breve: selecciona (como un clic), doble toque y pulsación larga. */
export interface GestureOpts {
  /** ¿El toque se entrega a la herramienta como un clic? (p. ej. solo con Mover/Seleccionar). */
  through?(): boolean;
  /** Doble toque: por defecto envía `dblclick` al elemento tocado (editar texto, ajustar vista…). */
  onDouble?(x: number, y: number, target: Element | null): void;
  /** Cada toque breve, con el elemento tocado. */
  onTap?(x: number, y: number, target: Element | null): void;
  /** Pulsación larga: normalmente abre el menú contextual. */
  onLong?(x: number, y: number, target: Element | null): void;
  /** Activo aunque el dedo use la herramienta (p. ej. líneas de tiempo, donde el dedo nunca dibuja). */
  always?: boolean;
}

const fire = (target: Element, type: string, x: number, y: number, id: number, buttons: number) =>
  target.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: "touch", isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons, composed: true }));

/** Entrega un toque a lo que hay bajo el dedo: pointerdown + pointerup, con eventos marcados como sintéticos. */
export function tapThrough(x: number, y: number, id: number): Element | null {
  const t = document.elementFromPoint(x, y); if (!t) return null;
  synth++;
  try {
    fire(t, "pointerdown", x, y, id, 1); fire(t, "pointerup", x, y, id, 0);
  } finally { synth--; }
  return t;
}

/**
 * Gestos de un dedo sobre una zona: toque (selecciona), doble toque (editar) y pulsación larga (menú).
 * Funciona con el dedo en modo «mover la vista» (el dedo no llega a la herramienta); con «herramienta» solo si `always`.
 * El lápiz y el ratón no participan. Se cancela con un segundo dedo o al moverse.
 */
export function useTouchGestures(ref: RefObject<HTMLElement | null>, opts: GestureOpts) {
  const o = useRef(opts); o.current = opts;
  useEffect(() => {
    const el = ref.current; if (!el) return;
    let cur: { id: number; t: number; x: number; y: number; ok: boolean; long: boolean; timer: number } | null = null;
    let last: { t: number; x: number; y: number } | null = null;
    const active = () => !drawFlag.active && (o.current.always || useTouch.getState().fingerMode === "pan");
    const clear = () => { if (cur) window.clearTimeout(cur.timer); cur = null; };
    const down = (e: PointerEvent) => {
      if (synth || kindOf(e) !== "touch") return;
      if (cur) { cur.ok = false; window.clearTimeout(cur.timer); return; } // segundo dedo
      if (!active()) return;
      const c = { id: e.pointerId, t: performance.now(), x: e.clientX, y: e.clientY, ok: true, long: false, timer: 0 };
      c.timer = window.setTimeout(() => {
        if (!cur || cur !== c || !c.ok) return;
        c.long = true;
        const through = o.current.through?.() ?? false;
        const target = through ? tapThrough(c.x, c.y, c.id) : document.elementFromPoint(c.x, c.y);
        o.current.onLong?.(c.x, c.y, target);
      }, LONG_MS);
      cur = c;
    };
    const move = (e: PointerEvent) => {
      if (synth || !cur || e.pointerId !== cur.id) return;
      if (Math.hypot(e.clientX - cur.x, e.clientY - cur.y) > MOVE_SLOP) { cur.ok = false; window.clearTimeout(cur.timer); }
    };
    const up = (e: PointerEvent) => {
      if (synth || !cur || e.pointerId !== cur.id) { if (cur && e.pointerId !== cur.id) cur.ok = false; return; }
      const c = cur; clear();
      if (!c.ok || c.long || performance.now() - c.t > TAP_MAX_MS) { if (c.long) last = null; return; }
      const through = o.current.through?.() ?? false;
      const target = through ? tapThrough(e.clientX, e.clientY, e.pointerId) : document.elementFromPoint(e.clientX, e.clientY);
      o.current.onTap?.(e.clientX, e.clientY, target);
      const now = performance.now();
      if (last && now - last.t < DOUBLE_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < DOUBLE_DIST) {
        last = null;
        if (o.current.onDouble) o.current.onDouble(e.clientX, e.clientY, target);
        else if (target) target.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, detail: 2, composed: true }));
      } else last = { t: now, x: e.clientX, y: e.clientY };
    };
    const cancel = (e: PointerEvent) => { if (cur && e.pointerId === cur.id) clear(); };
    el.addEventListener("pointerdown", down, true); el.addEventListener("pointermove", move, true);
    el.addEventListener("pointerup", up, true); el.addEventListener("pointercancel", cancel, true);
    return () => {
      clear();
      el.removeEventListener("pointerdown", down, true); el.removeEventListener("pointermove", move, true);
      el.removeEventListener("pointerup", up, true); el.removeEventListener("pointercancel", cancel, true);
    };
  }, [ref, ref.current]); // eslint-disable-line react-hooks/exhaustive-deps
}
