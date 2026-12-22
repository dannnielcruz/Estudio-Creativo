/** Matemática de gestos: proyección de momentum, resistencia en los bordes y velocidad del puntero. */

export const DECELERATION = { normal: 0.998, fast: 0.99 } as const;

/** Cuánto más recorrería algo lanzado a `velocity` (px/s): se elige el destino más cercano al punto proyectado. */
export const project = (velocity: number, rate: number = DECELERATION.normal) => ((velocity / 1000) * rate) / (1 - rate);

/** El punto de `snaps` más cercano a donde iría a parar el gesto. */
export function projectedSnap(position: number, velocity: number, snaps: number[], rate?: number) {
  const end = position + project(velocity, rate);
  return snaps.reduce((best, s) => (Math.abs(s - end) < Math.abs(best - end) ? s : best), snaps[0]);
}

/** Resistencia elástica: `over` es lo que se ha pasado del límite y `size` el tamaño de la zona. */
export const rubberband = (over: number, size: number, c = 0.55) =>
  size <= 0 ? 0 : Math.sign(over) * (1 - 1 / ((Math.abs(over) * c) / size + 1)) * size;

/** Velocidad (px/s) con las muestras de los últimos 80 ms; si el dedo se detuvo antes de soltar, es cero. */
export class VelocityTracker {
  private samples: { x: number; y: number; t: number }[] = [];
  constructor(private windowMs = 80) {}
  add(x: number, y: number, t: number) {
    this.samples.push({ x, y, t });
    while (this.samples.length > 2 && t - this.samples[0].t > this.windowMs) this.samples.shift();
  }
  get(now: number): { x: number; y: number } {
    const first = this.samples[0], last = this.samples[this.samples.length - 1];
    if (!first || now - last.t > this.windowMs || last.t <= first.t) return { x: 0, y: 0 };
    const s = 1000 / (last.t - first.t);
    return { x: (last.x - first.x) * s, y: (last.y - first.y) * s };
  }
  reset() {
    this.samples = [];
  }
}
