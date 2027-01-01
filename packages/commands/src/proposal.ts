/**
 * Archivo `.estudio-propuesta` (ADR 0075): los cambios que un agente preparó sobre una copia del proyecto.
 * Es entrada **no confiable**: se valida entera antes de enseñar nada y, si algo falla, se rechaza entera.
 *
 * Es un zip con tres entradas y ninguna más: `manifest.json`, `commands.json` y `signature.ed25519` (firma del
 * manifiesto). Nada se escribe en disco, así que ningún nombre del archivo puede salirse a otra carpeta.
 */
import { FILE_VERSION, sha256Hex, type StudioDocument } from "@estudio/document";
import * as ed from "@noble/ed25519";
import { Unzip, UnzipInflate, strToU8, zipSync } from "fflate";
import { z } from "zod";
import { canonical, editedLayer, normalized } from "./edit";
import { COMMAND_LIMITS, command, type Command } from "./schema";

export const PROPOSAL_FORMAT = "estudio-propuesta";
export const PROPOSAL_VERSION = 1;

export const PROPOSAL_LIMITS = {
  /** el archivo y la suma de lo descomprimido; todavía no hay comandos que lleven imágenes */
  fileBytes: 12 * 1024 * 1024,
  manifestBytes: 1024 * 1024,
  commandsBytes: 10 * 1024 * 1024,
  /** descomprimido/comprimido, a partir de 1 MB de salida */
  ratio: 100,
  lifetimeMs: 7 * 24 * 60 * 60 * 1000,
  /** margen para relojes que no coinciden */
  clockSkewMs: 10 * 60 * 1000,
} as const;

const ENTRIES = ["manifest.json", "commands.json", "signature.ed25519"] as const;
type Entry = (typeof ENTRIES)[number];

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const id = z.string().min(1).max(COMMAND_LIMITS.refLength);
const manifestSchema = z.strictObject({
  format: z.literal(PROPOSAL_FORMAT),
  version: z.literal(PROPOSAL_VERSION),
  id: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/),
  appVersion: z.string().max(40),
  fileVersion: z.int().min(1),
  projectId: id,
  /** quién dice ser; solo vale si la firma coincide con la clave emparejada */
  authorId: id,
  createdAt: z.int().min(0),
  expiresAt: z.int().min(0),
  /** huella de todas las capas de la copia sobre la que se trabajó (informativa) */
  baseHash: hash,
  /** huella de cada capa que ya existía y que los comandos tocan */
  targets: z.record(id, hash),
  /** orden de la pila, solo si algún comando reordena */
  orderHash: hash.optional(),
  commandsSha256: hash,
});
export type ProposalManifest = z.infer<typeof manifestSchema>;

export type ProposalErrorCode =
  "invalid" | "too_large" | "expired" | "other_project" | "version_mismatch" | "unknown_author" | "bad_signature" | "conflict";

export interface ProposalError {
  code: ProposalErrorCode;
  message: string;
  /** capas que cambiaron desde que se sacó la copia */
  layerIds?: string[];
}

export interface Proposal {
  manifest: ProposalManifest;
  commands: Command[];
}

/** Lo que la app guardó al emparejar. El nombre del autor sale de aquí, nunca del archivo. */
export interface Pairing {
  id: string;
  name: string;
  publicKey: Uint8Array;
  revoked?: boolean;
}

export const fingerprint = (value: unknown): Promise<string> => sha256Hex(strToU8(canonical(value)));
const orderOf = (doc: StudioDocument) => doc.layers.map((l) => l.id);

/**
 * De qué depende cada comando: una capa concreta, o una sección entera (`@timeline`, `@ui`…). Añadir a una lista de
 * primer nivel no pisa nada. `added` son las capas que la propia propuesta crea.
 */
