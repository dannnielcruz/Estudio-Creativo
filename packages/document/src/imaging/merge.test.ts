import { describe, expect, it } from "vitest";
import { newDeep, type Deep } from "./deep";
import { alignOffset, luma, mergeHdr } from "./hdr";
import { largestRect, stitchPanorama } from "./pano";

/** Ruido de bloques repetible: da esquinas por todas partes. */
const noise = (x: number, y: number, cell: number) => {
  const n = Math.sin(Math.floor(x / cell) * 127.1 + Math.floor(y / cell) * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
const scene = (x: number, y: number) => 0.55 * noise(x, y, 23) + 0.3 * noise(x + 900, y + 40, 9) + 0.15 * noise(x, y, 61);

/** Escena con una mitad en sombra y otra muy iluminada, fotografiada con `ev` pasos y movida (dx, dy). */
function shot(ev: number, dx = 0, dy = 0): Deep {
  const d = newDeep(240, 160);
  for (let y = 0; y < 160; y++) for (let x = 0; x < 240; x++) {
    const sx = x + dx, sy = y + dy, radiance = scene(sx, sy) * (sx < 120 ? 0.08 : 1.6);
    const v = Math.min(1, Math.pow(radiance * 2 ** ev, 1 / 2.2));
    for (let c = 0; c < 3; c++) d.data[(y * 240 + x) * 3 + c] = Math.round(v * 65535 * (1 - c * 0.08));
  }
  return d;
}
const spread = (d: Deep, x0: number, x1: number) => {
  const v: number[] = [];
  for (let y = 10; y < 150; y += 3) for (let x = x0; x < x1; x += 3) v.push(d.data[(y * 240 + x) * 3] / 65535);
  const m = v.reduce((a, b) => a + b) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
};

describe("HDR", () => {
  it("encuentra el desplazamiento entre exposiciones distintas", () => {
    expect(alignOffset(luma(shot(0)), luma(shot(-1.5, 5, -3)))).toEqual({ dx: -5, dy: 3 });
  });
  it("recupera detalle en sombras y en luces a la vez", () => {
    const shots = [shot(-2.5), shot(0), shot(2.5)];
    const { image } = mergeHdr(shots, { align: true, deghost: true });
    const clipped = (d: Deep) => {
      let n = 0;
      for (let y = 0; y < 160; y++) for (let x = 150; x < 230; x++) if (d.data[(y * 240 + x) * 3] > 64800) n++;
      return n / (160 * 80);
    };
    // en la toma media las luces están quemadas y las sombras casi planas
    expect(clipped(shots[1])).toBeGreaterThan(0.2);
    expect(clipped(image)).toBeLessThan(0.01);
    expect(spread(image, 10, 100)).toBeGreaterThan(spread(shots[1], 10, 100) * 1.5);
    expect(spread(image, 150, 230)).toBeGreaterThan(0.03);
  });
  it("pide fotos del mismo tamaño", () => {
    expect(() => mergeHdr([newDeep(10, 10), newDeep(12, 10)], { align: false, deghost: false })).toThrow(/mismo tamaño/);
  });
});

/** Fotos desde un punto fijo girando `yaw` grados, sobre una escena pintada en la esfera. */
function view(yaw: number, pitch: number, f: number, gain = 1): Deep {
  const w = 480, h = 360, d = newDeep(w, h), a = (yaw * Math.PI) / 180, b = (pitch * Math.PI) / 180;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const rx = x + 0.5 - w / 2, ry = y + 0.5 - h / 2;
    const y1 = ry * Math.cos(b) - f * Math.sin(b), z1 = ry * Math.sin(b) + f * Math.cos(b);
    const dx = rx * Math.cos(a) + z1 * Math.sin(a), dz = -rx * Math.sin(a) + z1 * Math.cos(a);
    const lon = Math.atan2(dx, dz), lat = Math.atan2(y1, Math.hypot(dx, dz));
    const v = scene(lon * 700 + 3000, lat * 700 + 3000) * 0.8 * gain;
    for (let c = 0; c < 3; c++) d.data[(y * w + x) * 3 + c] = Math.round(Math.min(1, v) * 65535);
  }
  return d;
}

describe("panorama", () => {
  it("une tres tomas giradas, sin saber la focal", { timeout: 60_000 }, () => {
    const f = 520, shots = [view(-28, 1, f), view(0, 0, f, 0.85), view(28, -1, f)];
    const out = stitchPanorama(shots, null, { crop: true, maxPixels: 4e6 });
    expect(out.used).toEqual([0, 1, 2]);
    expect(out.projection).toBe("cylindrical");
    // ángulo total: 56° más el campo de una toma (~50°)
    const degrees = (out.image.width / (out.focal / 1)) * (180 / Math.PI);
    expect(degrees).toBeGreaterThan(92);
    expect(degrees).toBeLessThan(112);
    expect(Math.abs(out.focal - f) / f).toBeLessThan(0.12);
    expect(out.image.height).toBeGreaterThan(280);
  });
  it("avisa si las fotos no tienen nada en común", { timeout: 60_000 }, () => {
    expect(() => stitchPanorama([view(0, 0, 500), view(150, 0, 500)], null, { crop: true, maxPixels: 1e6 })).toThrow(/en común/);
  });
  it("el recorte toma el rectángulo sin huecos más grande", () => {
    const m = Int8Array.from([-1, 0, 0, 0, 0, 0, -1, -1, 0]);
    expect(largestRect(m, 3, 3)).toEqual({ x: 1, y: 0, w: 2, h: 2 });
  });
});
