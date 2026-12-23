import { tablet } from "../draw/tabletState";
/** Entrada de lápiz y dedo: clasificación de punteros, botones del S Pen, inclinación y rechazo de palma. Todo puro y probado. */
export type InputKind = "mouse" | "touch" | "pen";

export interface PtrLike {
  pointerType: string; button: number; buttons: number; pressure: number;
  tiltX?: number; tiltY?: number; width?: number; height?: number;
}

export const kindOf = (e: Pick<PtrLike, "pointerType">): InputKind =>
  e.pointerType === "pen" ? "pen" : e.pointerType === "touch" ? "touch" : "mouse";

/** Extremo borrador del lápiz (bit 32 de `buttons`, o botón 5). El S Pen no lo tiene, pero otros lápices Android sí. */
export const isPenEraser = (e: PtrLike) => (kindOf(e) === "pen" && ((e.buttons & 32) !== 0 || e.button === 5)) || (fromTablet(e) && tablet.eraser);

/** En macOS la tableta gráfica llega como ratón: sus datos vienen de la parte nativa. */
const fromTablet = (e: PtrLike) => tablet.active && kindOf(e) === "mouse";

/** Botón lateral del lápiz (S Pen): llega como botón secundario (`buttons` bit 2) con el lápiz en contacto. */
export const isPenBarrel = (e: PtrLike) => kindOf(e) === "pen" && !isPenEraser(e) && ((e.buttons & 2) !== 0 || e.button === 2);

/** Presión 0..1 de un lápiz; ratón y dedo cuentan como presión completa. */
export const penPressure = (e: PtrLike) =>
  kindOf(e) === "pen" ? Math.min(1, Math.max(0, e.pressure)) : fromTablet(e) ? Math.min(1, Math.max(0, tablet.p)) : 1;

/** Inclinación 0..1 (0 = lápiz vertical, 1 = tumbado). Navegadores sin tilt devuelven 0. */
export function tiltAmount(e: Pick<PtrLike, "tiltX" | "tiltY"> & { pointerType?: string }): number {
  const native = tablet.active && e.pointerType === "mouse";
  const x = native ? tablet.tx : (e.tiltX ?? 0), y = native ? tablet.ty : (e.tiltY ?? 0);
  return Math.min(1, Math.hypot(x, y) / 90);
}

/** Tamaño de pincel con sombreado por inclinación: tumbado el lápiz, el trazo se ensancha hasta ×2,5 (como un lápiz de grafito de lado). */
export const tiltSize = (size: number, tilt: number) => size * (1 + 1.5 * Math.min(1, Math.max(0, tilt)) ** 2);

/** Contacto demasiado ancho para un dedo: casi seguro es la palma. */
export const isPalmContact = (e: PtrLike, maxPx = 48) => kindOf(e) === "touch" && Math.max(e.width ?? 0, e.height ?? 0) > maxPx;

/** Rechazo de palma: mientras el lápiz está cerca o en contacto (y un instante después) los toques se ignoran. */
export class PalmGuard {
  private penAt = -Infinity;
  constructor(private windowMs = 700) {}
  /** Registra cada evento de puntero (también el vuelo del lápiz sobre la pantalla). */
  note(e: PtrLike, now: number) { if (kindOf(e) === "pen") this.penAt = now; }
  /** ¿Se debe ignorar este toque? */
  blocks(e: PtrLike, now: number): boolean {
    if (kindOf(e) !== "touch") return false;
    return now - this.penAt < this.windowMs || isPalmContact(e);
  }
}
