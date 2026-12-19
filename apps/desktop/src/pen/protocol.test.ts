import { describe, expect, it } from "vitest";
import { LatencyMeter, mapToRect, parsePenEvent, toPenEvent } from "./protocol";

const ptr = { clientX: 150, clientY: 60, pressure: 0.5, tiltX: 10, tiltY: -5, buttons: 1, button: 0, pointerType: "pen" };
describe("entrada de lápiz entre pantallas", () => {
  it("normaliza a la superficie y vuelve a mapear al lienzo", () => {
    const ev = toPenEvent("down", ptr, { left: 50, top: 10, width: 200, height: 100 }, 5);
    expect(ev.x).toBeCloseTo(0.5);
    expect(ev.y).toBeCloseTo(0.5);
    expect(ev.p).toBe(0.5);
    expect(mapToRect(ev, { left: 100, top: 100, width: 400, height: 200 })).toEqual({ x: 300, y: 200 });
  });
  it("ratón y dedo cuentan como presión completa; al levantar la presión es 0", () => {
    expect(toPenEvent("move", { ...ptr, pointerType: "mouse" }, { left: 0, top: 0, width: 10, height: 10 }, 0).p).toBe(1);
    expect(toPenEvent("up", ptr, { left: 0, top: 0, width: 10, height: 10 }, 0).p).toBe(0);
  });
  it("recorta lo que cae fuera de la superficie", () => {
    const ev = toPenEvent("move", { ...ptr, clientX: -50, clientY: 999 }, { left: 0, top: 0, width: 100, height: 100 }, 0);
    expect([ev.x, ev.y]).toEqual([0, 1]);
  });
  it("rechaza mensajes de red mal formados", () => {
    const ok = toPenEvent("down", ptr, { left: 0, top: 0, width: 300, height: 300 }, 1);
    expect(parsePenEvent(ok)).toEqual(ok);
    expect(parsePenEvent({ ...ok, x: 2 })).toBeNull();
    expect(parsePenEvent({ ...ok, k: "explota" })).toBeNull();
    expect(parsePenEvent({ ...ok, p: "1" })).toBeNull();
    expect(parsePenEvent(null)).toBeNull();
  });
  it("mide mediana, p95 y variación", () => {
    const m = new LatencyMeter();
    for (let i = 1; i <= 100; i++) m.add(i);
    expect(m.median).toBe(51);
    expect(m.p95).toBe(96);
    expect(m.jitter).toBe(99);
  });
});
