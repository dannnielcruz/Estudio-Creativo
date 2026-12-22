import { describe, expect, it } from "vitest";
import { buildTrack, estimateShift, shakeAmount, stabCorrection, stabZoom, type ClipStabilize } from "./stabilize";

const W = 64, H = 48;
// patrón suave con detalle: suma de senos
const frame = (ox: number, oy: number) => {
  const g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = 128 + 60 * Math.sin((x - ox) * 0.45) * Math.cos((y - oy) * 0.37) + 30 * Math.sin((x - ox + (y - oy)) * 0.21);
  return g;
};

describe("estabilización", () => {
  it("mide un desplazamiento de píxeles enteros", () => {
    const a = frame(0, 0), b = frame(3, -2); // el contenido se movió +3,-2: b(x+dx) = a(x) -> dx=+3
    const r = estimateShift(a, b, W, H, 6);
    expect(Math.round(r.dx)).toBe(3); expect(Math.round(r.dy)).toBe(-2);
  });
  it("sin movimiento da cero", () => {
    const r = estimateShift(frame(0, 0), frame(0, 0), W, H, 6);
    expect(Math.abs(r.dx)).toBeLessThan(0.05); expect(Math.abs(r.dy)).toBeLessThan(0.05);
  });
  it("afina con subpíxel", () => {
    const r = estimateShift(frame(0, 0), frame(1.5, 0), W, H, 6);
    expect(r.dx).toBeGreaterThan(1.2); expect(r.dx).toBeLessThan(1.8);
  });
  it("suavizar quita el temblor y deja la deriva lenta", () => {
    // deriva lenta de 0.1 por muestra + temblor ±0.02
    const motions = Array.from({ length: 60 }, (_, i) => ({ dx: 0.002 + (i % 2 ? 0.02 : -0.02), dy: 0 }));
    const track = buildTrack(motions, 0, 1 / 30);
    const s: ClipStabilize = { track, smooth: 80, crop: false };
    // la corrección sigue la forma del temblor (opuesta a él)
    const raw = track.x, corr = Array.from({ length: raw.length }, (_, i) => stabCorrection(s, i / 30).x);
    const stabilized = raw.map((v, i) => v + corr[i]);
    const jitter = (a: number[]) => { let t = 0; for (let i = 2; i < a.length; i++) t += Math.abs(a[i] - 2 * a[i - 1] + a[i - 2]); return t; };
    expect(jitter(stabilized)).toBeLessThan(jitter(raw) * 0.2);
  });
  it("sin suavizado no corrige nada", () => {
    const track = buildTrack([{ dx: 0.05, dy: 0 }, { dx: -0.05, dy: 0.01 }], 0, 0.1);
    const c = stabCorrection({ track, smooth: 0, crop: false }, 0.1);
    expect(Math.abs(c.x)).toBeLessThan(1e-6);
  });
  it("amplía solo si se pide recortar los bordes", () => {
    const track = buildTrack(Array.from({ length: 30 }, (_, i) => ({ dx: i % 2 ? 0.03 : -0.03, dy: 0 })), 0, 0.05);
    expect(stabZoom({ track, smooth: 70, crop: false })).toBe(1);
    expect(stabZoom({ track, smooth: 70, crop: true })).toBeGreaterThan(1);
    expect(stabZoom({ track, smooth: 70, crop: true })).toBeLessThanOrEqual(1.6);
  });
  it("el tiempo fuera de rango se sujeta a los extremos", () => {
    const track = buildTrack([{ dx: 0.1, dy: 0 }, { dx: -0.05, dy: 0 }], 2, 0.1);
    const s: ClipStabilize = { track, smooth: 50, crop: false };
    expect(stabCorrection(s, -10).x).toBe(stabCorrection(s, 2).x);
    expect(stabCorrection(s, 99).x).toBe(stabCorrection(s, 2.2).x);
  });
  it("mide el temblor antes y después", () => {
    const track = buildTrack(Array.from({ length: 60 }, (_, i) => ({ dx: i % 2 ? 0.02 : -0.02, dy: 0 })), 0, 1 / 30);
    const r = shakeAmount(track, 80);
    expect(r.before).toBeGreaterThan(r.after);
  });
});
