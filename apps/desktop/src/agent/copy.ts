/**
 * Copia de un proyecto en la máquina del agente (ADR 0080): abre el `.estudio`, lo lee, dibuja cómo quedaría y firma
 * la propuesta. Es una página sin interfaz que maneja `tools/copia`; nunca escribe sobre el archivo que abre.
 */
import "@fontsource-variable/inter";
import { detectCopyEngine } from "../video/subtitles/engine";
import "@fontsource-variable/inter/wght-italic.css";
import { CommandSession, PROTOCOL_VERSION, readProject, signerId, summarizeProject, writeProposal, type Command, type Segment } from "@estudio/commands";
import { bytesToBase64, createDocument, openProject, uid, type StudioDocument } from "@estudio/document";
import * as ed from "@noble/ed25519";
import { loadInter } from "../loadInter";
import { useApp } from "../store";
import { catalog, runAction } from "./actions";
import { unlinked } from "./copies";
import { buildProjectFile } from "../project";
import { adoptProjectFonts, ensureFonts, missingFonts } from "../projectFonts";
import { adoptPackageMedia } from "../video/mediaStore";
import { renderExport, type ExportFormat } from "./exporting";
import { renderPreview } from "./preview";

/** El archivo tal como se abrió (base de las propuestas), la copia de trabajo y los cambios que la separan. */
let missingMedia = 0;
let session: { base: StudioDocument; work: StudioDocument; log: Command[]; ran: boolean } | null = null;

const state_ = () => {
  if (!session) throw new Error("Primero abre una copia con project_open.");
  return session;
};
const project = () => state_().work;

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
    session = { base: opened.doc, work: unlinked(opened.doc), log: [], ran: false };
    missingMedia = opened.missingMedia.length;
    return { ...summary(), missingMedia };
  },
  summary,
  preview(commands: Command[] | undefined, maxSize?: number) {
    const doc = project();
    return renderPreview(commands?.length ? applied(doc, commands) : doc, 0, maxSize);
  },
  catalog,
  /** Ejecuta una función de la app sobre la copia. `fileName` llega cuando hay que leer un archivo de la carpeta. */
  async run(action: string, params: Record<string, unknown>, fileName?: string) {
    let file: File | undefined;
    if (fileName) {
      const response = await fetch("/import");
      if (!response.ok) throw new Error("No se pudo leer el archivo.");
      file = new File([await response.blob()], fileName);
    }
    if (!session) {
      // Sin copia abierta solo tiene sentido crear un proyecto.
      if (action !== "proyecto.nuevo") state_();
      await loadInter();
      const blank = createDocument();
      session = { base: blank, work: blank, log: [], ran: true };
    }
    const state = state_();
    await detectCopyEngine();
    if (useApp.getState().doc !== state.work) await useApp.getState().openDocument(state.work);
    const result = await runAction(action, params, { id: "copia", name: "Agente" }, file);
    state.work = useApp.getState().doc!;
    if (result.changed) state.ran = true;
    return { changed: result.changed, messages: result.messages };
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
  async export(format: ExportFormat) {
    return { ...(await renderExport(project(), format)), missingMedia };
  },
  async propose(commands: Command[] | undefined, seed: string, appVersion: string) {
    const { base, log, ran } = state_();
    if (ran) throw new Error("La copia tiene cambios hechos con funciones de la app, que no caben en una propuesta: guárdala con project_save.");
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
