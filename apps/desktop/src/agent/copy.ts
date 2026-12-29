/**
 * Copia de un proyecto en la máquina del agente (ADR 0080): abre el `.estudio`, lo lee, dibuja cómo quedaría y firma
 * la propuesta. Es una página sin interfaz que maneja `tools/copia`; nunca escribe el proyecto.
 */
import "@fontsource-variable/inter";
import "@fontsource-variable/inter/wght-italic.css";
import { CommandSession, PROTOCOL_VERSION, signerId, summarizeProject, writeProposal, type Command } from "@estudio/commands";
import { bytesToBase64, openProject, type StudioDocument } from "@estudio/document";
import * as ed from "@noble/ed25519";
import { loadInter } from "../loadInter";
import { adoptProjectFonts, ensureFonts, missingFonts } from "../projectFonts";
import { adoptPackageMedia } from "../video/mediaStore";
import { renderPreview } from "./preview";

let current: StudioDocument | null = null;

const project = () => {
  if (!current) throw new Error("Primero abre una copia con project_open.");
  return current;
};

/** El documento con los comandos aplicados en memoria. Si alguno no se puede, no se aplica ninguno. */
function applied(doc: StudioDocument, commands: Command[]): StudioDocument {
  const run = new CommandSession(0).run(
    doc,
    { protocol: PROTOCOL_VERSION, projectId: doc.id, expectedRevision: 0, idempotencyKey: "copia-en-memoria", dryRun: false, commands },
    { kind: "agent", id: "copia", name: "Agente" },
  );
  if (run.response.status === "error") {
    const { message, commandIndex } = run.response.error;
    throw new Error(commandIndex === undefined ? message : `Comando ${commandIndex + 1}: ${message}`);
  }
  return run.commit?.doc ?? doc;
}

const summary = (offset?: number) => ({ ...summarizeProject(project(), 0, offset), missingFonts: missingFonts(project()) });

const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (b) => parseInt(b, 16));

const api = {
  async open(url: string) {
    await loadInter();
    const response = await fetch(url);
    if (!response.ok) throw new Error("No se pudo leer el archivo.");
    const opened = await openProject(new Uint8Array(await response.arrayBuffer()));
    if (opened.readOnly) throw new Error("La copia es de una versión más nueva de la app. Pide el paquete de esa versión.");
    await adoptPackageMedia(opened.doc.timeline.media, opened.media);
    await adoptProjectFonts(opened.fonts);
    await ensureFonts(opened.doc);
    current = opened.doc;
    return { ...summary(), missingMedia: opened.missingMedia.length };
  },
  summary,
  preview(commands: Command[] | undefined, maxSize?: number) {
    const doc = project();
    return renderPreview(commands?.length ? applied(doc, commands) : doc, 0, maxSize);
  },
  async publicKey(seed: string) {
    const key = await ed.getPublicKeyAsync(fromHex(seed));
    return { publicKey: bytesToBase64(key), signerId: await signerId(key) };
  },
  async propose(commands: Command[], seed: string, appVersion: string) {
    const doc = project();
    applied(doc, commands); // lo que la app rechazaría se dice aquí, antes de firmar
    const secretKey = fromHex(seed);
    const bytes = await writeProposal({
      id: crypto.randomUUID(),
      appVersion,
      authorId: await signerId(await ed.getPublicKeyAsync(secretKey)),
      doc,
      commands,
      secretKey,
    });
    return bytesToBase64(bytes);
  },
};

export type CopyApi = typeof api;
(window as unknown as { __copy: CopyApi }).__copy = api;
