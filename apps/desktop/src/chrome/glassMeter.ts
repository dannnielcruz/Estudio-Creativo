/** Decide si el lienzo se mueve con fluidez a partir del tiempo entre cuadros. */

/** Movimiento acumulado antes de decidir. */
const SAMPLE_MS = 2000;
/** Por debajo de 45 cuadros por segundo no se considera fluido. */
const SLOW_FRAME_MS = 1000 / 45;
export interface Meter {
  /** Un cuadro medido mientras la vista se movía. */
  frame(ms: number): void;
  /** `null` hasta tener movimiento suficiente. `idleMs` = cuadro normal de la pantalla en reposo. */
  slow(idleMs: number): boolean | null;
}

export function createMeter(): Meter {
  const frames: number[] = [];
  let total = 0;
  return {
    frame(ms) {
      if (ms <= 0 || ms > 500) return; // pestaña oculta o pausa, no es un cuadro
      frames.push(ms); total += ms;
    },
    slow(idleMs) {
      if (total < SAMPLE_MS) return null;
      const median = [...frames].sort((a, b) => a - b)[Math.floor(frames.length / 2)]!;
      // Una pantalla limitada a 30 Hz (ahorro de batería) no es culpa del cristal.
      return median > Math.max(SLOW_FRAME_MS, idleMs * 1.35);
    },
  };
}
