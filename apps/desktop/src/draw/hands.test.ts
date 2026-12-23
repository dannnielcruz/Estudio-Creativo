import { describe, expect, it } from "vitest";
import { HandFilter, PEN_NEAR_MS } from "./hands";

const touch = (x: number, y: number, size = 12) => ({ pointerType: "touch", button: 0, buttons: 1, pressure: 0.5, width: size, height: size, clientX: x, clientY: y });
const pinch = (h: HandFilter, t: number) => {
  h.down(1, touch(100, 100), t);
  const start = h.down(2, touch(300, 100), t + 40);
  h.move(1, touch(60, 100));
  return { start, step: h.move(2, touch(340, 100)) };
};

describe("rechazo de la mano al dibujar", () => {
  it("un solo dedo nunca hace nada", () => {
    const h = new HandFilter();
    expect(h.down(1, touch(10, 10), 0).do).toBe("block");
    expect(h.move(1, touch(200, 200)).do).toBe("block");
    expect(h.up(1, 100).do).toBe("block");
  });

  it("dos dedos claros y sin lápiz hacen zoom; sin moverse, son un toque", () => {
    const h = new HandFilter();
    const { start, step } = pinch(h, 0);
    expect(start.do).toBe("gesture-start");
    expect(step.do).toBe("gesture-move");
    const t = new HandFilter();
    t.down(1, touch(100, 100), 0); t.down(2, touch(300, 100), 30);
    expect(t.up(1, 120)).toEqual({ do: "gesture-end", tap: true });
  });

  it("no hay gesto con palma, con contactos a destiempo, muy juntos o tres a la vez", () => {
    const palm = new HandFilter();
    palm.down(1, touch(100, 400, 90), 0);
    expect(palm.down(2, touch(300, 100), 10).do).toBe("block");
    const late = new HandFilter();
    late.down(1, touch(100, 100), 0);
    expect(late.down(2, touch(300, 100), 600).do).toBe("block");
    const close = new HandFilter();
    close.down(1, touch(100, 100), 0);
    expect(close.down(2, touch(130, 100), 10).do).toBe("block");
    const three = new HandFilter();
    three.down(1, touch(100, 100), 0); three.down(2, touch(300, 100), 10);
    expect(three.down(3, touch(500, 100), 20).do).toBe("gesture-revert");
    expect(three.move(1, touch(0, 0)).do).toBe("block");
  });

  it("la mano apoyada antes del lápiz queda descartada, aunque siga quieta después", () => {
    const h = new HandFilter();
    h.down(1, touch(100, 500), 0);
    h.pen("move", 400); h.pen("down", 500); h.pen("up", 900);
    const later = 900 + PEN_NEAR_MS * 3;
    expect(h.down(2, touch(400, 500), later).do).toBe("block");
    expect(h.move(1, touch(300, 500)).do).toBe("block");
  });

  it("si el lápiz llega durante un gesto, la vista vuelve atrás", () => {
    const h = new HandFilter();
    pinch(h, 0);
    expect(h.pen("move", 100)).toEqual({ do: "gesture-revert" });
  });

  it("entre trazos (lápiz levantado) los toques no hacen nada; pasado el margen, vuelven los gestos", () => {
    const h = new HandFilter();
    h.pen("down", 0); h.pen("up", 100);
    expect(pinch(h, 600).start.do).toBe("block");
    h.reset();
    expect(pinch(h, 100 + PEN_NEAR_MS + 10).start.do).toBe("gesture-start");
  });

  it("«solo lápiz» bloquea todo y «con el dedo» deja dibujar con uno", () => {
    expect(pinch(new HandFilter("pen"), 0).start.do).toBe("block");
    const f = new HandFilter("finger");
    expect(f.down(1, touch(10, 10), 0).do).toBe("tool");
    expect(f.move(1, touch(50, 10)).do).toBe("tool");
    expect(f.up(1, 200).do).toBe("tool");
    expect(f.down(2, touch(10, 10, 90), 300).do).toBe("block");
  });
});

describe("toques de tres y cuatro dedos", () => {
  const finger = (x: number) => ({ pointerType: "touch", button: 0, buttons: 1, pressure: 0.5, width: 12, height: 12, clientX: x, clientY: 100 });
  const tap = (n: number) => {
    const h = new HandFilter();
    for (let i = 0; i < n; i++) h.down(i, finger(100 + i * 90), 1000 + i * 20);
    const out = Array.from({ length: n }, (_, i) => h.up(i, 1150 + i * 10));
    return out[n - 1];
  };
  it("cuentan los dedos", () => {
    expect(tap(3)).toEqual({ do: "gesture-end", tap: true, fingers: 3 });
    expect(tap(4)).toEqual({ do: "gesture-end", tap: true, fingers: 4 });
  });
  it("con el lápiz cerca no hacen nada", () => {
    const h = new HandFilter();
    h.pen("down", 1000); h.pen("up", 1100);
    for (let i = 0; i < 3; i++) h.down(i, finger(100 + i * 90), 1200);
    expect(h.up(0, 1300)).toEqual({ do: "block" });
  });
});
