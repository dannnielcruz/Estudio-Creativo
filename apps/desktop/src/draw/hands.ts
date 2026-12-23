/**
 * Rechazo de la mano en el modo de dibujo. Puro y probado: decide qué hace cada contacto táctil.
 *
 * - Con lápiz, un dedo nunca hace nada en el lienzo.
 * - Zoom y giro solo con dos dedos claros: estrechos, apoyados casi a la vez, sin más contactos, separados entre sí,
 *   moviéndose los dos y sin el lápiz cerca.
 * - Un contacto que coincide con el lápiz (antes, durante o entre trazos) queda descartado hasta que se levanta.
 */
import { isPalmContact, type PtrLike } from "../touch/penInput";

/** `gestures`: lápiz + dos dedos (por defecto). `pen`: ningún toque. `finger`: un dedo dibuja. */
export type HandMode = "gestures" | "pen" | "finger";

/** El lápiz sigue «cerca» este tiempo tras su último evento (contacto o vuelo): cubre el levantarlo entre trazos. */
export const PEN_NEAR_MS = 1500;
/** Dos dedos de un gesto se apoyan casi a la vez. */
export const PAIR_MS = 250;
/** Separación mínima de dos dedos de un gesto (px): menos suele ser un borde de la mano. */
export const PAIR_MIN_PX = 60;
/** Lo que debe moverse cada dedo antes de que el gesto actúe. */
export const PAIR_SLOP = 10;

interface Contact { x: number; y: number; x0: number; y0: number; t: number; bad: boolean }

export type HandStep =
  /** El contacto no hace nada. */
  | { do: "block" }
  /** Pasa a la herramienta como un ratón (modo dedo). */
  | { do: "tool" }
  /** Empieza, mueve o termina el gesto de dos dedos. */
  | { do: "gesture-start"; ids: [number, number] }
  | { do: "gesture-move" }
  | { do: "gesture-end"; tap: boolean; fingers?: number }
  /** El gesto resultó ser una mano: hay que devolver la vista a como estaba. */
  | { do: "gesture-revert" };

export class HandFilter {
  private pts = new Map<number, Contact>();
  private penAt = -Infinity;
  private penDown = false;
  private pair: [number, number] | null = null;
  private moving = false;
  private toolId: number | null = null;
  private travelled = false;
  /** Toque de tres o cuatro dedos en curso. */
  private multi: { n: number; t: number } | null = null;

  constructor(public mode: HandMode = "gestures") {}

  penNear(now: number) { return this.penDown || now - this.penAt < PEN_NEAR_MS; }
  point(id: number) { return this.pts.get(id); }

  /** Cada evento del lápiz (vuelo incluido). Descarta todo lo que ya estaba apoyado. */
  pen(phase: "down" | "up" | "move", now: number): HandStep | null {
    this.penAt = now;
    if (phase === "down") this.penDown = true;
    else if (phase === "up") this.penDown = false;
    for (const c of this.pts.values()) c.bad = true;
    this.multi = null;
    if (this.pair) { this.pair = null; this.moving = false; return { do: "gesture-revert" }; }
    return null;
  }

  down(id: number, e: PtrLike & { clientX: number; clientY: number }, now: number): HandStep {
    const bad = isPalmContact(e) || this.penNear(now) || this.mode === "pen";
    this.pts.set(id, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: now, bad });
    // Un contacto más rompe el gesto en curso: ya no son dos dedos. Puede ser un toque de tres o cuatro.
    if (this.pair) {
      const clean = !bad && !this.travelled && [...this.pts.values()].every((c) => !c.bad && Math.abs(c.t - now) <= PAIR_MS);
      this.drop();
      this.multi = clean ? { n: this.pts.size, t: now } : null;
      return { do: "gesture-revert" };
    }
    if (this.multi) {
      this.multi = !isPalmContact(e) && !this.penNear(now) && now - this.multi.t <= PAIR_MS && this.pts.size <= 4 ? { n: this.pts.size, t: now } : null;
      return { do: "block" };
    }
    if (bad) return { do: "block" };
    if (this.pts.size === 1 && this.mode === "finger") { this.toolId = id; return { do: "tool" }; }
    if (this.pts.size !== 2) return { do: "block" };
    const [[ia, a], [ib, b]] = [...this.pts];
    if (a.bad || b.bad || Math.abs(a.t - b.t) > PAIR_MS || Math.hypot(a.x - b.x, a.y - b.y) < PAIR_MIN_PX) return { do: "block" };
    this.pair = [ia, ib]; this.moving = false; this.travelled = false;
    return { do: "gesture-start", ids: this.pair };
  }

  move(id: number, e: PtrLike & { clientX: number; clientY: number }): HandStep {
    const c = this.pts.get(id); if (!c) return { do: "block" };
    c.x = e.clientX; c.y = e.clientY;
    if (this.multi && (isPalmContact(e) || Math.hypot(c.x - c.x0, c.y - c.y0) >= PAIR_SLOP)) this.multi = null;
    if (isPalmContact(e)) {
      c.bad = true;
      if (this.pair?.includes(id)) { this.drop(); return { do: "gesture-revert" }; }
    }
    if (id === this.toolId) return c.bad ? { do: "block" } : { do: "tool" };
    if (!this.pair?.includes(id)) return { do: "block" };
    if (!this.moving) {
      const far = (k: number) => { const p = this.pts.get(k)!; return Math.hypot(p.x - p.x0, p.y - p.y0) >= PAIR_SLOP; };
      if (!far(this.pair[0]) || !far(this.pair[1])) return { do: "block" };
      this.moving = true; this.travelled = true;
    }
    return { do: "gesture-move" };
  }

  up(id: number, now: number): HandStep {
    const c = this.pts.get(id); if (!c) return { do: "block" };
    this.pts.delete(id);
    if (this.multi && this.pts.size === 0) {
      const { n, t } = this.multi; this.multi = null;
      return { do: "gesture-end", tap: now - t < 350, fingers: n };
    }
    if (id === this.toolId) { this.toolId = null; return { do: "tool" }; }
    if (!this.pair?.includes(id)) return { do: "block" };
    const tap = !this.travelled && now - c.t < 300;
    this.drop();
    return { do: "gesture-end", tap };
  }

  /** El modo dedo pasa a gesto: hay que soltar la herramienta. */
  releaseTool(): number | null { const id = this.toolId; this.toolId = null; return id; }
  private drop() { this.pair = null; this.moving = false; for (const c of this.pts.values()) c.bad = true; }
  reset() { this.pts.clear(); this.pair = null; this.toolId = null; this.penDown = false; this.moving = false; this.multi = null; }
}
