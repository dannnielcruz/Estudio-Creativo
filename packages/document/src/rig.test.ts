import { describe, expect, it } from "vitest";
import { addBone, addIk, newBone, removeBone, sanitizeRig, rigidFollow, setBind, skinPins, solveRig, rigOf } from "./rig";
import { newComposition, resolveFrame, sanitizeMotion, type Composition } from "./motion";

const key = (t: number, v: number) => ({ id: `k${t}${v}`, t, v, ease: "hold" as const });
const anim = (tracks: Record<string, ReturnType<typeof key>[]>) => ({ values: {}, tracks, parentId: null, pathLayerId: null, autoOrient: false, inT: 0, outT: null });

/** Brazo de dos huesos de 100 px, horizontal, con el codo doblado apenas. */
function arm(): { comp: Composition; a: string; b: string } {
  let comp = newComposition();
  const a = newBone(rigOf(comp), { x: 0, y: 0 }, { x: 100, y: 0 }, null);
  comp = addBone(comp, a);
  const b = newBone(rigOf(comp), { x: 100, y: 0 }, { x: 200, y: 1 }, a.id);
  comp = addBone(comp, b);
  return { comp, a: a.id, b: b.id };
}

describe("huesos", () => {
  it("cinemática directa: el hijo acompaña al principal", () => {
    const { comp, a, b } = arm();
    const posed = { ...comp, anims: { [a]: anim({ rotation: [key(0, 90)] }) } };
    const pose = solveRig(posed, 0);
    expect(pose.bones.get(b)!.head.x).toBeCloseTo(0);
    expect(pose.bones.get(b)!.head.y).toBeCloseTo(100);
    expect(pose.bones.get(b)!.angle).toBeCloseTo(90);
  });
  it("cinemática inversa: la punta llega al objetivo y el codo se puede invertir", () => {
    const base = arm();
    const made = addIk(base.comp, base.b, 2);
    // objetivo: (100, 100) desde la punta en reposo (200, 1)
    const comp = { ...made.comp, anims: { [made.id!]: anim({ x: [key(0, -100)], y: [key(0, 99)] }) } };
    const pose = solveRig(comp, 0);
    const tip = pose.bones.get(base.b)!.tail;
    expect(tip.x).toBeCloseTo(100, 0);
    expect(tip.y).toBeCloseTo(100, 0);
    const flipped = solveRig({ ...comp, rig: { ...rigOf(comp), iks: rigOf(comp).iks.map((k) => ({ ...k, flip: true })) } }, 0);
    expect(flipped.bones.get(base.b)!.tail.x).toBeCloseTo(100, 0);
    expect(flipped.bones.get(base.a)!.tail.x).not.toBeCloseTo(pose.bones.get(base.a)!.tail.x, 0);
  });
  it("cadenas largas: se acercan al objetivo", () => {
    const { comp, b } = arm();
    const c = newBone(rigOf(comp), { x: 200, y: 1 }, { x: 260, y: 1 }, b);
    const made = addIk(addBone(comp, c), c.id, 3);
    const posed = { ...made.comp, anims: { [made.id!]: anim({ x: [key(0, -140)], y: [key(0, 120)] }) } };
    const tip = solveRig(posed, 0).bones.get(c.id)!.tail;
    expect(Math.hypot(tip.x - 120, tip.y - 121)).toBeLessThan(2);
  });
  it("en reposo no hay chinchetas; al girar, sí", () => {
    const { comp, a } = arm();
    expect(skinPins(rigOf(comp), solveRig(comp, 0))).toEqual([]);
    const posed = { ...comp, anims: { [a]: anim({ rotation: [key(0, 30)] }) } };
    expect(skinPins(rigOf(posed), solveRig(posed, 0))).toHaveLength(5);
  });
  it("se guarda y se lee; las referencias rotas y los ciclos se descartan", () => {
    const { comp, a, b } = arm();
    const bound = setBind(comp, "capa", { mode: "rigid", boneId: b });
    const read = sanitizeMotion(JSON.parse(JSON.stringify({ version: 1, activeId: bound.id, comps: [bound] })))!;
    expect(read.comps[0].rig).toEqual(bound.rig);
    const bad = sanitizeRig({ bones: [{ ...rigOf(comp).bones[0], parentId: b }, rigOf(comp).bones[1]], iks: [{ id: "z", boneId: "no", length: 2 }], binds: { x: { mode: "rigid", boneId: "no" } } })!;
    expect(bad.bones.filter((x) => !x.parentId)).toHaveLength(1);
    expect(bad.iks).toEqual([]);
    expect(bad.binds).toEqual({});
    const gone = removeBone(bound, a);
    expect(rigOf(gone).bones[0].parentId).toBeNull();
    expect(rigOf(removeBone(gone, b)).bones).toEqual([]);
  });
});

describe("capas pegadas a huesos", () => {
  const layer = (id: string) => ({ id, kind: "shape", shape: "rect", name: id, visible: true, locked: false, opacity: 1, blendMode: "normal", x: 0, y: 0, width: 10, height: 10, fill: "#000000", stroke: null, strokeWidth: 0, radius: 0 });
  it("la capa gira con el hueso, sus hijas la siguen y la exportación da la misma posición", () => {
    const { comp, a } = arm();
    let c: Composition = { ...comp, duration: 1, fps: 10, anims: { [a]: anim({ rotation: [key(0, 90)] }), child: { ...anim({}), parentId: "arm" } } };
    c = setBind(c, "arm", { mode: "rigid", boneId: a });
    const doc = { width: 200, height: 200, layers: [layer("arm"), layer("child")] } as never;
    const res = resolveFrame(doc, c, 0);
    // (10, 0) girado 90° alrededor del origen
    for (const id of ["arm", "child"]) {
      const m = res.get(id)!.matrix;
      expect(m[0] * 10 + m[4]).toBeCloseTo(0);
      expect(m[1] * 10 + m[5]).toBeCloseTo(10);
    }
    const q = rigidFollow(c, "arm")!(0, 5, 5, 0);
    expect(q.x).toBeCloseTo(-5);
    expect(q.y).toBeCloseTo(5);
    expect(q.rot).toBeCloseTo(90);
    expect(rigidFollow(c, "child")).toBeNull();
  });
});
