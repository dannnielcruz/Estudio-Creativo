import { createDocument, newShapeLayer, readProjectPackage, writeProjectPackage, type StudioDocument } from "@estudio/document";
import * as ed from "@noble/ed25519";
import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { AVAILABLE_COMMANDS, fingerprint, proposalConflicts, readProposal, writeProposal, type Command, type Pairing } from "./index";

const secretKey = ed.utils.randomSecretKey();
const sky: Pairing = { id: "sky", name: "Sky", publicKey: await ed.getPublicKeyAsync(secretKey) };
const project = (): StudioDocument => ({
  ...createDocument({ name: "Prueba" }),
  layers: [newShapeLayer({ id: "a", x: 0, y: 0 }), newShapeLayer({ id: "b", x: 0, y: 0 })],
});
const rename: Command = { type: "layer.rename", layerId: "a", name: "Fondo" };
const make = (doc: StudioDocument, commands: Command[] = [rename], now?: number) =>
  writeProposal({ id: "propuesta-1", appVersion: "0.1.7", authorId: "sky", doc, commands, secretKey, now });
const read = (bytes: Uint8Array, doc: StudioDocument, over: Partial<Parameters<typeof readProposal>[1]> = {}) =>
  readProposal(bytes, { projectId: doc.id, pairing: (id) => (id === sky.id ? sky : undefined), ...over });
const code = async (result: ReturnType<typeof read>) => {
  const r = await result;
  return r.ok ? "ok" : r.error.code;
};

describe("archivo de propuesta", () => {
  it("se lee lo que se escribió y el autor sale del emparejamiento", async () => {
    const doc = project();
    const result = await read(await make(doc), doc);
    expect(result).toMatchObject({ ok: true, author: { name: "Sky" }, proposal: { commands: [rename] } });
  });

  it("rechaza otro autor, firma ajena, otro proyecto, caducada y contenido cambiado", async () => {
    const doc = project();
    const bytes = await make(doc);
    expect(await code(read(bytes, doc, { pairing: () => undefined }))).toBe("unknown_author");
    expect(await code(read(bytes, doc, { pairing: () => ({ ...sky, revoked: true }) }))).toBe("unknown_author");
    const stranger = await ed.getPublicKeyAsync(ed.utils.randomSecretKey());
    expect(await code(read(bytes, doc, { pairing: () => ({ ...sky, publicKey: stranger }) }))).toBe("bad_signature");
    expect(await code(read(bytes, doc, { projectId: "otro" }))).toBe("other_project");
    expect(await code(read(await make(doc, [rename], Date.now() - 8 * 86_400_000), doc))).toBe("expired");
    const files = unzipSync(bytes);
    files["commands.json"] = strToU8(JSON.stringify([{ ...rename, name: "Otro" }]));
    expect(await code(read(zipSync(files), doc))).toBe("invalid");
  });

  it("rechaza entradas de más, rutas, bombas y basura", async () => {
    const doc = project();
    const files = unzipSync(await make(doc));
    for (const extra of ["../../fuera.txt", "/etc/passwd", "a\\b", "resources/x.png"]) {
      expect(await code(read(zipSync({ ...files, [extra]: strToU8("x") }), doc))).toBe("invalid");
    }
    const bomb = zipSync({ ...files, "commands.json": new Uint8Array(11 * 1024 * 1024) });
    expect(bomb.length).toBeLessThan(100_000);
    expect(await code(read(bomb, doc))).toBe("too_large");
    expect(await code(read(new Uint8Array(13 * 1024 * 1024), doc))).toBe("too_large");
    expect(await code(read(strToU8("no es un zip"), doc))).toBe("invalid");
    const whole = await make(doc);
    expect(await code(read(whole.subarray(0, whole.length / 2), doc))).toBe("invalid");
  });

  it("solo hay conflicto si cambió lo que la propuesta toca", async () => {
    const doc = project();
    const result = await read(await make(doc), doc);
    if (!result.ok) throw new Error(result.error.message);
    const [a, b] = doc.layers;
    expect(await proposalConflicts({ ...doc, layers: [a, { ...b, name: "Cambiada" }] }, result.proposal)).toBeNull();
    const clash = await proposalConflicts({ ...doc, layers: [{ ...a, x: 9 }, b] }, result.proposal);
    expect(clash).toMatchObject({ code: "conflict", layerIds: ["a"] });
  });

  it("guardar y abrir el proyecto no cambia la huella de las capas", async () => {
    const doc = project();
    const reopened = await readProjectPackage((await writeProjectPackage(doc)).bytes);
    expect(await fingerprint(reopened.doc.layers)).toBe(await fingerprint(doc.layers));
  });

  it("el inventario nombra todos los comandos", () => {
    expect(AVAILABLE_COMMANDS).toEqual([
      "layer.rename",
      "layer.setVisible",
      "layer.setOpacity",
      "layer.setBlendMode",
      "layer.setPosition",
      "layer.reorder",
      "layer.addText",
      "comment.add",
      "comment.reply",
      "deck.manual",
      "deck.create",
      "deck.addSlide",
      "element.insert",
      "video.addTemplate",
      "doc.set",
      "doc.insert",
      "doc.remove",
    ]);
  });
});
