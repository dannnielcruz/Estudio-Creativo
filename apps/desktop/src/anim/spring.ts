/**
 * Resortes (spring) con los parámetros perceptuales de Apple: `duration` (s percibidos) y `bounce` (0 = sin rebote).
 * ζ = 1 − bounce. La solución es exacta, así que no depende de los fps, y siempre parte del valor y la velocidad actuales.
 */
export interface SpringSpec {
  duration: number;
  bounce: number;
}

/** Del lenguaje «response + damping ratio» de la WWDC18 al de duración y rebote. */
export const fromResponse = (response: number, dampingRatio: number): SpringSpec => ({ duration: response, bounce: 1 - dampingRatio });

/** Avanza `dt` segundos. `x` es la distancia al destino y `v` la velocidad (unidades/s). */
export function step(spec: SpringSpec, x: number, v: number, dt: number): [x: number, v: number] {
  const w = (2 * Math.PI) / spec.duration;
  const z = spec.bounce >= 0 ? 1 - Math.min(spec.bounce, 0.95) : 1 / (1 + Math.max(spec.bounce, -0.95));
  if (Math.abs(z - 1) < 1e-4) {
    const b = v + w * x, e = Math.exp(-w * dt);
    return [(x + b * dt) * e, (v - w * b * dt) * e];
  }
  if (z < 1) {
    const wd = w * Math.sqrt(1 - z * z), b = (v + z * w * x) / wd;
    const e = Math.exp(-z * w * dt), cos = Math.cos(wd * dt), sin = Math.sin(wd * dt);
    const pos = e * (x * cos + b * sin);
    return [pos, -z * w * pos + e * wd * (b * cos - x * sin)];
  }
  const s = w * Math.sqrt(z * z - 1), r1 = -z * w + s, r2 = -z * w - s;
  const a = (v - r2 * x) / (r1 - r2), b = x - a;
  const e1 = a * Math.exp(r1 * dt), e2 = b * Math.exp(r2 * dt);
  return [e1 + e2, r1 * e1 + r2 * e2];
}

/** Un valor animado con su velocidad. Cambiar el destino a mitad de camino no produce saltos. */
export class Spring {
  velocity = 0;
  target: number;
  constructor(
    public spec: SpringSpec,
    public value = 0,
    /** Margen para darlo por asentado: 0.5 px en posiciones; usa algo como 0.001 en escalas y opacidades. */
    public precision = 0.5,
  ) {
    this.target = value;
  }
  /** Nuevo destino. Con `velocity` se hereda la del dedo al soltar. */
  to(target: number, velocity?: number) {
    this.target = target;
    if (velocity !== undefined) this.velocity = velocity;
  }
  /** Manipulación directa 1:1 (o salto sin animar). */
  set(value: number) {
    this.value = this.target = value;
    this.velocity = 0;
  }
  get settled() {
    return this.value === this.target && this.velocity === 0;
  }
  /** Avanza `dt` segundos; devuelve true cuando ya está asentado. */
  advance(dt: number) {
    const [x, v] = step(this.spec, this.value - this.target, this.velocity, dt);
    if (Math.abs(x) < this.precision && Math.abs(v) < this.precision * 10) this.set(this.target);
    else {
      this.value = this.target + x;
      this.velocity = v;
    }
    return this.settled;
  }
}

/** La curva del resorte (de 0 a 1) como `linear()` de CSS, para lo que solo aparece o desaparece. */
export function linearEasing(spec: SpringSpec): { easing: string; ms: number } {
  const dt = 1 / 120;
  let x = -1, v = 0, t = 0, last = 0;
  const points = [0];
  while (t < 3) {
    [x, v] = step(spec, x, v, dt);
    t += dt;
    points.push(1 + x);
    if (Math.abs(x) > 0.002 || Math.abs(v) > 0.05) last = points.length - 1;
  }
  const n = last + 1;
  // Unas 40 muestras bastan y mantienen corto el CSS.
  const stops = Array.from({ length: 41 }, (_, i) => (i === 40 ? 1 : +points[Math.round((i / 40) * n)].toFixed(3)));
  return { easing: `linear(${stops.join(", ")})`, ms: Math.round(n * dt * 1000) };
}
