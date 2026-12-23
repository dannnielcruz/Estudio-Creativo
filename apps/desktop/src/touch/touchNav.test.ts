import { describe, expect, it } from "vitest";
import { TouchNav , MAX_ZOOM, MIN_ZOOM, softZoom } from "./touchNav";

const v0 = { zoom: 1, panX: 0, panY: 0 };

describe("TouchNav", () => {
  it("un dedo desplaza la vista", () => {
    const n = new TouchNav(); n.down(1, 100, 100, v0, 0);
    expect(n.move(1, 130, 90)).toEqual({ zoom: 1, panX: 30, panY: -10 });
  });
  it("pellizco: el punto bajo los dedos se mantiene", () => {
    const n = new TouchNav(); n.down(1, 100, 100, v0, 0); n.down(2, 200, 100, v0, 0);
    const v = n.move(2, 300, 100)!; // separación 100 → 200: zoom ×2, centroide 150 → 200
    expect(v.zoom).toBe(2);
    // el punto del documento (150,100) estaba en pantalla 150; ahora el centroide es 200
    expect(150 * v.zoom + v.panX).toBeCloseTo(200);
  });
  it("limita el zoom", () => {
    const n = new TouchNav(); n.down(1, 0, 0, v0, 0); n.down(2, 10, 0, v0, 0);
    expect(n.move(2, 10000, 0)!.zoom).toBe(32);
  });
  it("toque breve con dos y tres dedos", () => {
    const n = new TouchNav(); n.down(1, 10, 10, v0, 0); n.down(2, 50, 10, v0, 10);
    expect(n.up(1, v0, 100)).toBeNull(); expect(n.up(2, v0, 120)).toEqual({ tap: 2 });
    n.down(1, 10, 10, v0, 1000); n.down(2, 50, 10, v0, 1000); n.down(3, 90, 10, v0, 1000);
    n.up(1, v0, 1100); n.up(2, v0, 1100); expect(n.up(3, v0, 1120)).toEqual({ tap: 3 });
  });
  it("arrastrar o tardar no es un toque", () => {
    const n = new TouchNav(); n.down(1, 0, 0, v0, 0); n.down(2, 40, 0, v0, 0); n.move(1, 100, 0);
    n.up(1, v0, 100); expect(n.up(2, v0, 120)).toBeNull();
    n.down(1, 0, 0, v0, 1000); n.down(2, 40, 0, v0, 1000); n.up(1, v0, 1600); expect(n.up(2, v0, 1700)).toBeNull();
  });
  it("un solo dedo tampoco es toque de gesto", () => {
    const n = new TouchNav(); n.down(1, 0, 0, v0, 0); expect(n.up(1, v0, 50)).toBeNull();
  });

  const rv = { zoom: 1, panX: 0, panY: 0, rot: 0 };
  /** Dos dedos a 200 px alrededor de (400,300), girados `deg` grados. */
  const twist = (deg: number, from = rv, spread = 200) => {
    const n = new TouchNav(); n.center = { x: 400, y: 300 };
    const at = (a: number, r: number, s: number) => [400 + (s * r * Math.cos((a * Math.PI) / 180)) / 2, 300 + (s * r * Math.sin((a * Math.PI) / 180)) / 2] as const;
    n.down(1, ...at(0, spread, -1), from, 0); n.down(2, ...at(0, spread, 1), from, 0);
    n.move(1, ...at(deg, spread, -1)); return n.move(2, ...at(deg, spread, 1))!;
  };
  it("girar poco no tuerce la vista (un pellizco normal)", () => {
    expect(twist(8).rot).toBe(0);
  });
  it("girar de verdad gira, descontando el umbral, y el centro no se mueve", () => {
    const v = twist(40);
    expect(v.rot).toBeCloseTo(30);
    expect(v.panX).toBeCloseTo(0); expect(v.panY).toBeCloseTo(0);
  });
  it("imán a 0°", () => {
    expect(twist(-27, { ...rv, rot: 20 }).rot).toBe(0);
  });
  it("los lienzos sin giro no lo reciben", () => {
    expect(twist(40, v0 as typeof rv)).not.toHaveProperty("rot");
  });
});

describe("límites con resistencia e imán con resorte", () => {
  const view = { zoom: 16, panX: 0, panY: 0 };
  it("pasado el máximo sigue a los dedos cada vez menos", () => {
    const n = new TouchNav();
    n.elastic = true;
    n.down(1, 0, 0, view, 0);
    n.down(2, 100, 0, view, 0);
    const a = n.move(2, 400, 0)!.zoom; // pide ×4 = 64
    const b = n.move(2, 800, 0)!.zoom; // pide ×8 = 128
    expect(a).toBeGreaterThan(MAX_ZOOM);
    expect(a).toBeLessThan(64);
    expect(b - a).toBeLessThan(a - MAX_ZOOM);
    expect(softZoom(1e6, [MIN_ZOOM, MAX_ZOOM])).toBeLessThan(MAX_ZOOM * 1.5);
  });
  it("al entrar en el imán no salta: avisa lo que falta", () => {
    const n = new TouchNav();
    const seen: number[] = [];
    n.onSnap = (e) => seen.push(e);
    const at = (deg: number) => ({ x: 200 * Math.cos((deg * Math.PI) / 180), y: 200 * Math.sin((deg * Math.PI) / 180) });
    const v = { zoom: 1, panX: 0, panY: 0, rot: 30 };
    n.down(1, 0, 0, v, 0);
    n.down(2, 200, 0, v, 0);
    const turn = (deg: number) => n.move(2, at(deg).x, at(deg).y)!.rot!;
    expect(turn(-28)).toBeCloseTo(12);
    const before = turn(-33); // 7°
    const inside = turn(-37); // 3° → imán a 0, sin salto en pantalla
    expect(seen).toHaveLength(1);
    expect(inside).toBeCloseTo(before);
    n.ease = 0;
    expect(n.current()!.rot).toBeCloseTo(0);
  });
});
