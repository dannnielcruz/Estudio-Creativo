import { describe, expect, it } from "vitest";
import { addLayer, createDocument, newShapeLayer } from "./document";
import { CAMERA_ID, activeComp, getMotion, resolveFrame, sanitizeMotion, setLayerAnim, setPropValue } from "./motion";
import { PARTICLE_PRESETS, particlesAt, sanitizeParticles } from "./particles";

const setup = () => {
  const l = newShapeLayer({ x: 700, y: 400, width: 100, height: 100 });
  return { l, doc: addLayer(createDocument({ width: 1000, height: 800 }), l, null) };
};
const res = (d: ReturnType<typeof setup>["doc"], id: string) => resolveFrame(d, activeComp(getMotion(d)), 0).get(id)!;

describe("cámara 2.5D", () => {
  it("sin cámara ni profundidad nada cambia", () => {
    const { l, doc } = setup();
    expect(res(doc, l.id).matrix).toEqual([1, 0, 0, 1, 0, 0]);
  });
  it("lo lejano se ve más chico, hacia el centro, y la cámara que avanza lo agranda", () => {
    const { l, doc } = setup();
    const far = setPropValue(doc, null, l.id, "z", 1200, 0);
    expect(res(far, l.id).matrix[0]).toBeCloseTo(0.5);
    expect(res(far, l.id).depth).toBe(1200);
    const near = setPropValue(far, null, CAMERA_ID, "z", 600, 0);
    expect(res(near, l.id).matrix[0]).toBeCloseTo(1200 / 1800);
  });
  it("lo que queda detrás de la cámara no se ve", () => {
    const { l, doc } = setup();
    expect(res(setPropValue(doc, null, CAMERA_ID, "z", 1300, 0), l.id).visible).toBe(false);
  });
  it("con paneo, la capa cercana se mueve más que la lejana", () => {
    const { l, doc } = setup();
    const pan = setPropValue(doc, null, CAMERA_ID, "x", 100, 0);
    expect(res(pan, l.id).matrix[4]).toBeCloseTo(-100);
    expect(res(setPropValue(pan, null, l.id, "z", 1200, 0), l.id).matrix[4]).toBeGreaterThan(-100);
  });
});

describe("partículas", () => {
  const p = PARTICLE_PRESETS[0].value;
  it("son las mismas cada vez y respetan el ritmo", () => {
    expect(particlesAt(p, 2, 5)).toEqual(particlesAt(p, 2, 5));
    expect(particlesAt(p, 0, 5)).toHaveLength(1);
    const n = particlesAt(p, 5, 5).length;
    expect(n).toBeGreaterThan(p.rate * p.life * 0.8);
    expect(n).toBeLessThan(p.rate * p.life * 1.2);
  });
  it("se guardan con la capa y los valores raros se acotan", () => {
    const { l, doc } = setup();
    const d = setLayerAnim(doc, null, l.id, { particles: p });
    expect(sanitizeMotion({ comps: getMotion(d).comps })!.comps[0].anims[l.id].particles).toEqual(p);
    expect(sanitizeParticles({ rate: 1e9 })!.rate).toBe(200);
  });
});
