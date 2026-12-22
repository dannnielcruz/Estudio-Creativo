import { fromResponse, linearEasing, type SpringSpec } from "./spring";

/** Tokens de movimiento (§13 del catálogo, ver docs/diseno/animaciones.md). Fuente única para JS y CSS. */
export const MOTION = {
  /** Pulsar un botón o tarjeta (escala PRESS_SCALE, al tocar). */
  press: { duration: 0.25, bounce: 0.2 },
  /** Interruptor, casilla, segmentado. */
  tapState: { duration: 0.3, bounce: 0.15 },
  /** Menús, popovers, tooltips: nacen en su ancla. */
  snappy: { duration: 0.3, bounce: 0.1 },
  /** Paneles y hojas cortas. */
  standard: { duration: 0.4, bounce: 0.15 },
  /** Hojas y cajones que se arrastran. */
  sheet: fromResponse(0.3, 0.8),
  /** Reacomodos, sin rebote. */
  smooth: { duration: 0.4, bounce: 0 },
  /** Elemento que se transforma en la vista destino. */
  hero: { duration: 0.45, bounce: 0.1 },
  /** Éxito y celebración; uso raro. */
  bouncy: { duration: 0.45, bounce: 0.3 },
} satisfies Record<string, SpringSpec>;

export type MotionName = keyof typeof MOTION;
export const PRESS_SCALE = 0.97;
/** Fundido (y sustituto con movimiento reducido). */
export const FADE_MS = 180, REDUCED_FADE_MS = 150;

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
/** Curvas parecidas para los WebView que no entienden `linear()`. */
const fallback = (s: SpringSpec) => (s.bounce >= 0.15 ? "cubic-bezier(.34,1.3,.64,1)" : "cubic-bezier(.32,.72,0,1)");

/** Variables CSS: `--spring-<nombre>` (curva) y `--spring-<nombre>-t` (duración). */
export function motionVars(supportsLinear: boolean): Record<string, string> {
  const vars: Record<string, string> = { "--t-fade": `${FADE_MS}ms`, "--press-scale": String(PRESS_SCALE) };
  for (const [name, spec] of Object.entries(MOTION)) {
    const { easing, ms } = linearEasing(spec);
    vars[`--spring-${kebab(name)}`] = supportsLinear ? easing : fallback(spec);
    vars[`--spring-${kebab(name)}-t`] = `${supportsLinear ? ms : Math.round(spec.duration * 1000)}ms`;
  }
  return vars;
}

export function installMotionTokens() {
  const ok = typeof CSS !== "undefined" && CSS.supports("transition-timing-function", "linear(0, 1)");
  for (const [k, v] of Object.entries(motionVars(ok))) document.documentElement.style.setProperty(k, v);
}
