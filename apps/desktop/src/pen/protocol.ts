import { PalmGuard, type PtrLike } from "../touch/penInput";

/** Entrada de lápiz entre pantallas (ADR 0056, bloques C y D). Mensajes pequeños y puros, independientes del transporte. */

/** `x`,`y` van de 0 a 1 dentro de la superficie de dibujo; `p` es la presión; `tx`,`ty` la inclinación en grados. */
export interface PenEvent {
  k: "down" | "move" | "up" | "hover" | "cancel";
  x: number;
  y: number;
  p: number;
  tx: number;
  ty: number;
  /** Máscara de botones del puntero (botón lateral = 2, borrador = 32). */
  b: number;
  /** Botón que cambió (para down/up). */
  btn: number;
  /** Tipo de puntero del origen. */
  type: "pen" | "touch" | "mouse";
  /** Marca de tiempo del origen (ms, `performance.now()` del emisor) para medir latencia. */
  t: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

/** Normaliza un evento de puntero del navegador a la superficie `rect`. */
export function toPenEvent(
  k: PenEvent["k"],
  e: { clientX: number; clientY: number; pressure: number; tiltX?: number; tiltY?: number; buttons: number; button: number; pointerType: string },
  rect: { left: number; top: number; width: number; height: number },
  now: number,
): PenEvent {
  const type = e.pointerType === "pen" ? "pen" : e.pointerType === "touch" ? "touch" : "mouse";
  return {
    k,
    x: clamp01((e.clientX - rect.left) / Math.max(1, rect.width)),
    y: clamp01((e.clientY - rect.top) / Math.max(1, rect.height)),
    p: k === "up" || k === "hover" ? 0 : type === "pen" ? clamp01(e.pressure) : 1,
    tx: e.tiltX ?? 0,
    ty: e.tiltY ?? 0,
    b: e.buttons,
    btn: e.button,
    type,
    t: now,
  };
}

/**
 * Qué punteros dibujan en la superficie de la tableta (rechazo de palma). Solo uno a la vez; el lápiz manda sobre el
 * dedo y, una vez visto un lápiz, el dedo (o la palma) ya no dibuja. Devuelve los eventos que hay que enviar.
 */
export class PadFilter {
  private active: { id: number; type: string } | null = null;
  private penSeen = false;
  constructor(private palm: { note(e: PtrLike, now: number): void; blocks(e: PtrLike, now: number): boolean } = new PalmGuard()) {}
  down(id: number, e: PtrLike, now: number): ("cancel-previous" | "down")[] {
    this.note(e, now);
    if (e.pointerType === "pen") {
      const out: ("cancel-previous" | "down")[] = this.active && this.active.type !== "pen" ? ["cancel-previous"] : [];
      if (this.active?.type === "pen") return [];
      this.active = { id, type: "pen" };
      return [...out, "down"];
    }
    if (this.active) return [];
    if (e.pointerType === "touch" && (this.penSeen || this.palm.blocks(e, now))) return [];
    this.active = { id, type: e.pointerType };
    return ["down"];
  }
  /** `"move"` si es el puntero que dibuja, `"hover"` si es lápiz o ratón en el aire, `null` si se ignora. */
  move(id: number, e: PtrLike, now: number): "move" | "hover" | null {
    this.note(e, now);
    if (this.active) return this.active.id === id ? "move" : null;
    return e.pointerType === "touch" ? null : "hover";
  }
  /** Fin del puntero: `true` si era el que dibujaba. */
  end(id: number): boolean {
    if (this.active?.id !== id) return false;
    this.active = null;
    return true;
  }
  private note(e: PtrLike, now: number) { if (e.pointerType === "pen") this.penSeen = true; this.palm.note(e, now); }
}

/** Punto de pantalla donde cae el evento dentro del rectángulo de destino (mapeo absoluto, como una Wacom). */
export function mapToRect(ev: Pick<PenEvent, "x" | "y">, r: { left: number; top: number; width: number; height: number }) {
  return { x: r.left + ev.x * r.width, y: r.top + ev.y * r.height };
}

/** Valida un mensaje recibido de la red: nada de lo que llega se usa sin comprobarlo. */
export function parsePenEvent(m: unknown): PenEvent | null {
  if (!m || typeof m !== "object") return null;
  const o = m as Record<string, unknown>;
  const kinds = ["down", "move", "up", "hover", "cancel"];
  if (typeof o.k !== "string" || !kinds.includes(o.k)) return null;
  const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
  if (!num(o.x, 0, 1) || !num(o.y, 0, 1) || !num(o.p, 0, 1) || !num(o.tx, -90, 90) || !num(o.ty, -90, 90)) return null;
  if (!num(o.b, 0, 63) || !num(o.btn, -1, 5) || !num(o.t, 0, 1e12)) return null;
  if (o.type !== "pen" && o.type !== "touch" && o.type !== "mouse") return null;
  return o as unknown as PenEvent;
}

/** Latencia de ida y vuelta: mediana, p95 y variación de las últimas muestras. */
export class LatencyMeter {
  private s: number[] = [];
  constructor(private max = 100) {}
  add(ms: number) { this.s.push(ms); if (this.s.length > this.max) this.s.shift(); }
  get count() { return this.s.length; }
  private q(p: number) { if (!this.s.length) return 0; const a = [...this.s].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; }
  get median() { return this.q(0.5); }
  get p95() { return this.q(0.95); }
  get jitter() { return this.s.length ? Math.max(...this.s) - Math.min(...this.s) : 0; }
}
