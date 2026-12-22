import { afterEach, describe, expect, it, vi } from "vitest";
import { Spring, fromResponse, linearEasing, step } from "./spring";
import { VelocityTracker, project, projectedSnap, rubberband } from "./gesture";
import { MOTION, motionVars } from "./tokens";
import { setOwnReducedMotion } from "./reduced";
import { springValue } from "./animate";

const run = (s: Spring, seconds: number, dt = 1 / 60) => {
  const values: number[] = [];
  for (let t = 0; t < seconds && !s.settled; t += dt) {
    s.advance(dt);
    values.push(s.value);
  }
  return values;
};

describe("resorte", () => {
  it("sin rebote llega sin pasarse; con rebote se pasa y vuelve", () => {
    const smooth = new Spring(MOTION.smooth, 0);
    smooth.to(100);
    expect(Math.max(...run(smooth, 3))).toBeLessThanOrEqual(100);
    expect(smooth.value).toBe(100);
    const bouncy = new Spring(MOTION.bouncy, 0);
    bouncy.to(100);
    expect(Math.max(...run(bouncy, 3))).toBeGreaterThan(101);
    expect(bouncy.value).toBe(100);
  });
  it("no depende de los fps", () => {
    for (const bounce of [0.3, 0, -0.4]) {
      let a: [number, number] = [-100, 0];
      for (let i = 0; i < 12; i++) a = step({ duration: 0.4, bounce }, a[0], a[1], 1 / 120);
      const b = step({ duration: 0.4, bounce }, -100, 0, 0.1);
      expect(a[0]).toBeCloseTo(b[0], 6);
      expect(a[1]).toBeCloseTo(b[1], 4);
    }
  });
  it("al redirigirlo conserva valor y velocidad", () => {
    const s = new Spring(MOTION.standard, 0);
    s.to(100);
    run(s, 0.1);
    const { value, velocity } = s;
    expect(velocity).toBeGreaterThan(0);
    s.to(0);
    expect([s.value, s.velocity]).toEqual([value, velocity]);
    s.advance(1 / 120);
    expect(s.value).toBeGreaterThan(value); // sigue un instante antes de volver
  });
  it("response y damping ratio equivalen a duración y rebote", () => {
    expect(fromResponse(0.3, 0.8).bounce).toBeCloseTo(0.2);
  });
  it("da una curva linear() de 0 a 1", () => {
    const { easing, ms } = linearEasing(MOTION.snappy);
    const points = easing.slice(7, -1).split(", ").map(Number);
    expect([points[0], points.at(-1)]).toEqual([0, 1]);
    expect(ms).toBeGreaterThan(150);
    expect(ms).toBeLessThan(700);
    expect(motionVars(true)["--spring-tap-state"]).toContain("linear(");
    expect(motionVars(false)["--spring-tap-state"]).toContain("cubic-bezier");
  });
});

describe("gestos", () => {
  it("proyecta el lanzamiento y elige el destino", () => {
    expect(project(1000)).toBeCloseTo(499);
    expect(projectedSnap(10, 0, [0, 300])).toBe(0);
    expect(projectedSnap(10, 900, [0, 300])).toBe(300);
  });
  it("la resistencia crece cada vez menos y es simétrica", () => {
    const a = rubberband(50, 400), b = rubberband(100, 400);
    expect(a).toBeLessThan(50);
    expect(b - a).toBeLessThan(a);
    expect(rubberband(-50, 400)).toBeCloseTo(-a);
  });
  it("mide la velocidad reciente y la anula si el dedo se detuvo", () => {
    const v = new VelocityTracker();
    v.add(0, 0, 0);
    v.add(40, 0, 40);
    expect(v.get(50).x).toBeCloseTo(1000);
    expect(v.get(400).x).toBe(0);
  });
});

describe("motor", () => {
  afterEach(() => {
    setOwnReducedMotion(false);
    vi.unstubAllGlobals();
  });
  const fakeFrames = () => {
    let queue: FrameRequestCallback[] = [];
    let now = 0;
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => queue.push(f));
    vi.stubGlobal("performance", { now: () => now });
    return () => {
      const due = queue;
      queue = [];
      now += 16;
      due.forEach((f) => f(now));
      return queue.length;
    };
  };
  it("comparte un solo fotograma y para al asentarse", () => {
    const next = fakeFrames();
    const rest = vi.fn();
    const a = springValue({ onUpdate: () => {}, onRest: rest });
    const b = springValue({ onUpdate: () => {}, onRest: rest });
    a.to(100);
    b.to(-100);
    let pending = next();
    expect(pending).toBe(1);
    for (let i = 0; i < 300 && pending; i++) pending = next();
    expect(pending).toBe(0);
    expect([a.value, b.value, rest.mock.calls.length]).toEqual([100, -100, 2]);
  });
  it("con movimiento reducido salta al destino, salvo lo esencial", () => {
    const next = fakeFrames();
    setOwnReducedMotion(true);
    const a = springValue({ onUpdate: () => {} });
    a.to(100);
    expect(a.value).toBe(100);
    const seen: number[] = [];
    const g = springValue({ spring: "bouncy", essential: true, onUpdate: (v) => seen.push(v) });
    g.to(100);
    while (next());
    expect(seen.length).toBeGreaterThan(3);
    expect(Math.max(...seen)).toBeLessThanOrEqual(100);
  });
});
