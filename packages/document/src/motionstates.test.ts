import { describe, expect, it } from "vitest";
import { advance, fireEvent, machineTime, removeState, sanitizeStates, startMachine, type MotionState } from "./motionstates";

const states: MotionState[] = [
  { id: "a", name: "Reposo", start: 0, end: 1, loop: true, on: { click: "b" } },
  { id: "b", name: "Salto", start: 2, end: 3, loop: false, on: { end: "a" } },
];

describe("máquina de estados", () => {
  it("repite, cambia al hacer clic y vuelve al terminar", () => {
    let at = startMachine(states)!;
    at = advance(states, at, 1.25);
    expect(machineTime(states, at)).toBeCloseTo(0.25);
    at = fireEvent(states, at, "click");
    expect(machineTime(states, at)).toBe(2);
    at = advance(states, at, 1.1);
    expect(at).toEqual({ id: "a", elapsed: 0 });
  });
  it("sin «al terminar» ni repetición se queda en el último instante; un suceso sin destino no hace nada", () => {
    const solo: MotionState[] = [{ id: "x", name: "X", start: 1, end: 2, loop: false, on: {} }];
    const at = advance(solo, startMachine(solo)!, 5);
    expect(machineTime(solo, at)).toBe(2);
    expect(fireEvent(solo, at, "hover")).toBe(at);
  });
  it("quitar un estado quita sus destinos y el saneado ignora lo roto", () => {
    expect(removeState(states, "b")).toEqual([{ ...states[0], on: {} }]);
    expect(sanitizeStates([{ id: "a", start: -3, end: 99, on: { click: "z", end: "a" } }, null], 4)).toEqual([{ id: "a", name: "Estado", start: 0, end: 4, loop: false, on: { end: "a" } }]);
    expect(sanitizeStates("x", 4)).toBeUndefined();
  });
});
