import { DECELERATION } from "./gesture";
import { reducedMotion } from "./reduced";

/** Velocidades en px/s: por debajo de `MIN` no hay inercia; `MAX` evita saltos por una muestra rara. */
export const FLING_MIN = 300, FLING_MAX = 6000, FLING_STOP = 20;

/** Distancia recorrida en `dt` ms y velocidad restante, con la desaceleración exponencial de §1.8. */
export function decayStep(velocity: number, dt: number, rate: number = DECELERATION.normal) {
  const k = rate ** dt;
  return { distance: ((velocity / 1000) * (k - 1)) / Math.log(rate), velocity: velocity * k };
}

/**
 * Inercia al soltar un desplazamiento. `apply` recibe cuánto mover en cada cuadro y devuelve `false` si ya no puede.
 * Cualquier toque, rueda o tecla la detiene al instante. Con movimiento reducido no hay inercia.
 */
export function fling(v: { x: number; y: number }, apply: (dx: number, dy: number) => boolean | void): () => void {
  const speed = Math.hypot(v.x, v.y);
  if (reducedMotion() || speed < FLING_MIN) return () => {};
  const clamp = Math.min(1, FLING_MAX / speed);
  let vx = v.x * clamp, vy = v.y * clamp, last = performance.now(), frame = 0;
  const EVENTS = ["pointerdown", "wheel", "keydown"] as const;
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const e of EVENTS) window.removeEventListener(e, stop, true);
  };
  const tick = (now: number) => {
    const dt = Math.min(64, Math.max(0, now - last));
    last = now;
    const x = decayStep(vx, dt), y = decayStep(vy, dt);
    vx = x.velocity;
    vy = y.velocity;
    if (apply(x.distance, y.distance) === false || Math.hypot(vx, vy) < FLING_STOP) return stop();
    frame = requestAnimationFrame(tick);
  };
  for (const e of EVENTS) window.addEventListener(e, stop, true);
  frame = requestAnimationFrame(tick);
  return stop;
}
