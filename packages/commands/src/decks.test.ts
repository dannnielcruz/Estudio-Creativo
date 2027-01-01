import { createDocument, decksOf, type StudioDocument } from "@estudio/document";
import { describe, expect, it } from "vitest";
import { CommandSession } from "./execute";
import { PROTOCOL_VERSION } from "./schema";

const run = (session: CommandSession, doc: StudioDocument, commands: unknown[], key: string) =>
  session.run(
    doc,
    { protocol: PROTOCOL_VERSION, projectId: doc.id, expectedRevision: session.revision, idempotencyKey: key, dryRun: false, commands },
    { kind: "agent", id: "a", name: "Agente" },
  );

describe("presentaciones por comando", () => {
  it("crea el manual, una presentación y sus láminas, y no pisa un manual que ya existe", () => {
    const session = new CommandSession(0);
    const made = run(
      session,
      createDocument({ name: "p" }),
      [
        { type: "deck.manual", deckId: "manual-agente" },
        { type: "deck.create", deckId: "propuesta-01", name: "Propuesta" },
        { type: "deck.addSlide", deckId: "propuesta-01", slideId: "lamina-0001", layout: "contenido", title: "Objetivo" },
        { type: "layer.rename", layerId: "lamina-0001-1", name: "Fondo claro" },
      ],
      "pedido-0001",
    );
    expect(made.response.status).toBe("applied");
    const doc = made.commit!.doc;
    expect(decksOf(doc).map((d) => d.slides.length > 0)).toEqual([true, true]);
    expect(doc.layers.some((l) => l.kind === "text" && l.text === "Objetivo")).toBe(true);
    const again = run(session, doc, [{ type: "deck.manual", deckId: "manual-agente" }], "pedido-0002");
    expect(again.response).toMatchObject({ status: "error", error: { code: "duplicate_id" } });
  });
});
