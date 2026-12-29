import { History, createDocument, newShapeLayer } from "@estudio/document";
import { describe, expect, it } from "vitest";
import { agentRevision, applyAgentRequest } from "./apply";

const author = { kind: "agent", id: "sky", name: "Sky" } as const;
const open = () => {
  const doc = { ...createDocument(), layers: [newShapeLayer({ id: "a", x: 0, y: 0 })] };
  return { doc, history: new History(doc) };
};
const rename = (projectId: string, expectedRevision: number, key: string) => ({
  protocol: 1,
  projectId,
  expectedRevision,
  idempotencyKey: key,
  dryRun: false,
  commands: [{ type: "layer.rename", layerId: "a", name: "Fondo" }],
});

describe("comandos de agente en la app", () => {
  it("el cambio queda en el historial con autor y se deshace; lo editado a mano invalida la revisión vieja", () => {
    const { doc, history } = open();
    const revision = agentRevision(doc);
    const done = applyAgentRequest({ doc, history, busy: false, author, input: rename(doc.id, revision, "clave-0001") });
    expect(done.response.status).toBe("applied");
    expect(history.current).toBe(done.doc);
    expect(history.list.at(-1)!.author).toEqual(author);
    const undone = history.undo();
    expect(undone).toBe(doc);
    const stale = applyAgentRequest({ doc: undone, history, busy: false, author, input: rename(doc.id, revision + 1, "clave-0002") });
    expect(stale.response).toMatchObject({ error: { code: "revision_conflict" } });
  });

  it("no se mete en medio de un cambio sin terminar", () => {
    const { doc, history } = open();
    const preview = { ...doc, name: "arrastrando" };
    const input = rename(doc.id, agentRevision(doc), "clave-0001");
    for (const o of [
      { doc: preview, busy: false },
      { doc, busy: true },
    ]) {
      expect(applyAgentRequest({ ...o, history, author, input }).response).toMatchObject({ error: { code: "not_available" } });
    }
    expect(history.list).toHaveLength(1);
  });
});
