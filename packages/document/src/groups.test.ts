import { describe, expect, it } from "vitest";
import { createDocument, addLayer } from "./document";
import { newPathLayer } from "./vector";
import { rectPath } from "./path";
import { createGroup, dissolveGroup, groupMembers, groupOf, placeLayerBeside, updateGroup } from "./groups";

const mk = () => {
  let doc = createDocument({ name: "t", width: 400, height: 400 });
  const ls = [0, 1, 2, 3].map((i) => newPathLayer({ subpaths: rectPath(10, 10), x: i * 20, y: 0 }));
  for (const l of ls) doc = addLayer(doc, l);
  return { doc, ids: ls.map((l) => l.id) };
};

describe("grupos de capas", () => {
  it("agrupa y deja las capas contiguas en el sitio de la más alta", () => {
    const { doc, ids } = mk();
    const r = createGroup(doc, [ids[0], ids[2]], "Mi grupo");
    expect(r.groupId).toBeTruthy();
    const order = r.doc.layers.map((l) => l.id);
    expect(order).toEqual([ids[1], ids[0], ids[2], ids[3]]);
    expect(groupMembers(r.doc, r.groupId!)).toEqual([ids[0], ids[2]]);
    expect(r.doc.groups?.[0].name).toBe("Mi grupo");
  });
  it("propiedades del grupo y valores por defecto", () => {
    const { doc, ids } = mk();
    const r = createGroup(doc, ids.slice(0, 2));
    const g = groupOf(r.doc, r.groupId!);
    expect(g.opacity).toBe(1); expect(g.visible).toBe(true); expect(g.blendMode).toBe("normal");
    const d2 = updateGroup(r.doc, r.groupId!, { opacity: 0.5, blendMode: "multiply", visible: false, collapsed: true });
    expect(groupOf(d2, r.groupId!)).toMatchObject({ opacity: 0.5, blendMode: "multiply", visible: false, collapsed: true });
  });
  it("desagrupar borra los datos del grupo", () => {
    const { doc, ids } = mk();
    const r = createGroup(doc, ids.slice(0, 2));
    const d2 = dissolveGroup(r.doc, r.groupId!);
    expect(d2.groups).toBeUndefined();
    expect(d2.layers.every((l) => !l.groupId)).toBe(true);
  });
  it("soltar una capa junto a un miembro la mete en el grupo y junto a una suelta la saca", () => {
    const { doc, ids } = mk();
    const r = createGroup(doc, [ids[0], ids[1]]);
    const joined = placeLayerBeside(r.doc, ids[3], ids[1]);
    expect(joined.layers.find((l) => l.id === ids[3])!.groupId).toBe(r.groupId);
    const out = placeLayerBeside(joined, ids[0], ids[2]);
    expect(out.layers.find((l) => l.id === ids[0])!.groupId).toBeNull();
  });
  it("un grupo sin miembros desaparece de groups", () => {
    const { doc, ids } = mk();
    const r = createGroup(doc, [ids[0]]);
    const r2 = createGroup(r.doc, [ids[0]]);
    expect(r2.doc.groups).toHaveLength(1);
  });
});
