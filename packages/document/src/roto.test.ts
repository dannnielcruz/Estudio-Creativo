import { describe, expect, it } from "vitest";
import { addRotoPoint, newRoto, removeRotoKey, removeRotoPoint, rotoAt, sanitizeRoto, setRotoKey, type ClipRoto } from "./roto";

const base: ClipRoto = { keys: [{ t: 1, p: [0, 0, 1, 0, 0, 1] }], feather: 0, invert: false };
const two = setRotoKey(base, 3, [0.2, 0.2, 1.2, 0.2, 0.2, 1.2]);

describe("rotoscopía", () => {
  it("interpola entre claves y se queda quieta fuera", () => {
    expect(rotoAt(two, 0)).toEqual(base.keys[0].p);
    expect(rotoAt(two, 2)[0]).toBeCloseTo(0.1);
    expect(rotoAt(two, 9)).toEqual(two.keys[1].p);
  });
  it("vértices y claves se añaden y quitan en todas a la vez", () => {
    const more = addRotoPoint(two, 2);
    expect(more.keys.map((k) => k.p.length)).toEqual([8, 8]);
    expect(more.keys[0].p.slice(6)).toEqual([0, 0.5]);
    expect(removeRotoPoint(more, 3).keys).toEqual(two.keys);
    expect(removeRotoPoint(two, 0)).toBe(two); // nunca menos de 3
    expect(removeRotoKey(two, 3).keys).toEqual(base.keys);
    expect(removeRotoKey(base, 1)).toBe(base); // siempre queda una
  });
  it("con «seguir», la forma acompaña al punto entre claves", () => {
    const track = { t0: 0, step: 1, x: [0, 0, 0.5, 0], y: [0, 0, 0, 0], lost: 0 };
    expect(rotoAt({ ...two, follow: true }, 2, track)[0]).toBeCloseTo(0.6);
    expect(rotoAt({ ...two, follow: true }, 3, track)).toEqual(two.keys[1].p);
  });
  it("el saneado descarta lo roto", () => {
    expect(sanitizeRoto({ keys: [{ t: 0, p: [0, 0] }] })).toBeUndefined();
    expect(sanitizeRoto({ keys: [newRoto(0).keys[0], { t: 1, p: [1, 2, 3, 4, 5, 6] }], feather: 9 })).toMatchObject({ keys: [{ t: 0 }], feather: 0.1 });
    expect(sanitizeRoto(newRoto(2))).toEqual(newRoto(2));
  });
});
