// Máquina de estados de Motion: cada estado es un tramo de la composición y pasa a otro al hacer clic, al pasar el cursor o al terminar.
import { uid } from "./ids";

export type StateEvent = "click" | "hover" | "end";
export interface MotionState {
  id: string;
  name: string;
  /** Tramo en segundos. */
  start: number;
  end: number;
  loop: boolean;
  on: Partial<Record<StateEvent, string>>;
}
export const MAX_STATES = 32;

export function newState(states: MotionState[], start: number, duration: number): MotionState {
  const s = Math.min(Math.max(0, start), Math.max(0, duration - 0.1));
  return { id: uid("st"), name: `Estado ${states.length + 1}`, start: s, end: Math.min(duration, s + 1), loop: false, on: {} };
}

/** Quita un estado y las transiciones que iban a él. */
export function removeState(states: MotionState[], id: string): MotionState[] {
  return states.filter((s) => s.id !== id).map((s) => ({ ...s, on: Object.fromEntries(Object.entries(s.on).filter(([, to]) => to !== id)) }));
}

/** Dónde está la máquina: en qué estado y cuántos segundos lleva en él. */
export interface MachineAt { id: string; elapsed: number }

export const startMachine = (states: MotionState[]): MachineAt | null => (states[0] ? { id: states[0].id, elapsed: 0 } : null);

/** Aplica un suceso; si el estado actual no reacciona a él, sigue igual. */
export function fireEvent(states: MotionState[], at: MachineAt, event: StateEvent): MachineAt {
  const to = states.find((s) => s.id === at.id)?.on[event];
  return to && states.some((s) => s.id === to) ? { id: to, elapsed: 0 } : at;
}

/** Avanza `dt` segundos. Al terminar el tramo: pasa al estado «al terminar», repite o se queda en el último instante. */
export function advance(states: MotionState[], at: MachineAt, dt: number): MachineAt {
  const s = states.find((x) => x.id === at.id); if (!s) return at;
  const len = Math.max(0, s.end - s.start), elapsed = at.elapsed + dt;
  if (elapsed < len) return { id: at.id, elapsed };
  const next = fireEvent(states, at, "end");
  if (next !== at) return next;
  return { id: at.id, elapsed: s.loop && len > 0 ? elapsed % len : len };
}

/** Instante de la composición que hay que dibujar. */
export function machineTime(states: MotionState[], at: MachineAt): number {
  const s = states.find((x) => x.id === at.id);
  return s ? s.start + Math.min(at.elapsed, Math.max(0, s.end - s.start)) : 0;
}

export function sanitizeStates(raw: unknown, duration: number): MotionState[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const num = (n: unknown, d: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(duration, Math.max(0, n)) : d);
  const list: MotionState[] = raw.slice(0, MAX_STATES).filter((s) => s && typeof s.id === "string").map((s) => {
    const start = num(s.start, 0);
    return { id: s.id, name: typeof s.name === "string" ? s.name.slice(0, 80) : "Estado", start, end: Math.max(start, num(s.end, duration)), loop: !!s.loop, on: {} };
  });
  list.forEach((s, i) => {
    for (const e of ["click", "hover", "end"] as const) {
      const to = (raw[i] as { on?: Record<string, unknown> }).on?.[e];
      if (typeof to === "string" && list.some((x) => x.id === to)) s.on[e] = to;
    }
  });
  return list.length ? list : undefined;
}
