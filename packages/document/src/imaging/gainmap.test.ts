import { describe, expect, it } from "vitest";
import { applyGainMaps, readGainMaps } from "./gainmap";

/** Un DNG mínimo: solo la disposición del sensor (RGGB) y cuatro mapas 2×2, con las esquinas a `corner`. */
function dng(corner: number[]) {
  const map = (top: number, left: number, g: number) => {
    const b = new DataView(new ArrayBuffer(16 + 76 + 16));
    [9, 0x01030000, 0, 92, top, left, 4, 4, 0, 1, 2, 2, 2, 2].forEach((v, i) => b.setUint32(i * 4, v));
    [1, 1, 0, 0].forEach((v, i) => b.setFloat64(56 + i * 8, v));
    b.setUint32(88, 1);
    [1, g, g, g].forEach((v, i) => b.setFloat32(92 + i * 4, v));
    return new Uint8Array(b.buffer);
  };
  const ops = [map(0, 0, corner[0]), map(0, 1, corner[1]), map(1, 0, corner[1]), map(1, 1, corner[2])];
  const size = 4 + ops.reduce((s, o) => s + o.length, 0);
  const file = new Uint8Array(38 + size),
    v = new DataView(file.buffer);
  file.set([0x49, 0x49, 42, 0, 8, 0, 0, 0, 2, 0]);
  [
    [33422, 1, 4, 0x02010100],
    [51009, 7, size, 38],
  ].forEach(([tag, type, count, value], i) => {
    const p = 10 + i * 12;
    v.setUint16(p, tag, true);
    v.setUint16(p + 2, type, true);
    v.setUint32(p + 4, count, true);
    v.setUint32(p + 8, value, true);
  });
  v.setUint32(38, 4);
  ops.reduce((at, o) => (file.set(o, at), at + o.length), 42);
  return file;
}
const identity = [
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 0],
];
const gray = (n: number, v: number) => new Uint16Array(n * 3).fill(v);

describe("mapa de ganancia de un DNG", () => {
  it("lee un mapa por color y no inventa nada en otros archivos", () => {
    const m = readGainMaps(dng([2, 1.5, 1]))!;
    expect([m.r.length, m.g.length, m.b.length]).toEqual([1, 2, 1]);
    expect(readGainMaps(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]))).toBeNull();
    expect(readGainMaps(new Uint8Array([0x49, 0x49, 42, 0, 255, 255, 0, 0]))).toBeNull();
  });

  it("aclara y compensa el tinte donde el mapa lo pide, respetando el giro", () => {
    const maps = readGainMaps(dng([2, 1.5, 1]))!;
    for (const flip of [0, 3, 5, 6]) {
      const data = gray(16, 10000);
      expect(applyGainMaps(data, 4, 4, 3, flip, identity, maps)).toBe(true);
      // La única esquina sin cambios es la superior izquierda del sensor.
      const corner = { 0: 0, 3: 15, 5: 12, 6: 3 }[flip]!;
      expect(Math.abs(data[corner * 3] - 10000)).toBeLessThan(5);
      const other = (15 - corner) * 3;
      expect(data[other]).toBeGreaterThan(data[other + 1]);
      expect(data[other + 1]).toBeGreaterThan(data[other + 2]);
    }
  });

  it("con brillo automático no deja quemadas las zonas que se aclararon", () => {
    const data = gray(64 * 64, 50000);
    applyGainMaps(data, 64, 64, 3, 0, identity, readGainMaps(dng([3, 3, 3]))!, 0.01);
    const burnt = data.filter((v) => v === 65535).length / data.length;
    expect(burnt).toBeLessThan(0.03);
    expect(Math.max(...data.subarray(0, 3))).toBeLessThan(50000);
  });
});
