/**
 * Copia de un proyecto en la máquina del agente (ADR 0080): abre el `.estudio`, lo lee, dibuja cómo quedaría y firma
 * la propuesta. Es una página sin interfaz que maneja `tools/copia`; nunca escribe el proyecto.
 */
import "@fontsource-variable/inter";
import "@fontsource-variable/inter/wght-italic.css";
import { CommandSession, PROTOCOL_VERSION, readProject, signerId, summarizeProject, writeProposal, type Command, type Segment } from "@estudio/commands";
import { bytesToBase64, openProject, uid, type StudioDocument } from "@estudio/document";
import * as ed from "@noble/ed25519";
import { loadInter } from "../loadInter";
import { buildProjectFile } from "../project";
import { adoptProjectFonts, ensureFonts, missingFonts } from "../projectFonts";
import { adoptPackageMedia } from "../video/mediaStore";
import { renderExport } from "./exporting";
import { renderPreview } from "./preview";

/** El archivo tal como se abrió (base de las propuestas), la copia de trabajo y los cambios que la separan. */
let session: { base: StudioDocument; work: StudioDocument; log: Command[] } | null = null;

const state_ = () => {
  if (!session) throw new Error("Primero abre una copia con project_open.");
  return session;
};
const project = () => state_().work;

/** Sin vínculos a archivos de fuera: la copia se queda con las imágenes incrustadas y no vuelve a leer nada. */
const unlinked = (doc: StudioDocument): StudioDocument => ({
  ...doc,
  layers: doc.layers.map((l) => {
    if (l.kind !== "raster" || !l.link) return l;
    const { link: _link, ...rest } = l;
    return rest;
  }),
});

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

const summary = (offset?: number, path?: Segment[]) =>
  path?.length
    ? readProject(project(), path)
    : { ...summarizeProject(project(), 0, offset), missingFonts: missingFonts(project()), unsavedChanges: state_().log.length };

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
    session = { base: opened.doc, work: unlinked(opened.doc), log: [] };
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
  /** Cambia la copia de trabajo. El archivo abierto no se toca. */
  apply(commands: Command[]) {
    const state = state_();
    state.work = applied(state.work, commands);
    state.log.push(...commands);
    return { applied: commands.length, unsavedChanges: state.log.length };
  },
  /** La copia de trabajo como proyecto nuevo (otro id: abrirlo en la app no pisa el original) y lo descarga. */
  async save(author: string) {
    const doc = project();
    const copy: StudioDocument = { ...doc, id: uid("doc"), name: `${doc.name} — copia de ${author}`.slice(0, 500), updatedAt: Date.now() };
    const built = await buildProjectFile(copy);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(built.blob);
    link.download = "copia.estudio";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    return { skippedMedia: built.skippedMedia, restrictedFonts: built.restrictedFonts };
  },
  export: (format: "png" | "jpg") => renderExport(project(), format),
  async propose(commands: Command[] | undefined, seed: string, appVersion: string) {
    const { base, log } = state_();
    const all = [...log, ...(commands ?? [])];
    if (!all.length) throw new Error("No hay cambios que proponer.");
    applied(base, all); // lo que la app rechazaría se dice aquí, antes de firmar
    const secretKey = fromHex(seed);
    const bytes = await writeProposal({
      id: crypto.randomUUID(),
      appVersion,
      authorId: await signerId(await ed.getPublicKeyAsync(secretKey)),
      doc: base,
      commands: all,
      secretKey,
    });
    return bytesToBase64(bytes);
  },
};

export type CopyApi = typeof api;
(window as unknown as { __copy: CopyApi }).__copy = api;
