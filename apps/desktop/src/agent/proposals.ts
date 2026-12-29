/**
 * Propuestas de agentes (ADR 0075): en quién se confía y qué pasa al abrir un archivo. Vale en escritorio, tablet y
 * navegador, sin red. La lista de firmantes es de este equipo: ningún proyecto puede añadirse a ella.
 */
import { CommandSession, PROTOCOL_VERSION, proposalConflicts, readProposal, signerId, type Command, type Pairing, type Proposal } from "@estudio/commands";
import { base64ToBytes, bytesToBase64, type StudioDocument } from "@estudio/document";

const KEY = "estudio.agentes.firmas";

export interface Signer { id: string; name: string; publicKey: string }

export function listSigners(): Signer[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((s): s is Signer => typeof s?.id === "string" && typeof s?.name === "string" && typeof s?.publicKey === "string") : [];
  } catch { return []; }
}

const store = (list: Signer[]) => localStorage.setItem(KEY, JSON.stringify(list));

/** `publicKey` es la clave Ed25519 del agente en base64 (32 bytes). No es secreta. */
export async function addSigner(name: string, publicKey: string): Promise<Signer> {
  const clean = name.trim();
  if (!clean || clean.length > 60) throw new Error("Escribe un nombre de hasta 60 caracteres.");
  let bytes: Uint8Array;
  try { bytes = base64ToBytes(publicKey.trim()); } catch { bytes = new Uint8Array(); }
  if (bytes.length !== 32) throw new Error("Esa no es una clave de firma válida.");
  const signer = { id: await signerId(bytes), name: clean, publicKey: bytesToBase64(bytes) };
  store([...listSigners().filter((s) => s.id !== signer.id), signer]);
  return signer;
}

export const removeSigner = (id: string) => store(listSigners().filter((s) => s.id !== id));

const pairing = (id: string): Pairing | undefined => {
  const signer = listSigners().find((s) => s.id === id);
  return signer && { id: signer.id, name: signer.name, publicKey: base64ToBytes(signer.publicKey) };
};

/** Lo que hará cada comando, en palabras. Los nombres son los que la capa tiene justo antes de ese comando. */
export function describeCommands(doc: StudioDocument, commands: Command[]): string[] {
  const names = new Map(doc.layers.map((l) => [l.id, l.name]));
  return commands.map((c) => {
    if (c.type === "layer.addText") {
      names.set(c.layerId, c.name ?? c.text);
      return `Añadir el texto «${c.text}»`;
    }
    const name = `«${names.get(c.layerId) ?? c.layerId}»`;
    switch (c.type) {
      case "layer.rename":
        names.set(c.layerId, c.name);
        return `Cambiar el nombre de ${name} a «${c.name}»`;
      case "layer.setVisible": return `${c.visible ? "Mostrar" : "Ocultar"} ${name}`;
      case "layer.setOpacity": return `Opacidad de ${name} al ${Math.round(c.opacity * 100)} %`;
      case "layer.setBlendMode": return `Modo de fusión de ${name}: ${c.blendMode}`;
      case "layer.setPosition": return `Mover ${name} a ${Math.round(c.x)}, ${Math.round(c.y)}`;
      case "layer.reorder": return `Llevar ${name} a la posición ${c.toIndex + 1} contando desde abajo`;
    }
  });
}

/** La petición que aplica la propuesta. Cada intento lleva su clave: tras deshacer se puede volver a aplicar. */
export const proposalRequest = (doc: StudioDocument, proposal: Proposal, revision: number) => ({
  protocol: PROTOCOL_VERSION,
  projectId: doc.id,
  expectedRevision: revision,
  idempotencyKey: `propuesta-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
  dryRun: false,
  commands: proposal.commands,
});

export type Review =
  | { ok: true; proposal: Proposal; author: string; changes: string[]; after: StudioDocument }
  | { ok: false; message: string };

/** Comprueba el archivo y calcula el resultado **sin tocar** el documento. */
export async function reviewProposal(bytes: Uint8Array, doc: StudioDocument): Promise<Review> {
  const read = await readProposal(bytes, { projectId: doc.id, pairing });
  if (!read.ok) return { ok: false, message: read.error.message };
  const conflict = await proposalConflicts(doc, read.proposal);
  if (conflict) {
    const names = (conflict.layerIds ?? []).map((id) => doc.layers.find((l) => l.id === id)?.name).filter(Boolean);
    return { ok: false, message: names.length ? `${conflict.message} Capas: ${names.join(", ")}.` : conflict.message };
  }
  const author = { kind: "agent" as const, id: read.author.id, name: read.author.name };
  // Una sesión desechable: ejecuta sobre una copia en memoria y no toca el historial.
  const run = new CommandSession(0).run(doc, proposalRequest(doc, read.proposal, 0), author);
  if (run.response.status === "error") return { ok: false, message: run.response.error.message };
  return { ok: true, proposal: read.proposal, author: read.author.name, changes: describeCommands(doc, read.proposal.commands), after: run.commit?.doc ?? doc };
}
