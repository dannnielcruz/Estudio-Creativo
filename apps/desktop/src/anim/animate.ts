import { Spring, type SpringSpec } from "./spring";
import { reducedMotion } from "./reduced";
import { MOTION, type MotionName } from "./tokens";

/**
 * Motor único: todos los resortes vivos comparten un `requestAnimationFrame`, que se detiene en cuanto se asientan
 * (en reposo no cuesta nada mientras se dibuja en el lienzo).
 */
export interface SpringHandle {
  readonly value: number;
  readonly velocity: number;
  /** Redirige desde donde está, conservando la velocidad (o con la que se indique al soltar un gesto). */
  to(target: number, velocity?: number): void;
  /** Sigue al dedo 1:1, sin resorte. */
  set(value: number): void;
  stop(): void;
}

export interface SpringOptions {
  from?: number;
  spring?: MotionName | SpringSpec;
  precision?: number;
  onUpdate(value: number): void;
  onRest?(): void;
  /** Con movimiento reducido el valor salta al destino; `essential` lo deja animar sin rebote (asentar un gesto). */
  essential?: boolean;
}

const live = new Set<(dt: number) => void>();
let frame = 0, last = 0;

function tick(now: number) {
  // Tras una pestaña oculta o un tirón no se recupera todo de golpe.
  const dt = Math.min(0.064, Math.max(0, (now - last) / 1000));
  last = now;
  frame = 0;
  for (const run of [...live]) run(dt);
  if (live.size && !frame) frame = requestAnimationFrame(tick);
}

export function springValue({ from = 0, spring = "standard", precision, onUpdate, onRest, essential }: SpringOptions): SpringHandle {
  const spec = typeof spring === "string" ? MOTION[spring] : spring;
  const s = new Spring(spec, from, precision);
  const run = (dt: number) => {
    const done = s.advance(dt);
    if (done) live.delete(run);
    onUpdate(s.value);
    if (done) onRest?.();
  };
  return {
    get value() {
      return s.value;
    },
    get velocity() {
      return s.velocity;
    },
    to(target, velocity) {
      const reduced = reducedMotion();
      if (reduced && !essential) {
        live.delete(run);
        s.set(target);
        onUpdate(target);
        onRest?.();
        return;
      }
      s.spec = reduced ? { duration: spec.duration, bounce: 0 } : spec;
      s.to(target, velocity);
      live.add(run);
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    },
    set(value) {
      live.delete(run);
      s.set(value);
      onUpdate(value);
    },
    stop() {
      live.delete(run);
      s.set(s.value);
    },
  };
}

/** Atajo: anima de `from` a `to` y devuelve el control para interrumpirlo. */
export function animateSpring(options: SpringOptions & { to: number; velocity?: number }): SpringHandle {
  const handle = springValue(options);
  handle.to(options.to, options.velocity);
  return handle;
}
