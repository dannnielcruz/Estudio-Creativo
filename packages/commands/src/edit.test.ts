import { createDocument, newShapeLayer, newTextLayer, type StudioDocument } from "@estudio/document";
import { describe, expect, it } from "vitest";
import { CLOSED_SECTIONS, CommandSession, WRITABLE_SECTIONS, type Command } from "./index";

const sky = { kind: "agent", id: "sky", name: "Sky" } as const;
const project = (extra: Partial<StudioDocument> = {}): StudioDocument => ({
  ...createDocument({ name: "Prueba", width: 800, height: 600 }),
  layers: [newShapeLayer({ id: "a", x: 0, y: 0 }), newShapeLayer({ id: "b", x: 10, y: 10 })],
  ...extra,
});
const run = (doc: StudioDocument, ...commands: unknown[]) =>
  new CommandSession(0).run(
    doc,
    { protocol: 1, projectId: doc.id, expectedRevision: 0, idempotencyKey: "clave-0001", dryRun: false, commands: commands as Command[] },
    sky,
  );
const applied = (doc: StudioDocument, ...commands: unknown[]) => {
  const out = run(doc, ...commands);
  expect(out.response).toMatchObject({ status: "applied" });
  return out.commit!.doc;
};
const refused = (doc: StudioDocument, command: unknown, code: string) => {
  const out = run(doc, command);
  expect(out.response).toMatchObject({ status: "error", error: { code } });
  expect(out.commit).toBeUndefined();
};
const a = { id: "a" };

describe("edición general", () => {
  it("cambia, añade y quita contenido por id, sin tocar el resto", () => {
    const doc = project();
    const next = applied(
      doc,
      { type: "doc.set", path: ["layers", a, "width"], value: 321 },
      { type: "doc.insert", path: ["layers"], value: { ...newTextLayer({ id: "t", x: 1, y: 2 }), text: "Hola" } },
      { type: "doc.set", path: ["background"], value: "#ff0000" },
      { type: "doc.insert", path: ["guides"], value: { id: "g1", axis: "x", pos: 40 } },
    );
    expect(next.layers.map((l) => l.id)).toEqual(["a", "b", "t"]);
    expect(next.layers[0]).toMatchObject({ width: 321 });
    expect(next.layers[1]).toBe(doc.layers[1]);
    expect(next.assets).toBe(doc.assets);
    expect(next.background).toBe("#ff0000");
    expect(next.guides).toEqual([{ id: "g1", axis: "x", pos: 40 }]);
    const after = applied(next, { type: "doc.remove", path: ["layers", { id: "b" }] });
    expect(after.layers.map((l) => l.id)).toEqual(["a", "t"]);
  });

  it("llega a partes que no tienen comando propio", () => {
    const next = applied(project(), {
      type: "doc.insert",
      path: ["artboards"],
      value: { id: "m1", name: "Historia", x: 0, y: 0, width: 1080, height: 1920 },
    });
    expect(next.artboards.at(-1)).toMatchObject({ id: "m1", width: 1080 });
  });

  it("rechaza lo que el formato descartaría o recortaría", () => {
    const doc = project();
    refused(doc, { type: "doc.set", path: ["layers", a, "inventado"], value: 1 }, "invalid_request");
    refused(doc, { type: "doc.set", path: ["layers", a, "opacity"], value: 7 }, "invalid_request");
    refused(doc, { type: "doc.set", path: ["layers", a, "kind"], value: "raro" }, "invalid_request");
    refused(doc, { type: "doc.set", path: ["width"], value: -1 }, "invalid_request");
    refused(doc, { type: "doc.set", path: ["layers", { id: "no" }, "x"], value: 1 }, "target_not_found");
    refused(doc, { type: "doc.insert", path: ["layers"], value: newShapeLayer({ id: "a", x: 0, y: 0 }) }, "duplicate_id");
  });

  it("no escribe imágenes, medios, rutas de archivos, voz ni la identidad del proyecto", () => {
    const doc = project();
    for (const command of [
      { type: "doc.set", path: ["assets"], value: {} },
      { type: "doc.set", path: ["id"], value: "otro" },
      { type: "doc.set", path: ["voice"], value: {} },
      { type: "doc.set", path: ["timeline", "media"], value: {} },
      { type: "doc.set", path: ["timeline"], value: {} },
      { type: "doc.set", path: ["layers", a, "link"], value: { path: "/etc/passwd" } },
      { type: "doc.set", path: ["layers", a], value: { ...doc.layers[0], link: { path: "/etc/passwd" } } },
      { type: "doc.set", path: ["layers", a, "name"], value: "data:text/plain,hola" },
      { type: "doc.set", path: ["layers", a, "__proto__"], value: 1 },
    ])
      refused(doc, command, "invalid_request");
  });

  it("comenta y responde firmando como agente, sin escribir la sección directamente", () => {
    const next = applied(
      project(),
      { type: "comment.add", commentId: "comentario-1", text: "Revisé esto", layerId: "a", x: 5, y: 6 },
      { type: "comment.reply", commentId: "comentario-1", replyId: "respuesta-1", text: "Y esto" },
    );
    expect(next.review!.comments[0]).toMatchObject({ author: "Sky", agent: true, anchor: { layerId: "a", x: 5, y: 6, dx: 5, dy: 6 } });
    expect(next.review!.comments[0]!.replies[0]).toMatchObject({ author: "Sky", agent: true });
    refused(next, { type: "doc.set", path: ["review"], value: {} }, "invalid_request");
    refused(next, { type: "comment.reply", commentId: "no-existe", replyId: "respuesta-2", text: "x" }, "target_not_found");
    refused(next, { type: "comment.add", commentId: "comentario-1", text: "x" }, "duplicate_id");
    refused(next, { type: "comment.add", commentId: "comentario-2", text: "x", author: "Dani" }, "invalid_request");
  });

  it("respeta el candado, menos para mostrar, ocultar o quitarlo", () => {
    const doc = project({ layers: [newShapeLayer({ id: "a", x: 0, y: 0, locked: true })] });
    refused(doc, { type: "doc.remove", path: ["layers", a] }, "target_locked");
    refused(doc, { type: "doc.set", path: ["layers", a, "name"], value: "otra" }, "target_locked");
    expect(applied(doc, { type: "doc.set", path: ["layers", a, "locked"], value: false }).layers[0]!.locked).toBe(false);
    refused(doc, { type: "doc.set", path: ["layers"], value: [] }, "target_locked");
    expect(applied(doc, { type: "doc.set", path: ["layers", a, "visible"], value: false }).layers[0]!.visible).toBe(false);
  });

  it("toda parte del documento está declarada como escribible o cerrada", () => {
    // Si el formato gana una sección, el tipo obliga a ponerla en una de las dos listas de `edit.ts`.
    type Declared = (typeof WRITABLE_SECTIONS)[number] | keyof typeof CLOSED_SECTIONS;
    const none: Exclude<keyof StudioDocument, Declared> extends never ? true : never = true;
    expect(none).toBe(true);
  });
});