function targetsOf(commands: Command[]): { keys: Set<string>; added: Set<string> } {
  const keys = new Set<string>();
  const added = new Set<string>();
  /** Las láminas nuevas nombran sus capas a partir del id de la orden. */
  const made: string[] = [];
  for (const c of commands) {
    if (c.type === "deck.manual") made.push(`${c.deckId}-`);
    else if (c.type === "deck.addSlide") made.push(`${c.slideId}-`);
    else if (c.type === "comment.add" || c.type === "comment.reply") continue;
    else if (c.type === "deck.create") {
      if (c.template) made.push(`${c.deckId}-`);
    } else if (c.type === "element.insert") made.push(`${c.id}-`);
    else if (c.type === "video.addTemplate") keys.add("@timeline");
    else if (c.type === "layer.addText") {
      added.add(c.layerId);
    } else if ("path" in c) {
      if (c.type === "doc.insert" && c.path.length === 1) {
        const id = (c.value as { id?: unknown } | null)?.id;
        if (c.path[0] === "layers" && typeof id === "string") added.add(id);
        continue;
      }
      const layer = editedLayer(c);
      if (!layer) keys.add(`@${String(c.path[0])}`);
      else if (!added.has(layer)) keys.add(layer);
    } else if (!added.has(c.layerId)) keys.add(c.layerId);
  }
  for (const key of keys) if (made.some((prefix) => key.startsWith(prefix))) keys.delete(key);
  return { keys, added };
}

/** El valor actual de un objetivo, o `undefined` si ya no existe. */
function targetValue(doc: StudioDocument, key: string): unknown {
  if (!key.startsWith("@")) return doc.layers.find((l) => l.id === key);
  return normalized(doc)[key.slice(1) as keyof StudioDocument] ?? null;
}

export interface WriteProposalInput {
  id: string;
  appVersion: string;
  authorId: string;
  /** el documento de la copia, antes de aplicar nada */
  doc: StudioDocument;
  commands: Command[];
  secretKey: Uint8Array;
  now?: number;
}

export async function writeProposal(input: WriteProposalInput): Promise<Uint8Array> {
  const commands = strToU8(JSON.stringify(z.array(command).min(1).max(COMMAND_LIMITS.commands).parse(input.commands)));
  const targets: Record<string, string> = {};
  for (const key of targetsOf(input.commands).keys) {
    const value = targetValue(input.doc, key);
    if (value !== undefined) targets[key] = await fingerprint(value);
  }
  const now = input.now ?? Date.now();
  const manifest = manifestSchema.parse({
    format: PROPOSAL_FORMAT,
    version: PROPOSAL_VERSION,
    id: input.id,
    appVersion: input.appVersion,
    fileVersion: FILE_VERSION,
    projectId: input.doc.id,
    authorId: input.authorId,
    createdAt: now,
    expiresAt: now + PROPOSAL_LIMITS.lifetimeMs,
    baseHash: await fingerprint(input.doc.layers),
    targets,
    ...(input.commands.some((c) => c.type === "layer.reorder") ? { orderHash: await fingerprint(orderOf(input.doc)) } : {}),
    commandsSha256: await sha256Hex(commands),
  });
  const bytes = strToU8(JSON.stringify(manifest));
  return zipSync({
    "manifest.json": bytes,
    "commands.json": commands,
    "signature.ed25519": await ed.signAsync(bytes, input.secretKey),
  });
}

class Rejected extends Error {
  constructor(
    readonly code: ProposalErrorCode,
    message: string,
  ) {
    super(message);
  }
}
const invalid = () => new Rejected("invalid", "El archivo de propuesta está dañado o no es válido.");
const tooLarge = () => new Rejected("too_large", "El archivo de propuesta supera el tamaño permitido.");

