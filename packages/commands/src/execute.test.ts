import { History, createDocument, newShapeLayer, type StudioDocument } from "@estudio/document";
import { describe, expect, it } from "vitest";
import { CommandSession, response, type Command } from "./index";

const sky = { kind: "agent", id: "sky", name: "Sky" } as const;
const box = (id: string, extra = {}) => newShapeLayer({ id, x: 0, y: 0, ...extra });
const project = (...layers: StudioDocument["layers"]): StudioDocument => ({
  ...createDocument({ name: "Prueba", width: 800, height: 600 }),
  layers,
});
const ask = (doc: StudioDocument, commands: Command[], over: Record<string, unknown> = {}) => ({
  protocol: 1,
  projectId: doc.id,
  expectedRevision: 0,
  idempotencyKey: "clave-0001",
  dryRun: false,
  commands,
  ...over,
});
const rename = (layerId: string, name: string): Command => ({ type: "layer.rename", layerId, name });
const run = (session: CommandSession, doc: StudioDocument, input: unknown) => {
  const result = session.run(doc, input, sky);
  response.parse(result.response); // toda respuesta cumple el contrato
  return result;
};

describe("ejecución de comandos", () => {
  it("aplica todo como una sola entrada de historial, con autor, que se deshace de un golpe", () => {
    const doc = project(box("a"));
    const session = new CommandSession();
    const { response: res, commit } = run(
      session,
      doc,
      ask(doc, [rename("a", "Fondo"), { type: "layer.addText", layerId: "texto_nuevo", text: "Hola", x: 5, y: 6 }]),
    );
    expect(res).toEqual({ status: "applied", revision: 1, changed: ["a", "texto_nuevo"] });
    expect(commit!.doc.layers.map((l) => l.name)).toEqual(["Fondo", "Texto"]);
    expect(commit!.doc.layers[1]).toMatchObject({ id: "texto_nuevo", fontSize: 64, color: "#111111" });
    const history = new History(doc);
    history.push(commit!.doc, commit!.label, commit!.author);
    expect(history.list[1]).toMatchObject({ label: "Sky: 2 cambios", author: sky });
    expect(history.undo()).toBe(doc);
  });

  it("si un comando falla no se aplica ninguno", () => {
    const doc = project(box("a"));
    const session = new CommandSession();
    const { response: res, commit } = run(session, doc, ask(doc, [rename("a", "Fondo"), rename("no-existe", "x")]));
    expect(res).toMatchObject({ status: "error", error: { code: "target_not_found", commandIndex: 1 } });
    expect(commit).toBeUndefined();
    expect(session.revision).toBe(0);
  });

  it("dryRun dice qué cambiaría y no mueve nada ni gasta la clave", () => {
    const doc = project(box("a"));
    const session = new CommandSession();
    const dry = run(session, doc, ask(doc, [rename("a", "Fondo")], { dryRun: true }));
    expect(dry).toEqual({ response: { status: "preview", revision: 0, changed: ["a"] } });
    expect(run(session, doc, ask(doc, [rename("a", "Fondo")])).commit).toBeDefined();
  });

  it("repetir la misma petición no la aplica dos veces; la misma clave con otra cosa se rechaza", () => {
    const doc = project(box("a"));
    const session = new CommandSession();
    const input = ask(doc, [{ type: "layer.addText", layerId: "texto_nuevo", text: "Hola", x: 0, y: 0 }]);
    const first = run(session, doc, input);
    const again = run(session, first.commit!.doc, input);
    expect(again).toEqual({ response: first.response });
    const other = run(session, first.commit!.doc, ask(doc, [rename("a", "x")], { expectedRevision: 1 }));
    expect(other.response).toMatchObject({ error: { code: "idempotency_mismatch" } });
  });

  it("si la persona editó, la petición preparada antes no pisa nada", () => {
    const doc = project(box("a"));
    const session = new CommandSession();
    expect(session.observe(doc)).toBe(0);
    const edited = { ...doc, name: "Editado" };
    expect(run(session, edited, ask(doc, [rename("a", "x")])).response).toMatchObject({
      revision: 1,
      error: { code: "revision_conflict" },
    });
  });

  it("respeta el candado, los grupos, los ids y el proyecto", () => {
    const doc = project(box("a", { groupId: "g" }), box("b", { groupId: "g" }), box("c", { locked: true }));
    const code = (command: Command, over = {}) => {
      const res = run(new CommandSession(), doc, ask(doc, [command], over)).response;
      return res.status === "error" ? res.error.code : res.status;
    };
    expect(code(rename("c", "x"))).toBe("target_locked");
    expect(code({ type: "layer.setVisible", layerId: "c", visible: false })).toBe("applied");
    expect(code({ type: "layer.reorder", layerId: "a", toIndex: 2 })).toBe("not_available");
    expect(code({ type: "layer.reorder", layerId: "a", toIndex: 1 })).toBe("applied");
    expect(code({ type: "layer.reorder", layerId: "a", toIndex: 3 })).toBe("invalid_request");
    expect(code({ type: "layer.addText", layerId: "texto_nuevo", text: "", x: 0, y: 0 }, { projectId: "otro" })).toBe("project_not_found");
    const taken = project(box("capa_tomada"));
    const dup = run(new CommandSession(), taken, ask(taken, [{ type: "layer.addText", layerId: "capa_tomada", text: "", x: 0, y: 0 }]));
    expect(dup.response).toMatchObject({ error: { code: "duplicate_id" } });
  });

  it("pedir lo que ya está no crea historial ni sube la revisión", () => {
    const doc = project(box("a"));
    const result = run(new CommandSession(), doc, ask(doc, [{ type: "layer.setOpacity", layerId: "a", opacity: 1 }]));
    expect(result).toEqual({ response: { status: "applied", revision: 0, changed: [] } });
  });
});
