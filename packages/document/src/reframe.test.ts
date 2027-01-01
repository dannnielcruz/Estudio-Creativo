import { describe, expect, it } from "vitest";
import { alignOutline, buildRoto, maskOutline, resampleOutline } from "./autoroto";
import { coverFrame, nudgeFrame, pickSubject, reframeClip, smoothSubject } from "./reframe";
import { rotoAt, sanitizeRoto } from "./roto";
import { clipValue, newMediaClip, type MediaItem } from "./video";

const media: MediaItem = { id: "m", kind: "video", name: "toma.mp4", mime: "video/mp4", duration: 4, width: 1920, height: 1080, hasAudio: false, size: 1 };

describe("vertical automático", () => {
  it("sigue a la misma persona y no salta a otra más grande", () => {
    const a = { x: 0.1, y: 0.2, w: 0.2, h: 0.6 }, b = { x: 0.7, y: 0.2, w: 0.25, h: 0.7 };
    expect(pickSubject([a, b], null)).toBe(b);
    expect(pickSubject([a, b], 0.2)).toBe(a);
    expect(pickSubject([], 0.2)).toBeNull();
  });

  it("suaviza, aguanta los fotogramas sin nadie y no se mueve por temblores", () => {
    const still = smoothSubject([0.5, 0.52, 0.49, null, 0.51].map((x, i) => ({ t: i / 4, x })));
    expect(new Set(still.map((p) => p.x.toFixed(3))).size).toBe(1);
    const walk = smoothSubject(Array.from({ length: 17 }, (_, i) => ({ t: i / 4, x: 0.2 + i * 0.04 })));
    expect(walk[16].x).toBeGreaterThan(walk[0].x + 0.4);
    for (let i = 1; i < walk.length; i++) expect(walk[i].x).toBeGreaterThanOrEqual(walk[i - 1].x);
  });

  it("llena el lienzo y pone al sujeto en el centro con fotogramas clave", () => {
    const clip = newMediaClip(media, 0);
    const out = reframeClip(clip, media, 1080, 1920, [{ t: 0, x: 0.3 }, { t: 2, x: 0.5 }, { t: 4, x: 0.95 }]);
    const c = coverFrame(clip, media, 1080, 1920);
    expect(out.scale).toBeCloseTo((1920 / 1080) / (1080 / 1920), 2);
    expect(clipValue(out, "x", 0)).toBeCloseTo(0.2 * c.pxPerFrame, 0);
    expect(clipValue(out, "x", 2)).toBeCloseTo(0, 0);
    expect(clipValue(out, "x", 4)).toBeCloseTo(-c.maxX, 0); // sin enseñar el borde
    const moved = nudgeFrame(out, media, 1080, 1920, 100);
    expect(clipValue(moved, "x", 2)).toBeCloseTo(100, 0);
    expect(clipValue(moved, "x", 4)).toBeCloseTo(-c.maxX + 100, 0);
  });
});

describe("rotoscopía automática", () => {
  const square = (x0: number, side: number) => {
    const m = new Uint8ClampedArray(100 * 100);
    for (let y = 20; y < 20 + side; y++) for (let x = x0; x < x0 + side; x++) m[y * 100 + x] = 255;
    m[99 * 100 + 99] = 255; // mota suelta que no cuenta
    return m;
  };

  it("saca el contorno de la mancha principal y lo reparte en vértices", () => {
    const o = maskOutline(square(10, 40), 100, 100)!;
    const p = resampleOutline(o, 16);
    expect(p).toHaveLength(32);
    const xs = p.filter((_, i) => i % 2 === 0), ys = p.filter((_, i) => i % 2 === 1);
    expect(Math.min(...xs)).toBeCloseTo(0.105, 2);
    expect(Math.max(...xs)).toBeCloseTo(0.495, 2);
    expect(Math.max(...ys)).toBeCloseTo(0.595, 2);
    expect(maskOutline(new Uint8ClampedArray(100), 10, 10)).toBeNull();
  });

  it("alinea los vértices entre fotogramas y deja pocas claves", () => {
    const a = [0, 0, 1, 0, 1, 1, 0, 1];
    expect(alignOutline(a, [1, 1, 0, 1, 0, 0, 1, 0])).toEqual(a);
    const frames = Array.from({ length: 9 }, (_, i) => ({ t: i * 0.25, p: maskOutline(square(10 + i * 5, 40), 100, 100) }));
    const r = buildRoto(frames, 32)!;
    expect(r.keys.length).toBeLessThan(5);
    expect(sanitizeRoto(r)).toEqual(r);
    const mid = rotoAt(r, 1);
    expect(Math.min(...mid.filter((_, i) => i % 2 === 0))).toBeCloseTo(0.305, 2);
    expect(buildRoto([{ t: 0, p: null }])).toBeNull();
  });

  it("sin persona durante un rato, la máscara se cierra", () => {
    const p = maskOutline(square(10, 40), 100, 100);
    const r = buildRoto([{ t: 0, p }, { t: 0.5, p: null }, { t: 3, p: null }])!;
    const gone = rotoAt(r, 3);
    expect(new Set(gone.filter((_, i) => i % 2 === 0)).size).toBe(1);
    expect(new Set(rotoAt(r, 0.5).filter((_, i) => i % 2 === 0)).size).toBeGreaterThan(1);
  });
});