/** Descomprime contando los bytes reales: el tamaño que declare el zip no se usa. */
function unpack(bytes: Uint8Array): Record<Entry, Uint8Array> {
  if (bytes.length > PROPOSAL_LIMITS.fileBytes) throw tooLarge();
  const limits: Record<Entry, number> = {
    "manifest.json": PROPOSAL_LIMITS.manifestBytes,
    "commands.json": PROPOSAL_LIMITS.commandsBytes,
    "signature.ed25519": 64,
  };
  const out: Partial<Record<Entry, Uint8Array>> = {};
  const seen = new Set<string>();
  let total = 0;
  // fflate atrapa lo que se lance dentro de `ondata`, así que el motivo se anota y se lanza fuera.
  let failed: Rejected | undefined;
  const unzip = new Unzip((file) => {
    const name = file.name as Entry;
    // Lista cerrada: cubre de paso rutas absolutas, `..`, barras invertidas y entradas repetidas.
    if (!ENTRIES.includes(name) || seen.has(name)) throw invalid();
    seen.add(name);
    const chunks: Uint8Array[] = [];
    let size = 0;
    file.ondata = (error, chunk, final) => {
      if (failed) return;
      if (error) return void (failed = invalid());
      size += chunk.length;
      total += chunk.length;
      if (size > limits[name] || total > PROPOSAL_LIMITS.fileBytes) return void (failed = tooLarge());
      if (total > 1024 * 1024 && total > bytes.length * PROPOSAL_LIMITS.ratio) return void (failed = tooLarge());
      chunks.push(chunk);
      if (!final) return;
      const joined = new Uint8Array(size);
      let at = 0;
      for (const c of chunks) {
        joined.set(c, at);
        at += c.length;
      }
      out[name] = joined;
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  // En trozos pequeños para que una bomba se corte antes de inflarse entera.
  const step = 16 * 1024;
  for (let at = 0; at < bytes.length && !failed; at += step) unzip.push(bytes.subarray(at, at + step), at + step >= bytes.length);
  if (failed) throw failed;
  if (ENTRIES.some((name) => !out[name])) throw invalid();
  return out as Record<Entry, Uint8Array>;
}

const json = (bytes: Uint8Array): unknown => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));

export interface ReadProposalContext {
  projectId: string;
  pairing: (authorId: string) => Pairing | undefined;
  now?: number;
}
export type ReadProposal = { ok: true; proposal: Proposal; author: Pairing } | { ok: false; error: ProposalError };

export async function readProposal(bytes: Uint8Array, context: ReadProposalContext): Promise<ReadProposal> {
  try {
    const files = unpack(bytes);
    const manifest = manifestSchema.parse(json(files["manifest.json"]));
    const author = context.pairing(manifest.authorId);
    if (!author || author.revoked) throw new Rejected("unknown_author", "Quien firma la propuesta no está emparejado o se revocó.");
    if (!(await ed.verifyAsync(files["signature.ed25519"], files["manifest.json"], author.publicKey))) {
      throw new Rejected("bad_signature", "La firma de la propuesta no coincide con el agente emparejado.");
    }
    if (manifest.projectId !== context.projectId) throw new Rejected("other_project", "La propuesta es de otro proyecto.");
    if (manifest.fileVersion !== FILE_VERSION) {
      throw new Rejected("version_mismatch", "La copia se hizo con otra versión de la app. Comparte una copia nueva.");
    }
    const now = context.now ?? Date.now();
    const lifetime = manifest.expiresAt - manifest.createdAt;
    if (now > manifest.expiresAt || manifest.createdAt > now + PROPOSAL_LIMITS.clockSkewMs || lifetime > PROPOSAL_LIMITS.lifetimeMs) {
      throw new Rejected("expired", "La propuesta caducó. Comparte una copia nueva.");
    }
    if ((await sha256Hex(files["commands.json"])) !== manifest.commandsSha256) throw invalid();
    const commands = z.array(command).min(1).max(COMMAND_LIMITS.commands).parse(json(files["commands.json"]));
    return { ok: true, proposal: { manifest, commands }, author };
  } catch (e) {
    const rejected = e instanceof Rejected ? e : invalid();
    return { ok: false, error: { code: rejected.code, message: rejected.message } };
  }
}

/** Antes de aplicar: ¿siguen igual las capas que la propuesta toca? Lo que la persona cambió no se pisa. */
export async function proposalConflicts(doc: StudioDocument, proposal: Proposal): Promise<ProposalError | null> {
  const changed = new Set<string>();
  for (const key of targetsOf(proposal.commands).keys) {
    const value = targetValue(doc, key);
    // Un objeto tocado sin huella declarada cuenta como conflicto: no hay forma de saber si cambió.
    if (value === undefined || !Object.hasOwn(proposal.manifest.targets, key)) changed.add(key);
    else if ((await fingerprint(value)) !== proposal.manifest.targets[key]) changed.add(key);
  }
  const reorders = proposal.commands.some((c) => c.type === "layer.reorder");
  const moved = reorders && (await fingerprint(orderOf(doc))) !== proposal.manifest.orderHash;
  if (!changed.size && !moved) return null;
  return { code: "conflict", message: "El proyecto cambió donde la propuesta quiere escribir. No se aplicó nada.", layerIds: [...changed] };
}

/** Identificador de quien firma, derivado de su clave pública: agente y app llegan al mismo sin ponerse de acuerdo. */
export async function signerId(publicKey: Uint8Array): Promise<string> {
  return `firma-${(await sha256Hex(publicKey)).slice(0, 16)}`;
}
