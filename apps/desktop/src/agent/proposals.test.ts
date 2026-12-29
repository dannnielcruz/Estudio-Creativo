import { writeProposal } from "@estudio/commands";
import { addLayer, bytesToBase64, createDocument, newShapeLayer } from "@estudio/document";
import * as ed from "@noble/ed25519";
import { beforeEach, expect, test, vi } from "vitest";
import { addSigner, listSigners, removeSigner, reviewProposal } from "./proposals";

const data = new Map<string, string>();
beforeEach(() => {
  data.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) });
});

test("solo acepta lo firmado por alguien de la lista y no toca el documento", async () => {
  const secretKey = ed.utils.randomSecretKey();
  const publicKey = bytesToBase64(await ed.getPublicKeyAsync(secretKey));
  const layer = newShapeLayer({ x: 1, y: 1, shape: "rect" });
  const doc = addLayer(createDocument({ name: "Cartel", width: 100, height: 100 }), layer, null);
  const signer = await addSigner("Sky", publicKey);
  const bytes = await writeProposal({ id: "propuesta-1", appVersion: "0.1.7", authorId: signer.id, doc, secretKey, commands: [{ type: "layer.rename", layerId: layer.id, name: "Fondo" }] });

  const review = await reviewProposal(bytes, doc);
  expect(review).toMatchObject({ ok: true, author: "Sky", changes: [`Cambiar el nombre de «${layer.name}» a «Fondo»`] });
  expect(review.ok && review.after.layers[0].name).toBe("Fondo");
  expect(doc.layers[0].name).toBe(layer.name);

  const changed = { ...doc, layers: [{ ...layer, opacity: 0.5 }] };
  expect(await reviewProposal(bytes, changed)).toMatchObject({ ok: false });
  removeSigner(signer.id);
  expect(listSigners()).toEqual([]);
  expect(await reviewProposal(bytes, doc)).toMatchObject({ ok: false });
  await expect(addSigner("x", "no-es-clave")).rejects.toThrow();
});
