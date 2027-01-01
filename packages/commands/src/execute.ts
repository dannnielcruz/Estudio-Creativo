/**
 * Aplica una petición de un agente sobre el documento (ADR 0075). No toca la app: devuelve el documento nuevo y la
 * entrada de historial, y quien la llama decide guardarlos. Los permisos se comprueban antes de llegar aquí.
 */
import {
  LIMITS,
  addComment,
  addLayer,
  addReply,
  moveLayer,
  addDeck,
  addSlide,
  buildBrandManual,
  deckById,
  newTextLayer,
  updateLayer,
  type HistoryAuthor,
  type Layer,
  type StudioDocument,
  addDeckFromTemplate,
  addVideoTemplate,
  insertElement,
} from "@estudio/document";
import { EditRefused, applyEdit, editedLayer } from "./edit";
import { parseRequest } from "./parse";
import type { Command, CommandError, CommandRequest, CommandResponse } from "./schema";

/** Cuántas claves de idempotencia se recuerdan. Las más viejas se olvidan; la revisión esperada sigue protegiendo. */
const REMEMBERED = 200;

export interface Execution {
  response: CommandResponse;
  /** Solo si hay algo que guardar: el documento nuevo y con qué nombre va al historial. */
  commit?: { doc: StudioDocument; label: string; author: HistoryAuthor };
}

class Refused extends Error {
  constructor(
    readonly code: CommandError["code"],
    message: string,
  ) {
    super(message);
  }
}

function target(doc: StudioDocument, id: string): Layer {
  const layer = doc.layers.find((l) => l.id === id);
  if (!layer) throw new Refused("target_not_found", `No existe la capa «${id}».`);
  return layer;
}

/** Las capas de un grupo tienen que seguir juntas en la pila. */
function groupsStayTogether(doc: StudioDocument): boolean {
  const closed = new Set<string>();
  let current: string | null | undefined;
  for (const { groupId } of doc.layers) {
    if (groupId === current) continue;
    if (current) closed.add(current);
    if (groupId && closed.has(groupId)) return false;
    current = groupId;
  }
  return true;
}

/** Lo que un comando cambia, para contárselo a quien lo pidió. */
const touched = (cmd: Command): string =>
  "path" in cmd
    ? (editedLayer(cmd) ?? String(cmd.path[0]))
    : "deckId" in cmd
      ? cmd.deckId
      : "commentId" in cmd
        ? cmd.commentId
        : "layerId" in cmd
          ? cmd.layerId
          : cmd.id;

function applyInsert(doc: StudioDocument, cmd: Extract<Command, { type: "element.insert" | "video.addTemplate" }>): StudioDocument {
  const taken = (id: string) => id === cmd.id || id.startsWith(`${cmd.id}-`);
  if (doc.layers.some((l) => taken(l.id)) || doc.timeline.tracks.some((t) => t.clips.some((c) => taken(c.id))))
    throw new Refused("duplicate_id", `Ya hay algo con el id «${cmd.id}».`);
  if (cmd.type === "video.addTemplate") return addVideoTemplate(doc, cmd.template, cmd.at ?? 0, cmd.id).doc;
  if (cmd.artboardId !== undefined && !doc.artboards.some((a) => a.id === cmd.artboardId))
    throw new Refused("target_not_found", `No existe la mesa «${cmd.artboardId}».`);
  const next = insertElement(doc, cmd.elementId, { idBase: cmd.id, artboardId: cmd.artboardId, x: cmd.x, y: cmd.y, width: cmd.width }).doc;
  if (next.layers.length > LIMITS.layers) throw new Refused("not_available", "El proyecto ya tiene el máximo de capas.");
  return next;
}

type DeckCommand = Extract<Command, { deckId: string }>;

function applyDeck(doc: StudioDocument, cmd: DeckCommand): StudioDocument {
  const deck = deckById(doc, cmd.deckId);
  let next: StudioDocument;
  if (cmd.type === "deck.addSlide") {
    if (!deck) throw new Refused("target_not_found", `No existe la presentación «${cmd.deckId}».`);
    if (doc.artboards.some((a) => a.id === cmd.slideId)) throw new Refused("duplicate_id", `Ya existe una mesa «${cmd.slideId}».`);
    const given = { ...(cmd.title === undefined ? {} : { title: cmd.title }), ...(cmd.body === undefined ? {} : { body: cmd.body }) };
    next = addSlide(doc, cmd.deckId, cmd.layout, { id: cmd.slideId, ...given }).doc;
  } else {
    // Volver a generar pisaría los retoques de la persona: un agente solo crea.
    if (deck) throw new Refused("duplicate_id", `Ya existe la presentación «${cmd.deckId}».`);
    next =
      cmd.type === "deck.manual"
        ? buildBrandManual(doc, { deckId: cmd.deckId }).doc
        : cmd.template
          ? addDeckFromTemplate(doc, cmd.template, { id: cmd.deckId, ...(cmd.name === undefined ? {} : { name: cmd.name }) }).doc
          : addDeck(doc, { id: cmd.deckId, ...(cmd.name === undefined ? {} : { name: cmd.name }) }).doc;
  }
  if (next === doc || next.layers.length > LIMITS.layers) throw new Refused("not_available", "El proyecto no admite más láminas.");
  return next;
}

function applyComment(
  doc: StudioDocument,
  cmd: Extract<Command, { type: "comment.add" | "comment.reply" }>,
  author: HistoryAuthor,
): StudioDocument {
  const who = { name: author.name, agent: true };
  if (cmd.type === "comment.reply") {
    const found = doc.review?.comments.find((c) => c.id === cmd.commentId);
    if (!found) throw new Refused("target_not_found", `No existe el comentario «${cmd.commentId}».`);
    if (found.replies.some((r) => r.id === cmd.replyId)) throw new Refused("duplicate_id", `Ya existe «${cmd.replyId}».`);
    return addReply(doc, cmd.commentId, { id: cmd.replyId, who, text: cmd.text });
  }
  if (doc.review?.comments.some((c) => c.id === cmd.commentId)) throw new Refused("duplicate_id", `Ya existe «${cmd.commentId}».`);
  const layer = cmd.layerId === undefined ? undefined : target(doc, cmd.layerId);
  if ((cmd.x === undefined) !== (cmd.y === undefined)) throw new Refused("invalid_request", "El punto necesita «x» e «y».");
  const point = cmd.x === undefined ? {} : { x: cmd.x, y: cmd.y!, ...(layer ? { dx: cmd.x - layer.x, dy: cmd.y! - layer.y } : {}) };
  return addComment(doc, {
    id: cmd.commentId,
    who,
    text: cmd.text,
    anchor: { space: "foto", ...(layer ? { layerId: layer.id } : {}), ...point },
  });
}

function apply(doc: StudioDocument, cmd: Command, author: HistoryAuthor): StudioDocument {
  if (cmd.type === "comment.add" || cmd.type === "comment.reply") return applyComment(doc, cmd, author);
  if (cmd.type === "doc.set" || cmd.type === "doc.insert" || cmd.type === "doc.remove") {
    const next = applyEdit(doc, cmd);
    if (next.layers !== doc.layers && !groupsStayTogether(next))
      throw new Refused("not_available", "Ese cambio separaría un grupo: sus capas tienen que quedar juntas.");
    return next;
  }
  if (cmd.type === "deck.manual" || cmd.type === "deck.create" || cmd.type === "deck.addSlide") return applyDeck(doc, cmd);
  if (cmd.type === "element.insert" || cmd.type === "video.addTemplate") return applyInsert(doc, cmd);
  if (cmd.type === "layer.addText") {
    if (doc.layers.some((l) => l.id === cmd.layerId)) throw new Refused("duplicate_id", `Ya existe una capa «${cmd.layerId}».`);
    if (doc.layers.length >= LIMITS.layers) throw new Refused("not_available", "El proyecto ya tiene el máximo de capas.");
    const { type: _type, layerId, ...props } = cmd;
    // Solo las propiedades que vienen: un `undefined` explícito taparía el valor por defecto.
    const given = Object.fromEntries(Object.entries(props).filter(([, v]) => v !== undefined)) as typeof props;
    return addLayer(doc, newTextLayer({ ...given, id: layerId }));
  }

  const layer = target(doc, cmd.layerId);
  // El candado protege el contenido; mostrar y ocultar sigue permitido, como en la interfaz.
  if (layer.locked && cmd.type !== "layer.setVisible") throw new Refused("target_locked", `La capa «${layer.name}» está bloqueada.`);

  switch (cmd.type) {
    case "layer.rename":
      return layer.name === cmd.name ? doc : updateLayer(doc, layer.id, { name: cmd.name });
    case "layer.setVisible":
      return layer.visible === cmd.visible ? doc : updateLayer(doc, layer.id, { visible: cmd.visible });
    case "layer.setOpacity":
      return layer.opacity === cmd.opacity ? doc : updateLayer(doc, layer.id, { opacity: cmd.opacity });
    case "layer.setBlendMode":
      return layer.blendMode === cmd.blendMode ? doc : updateLayer(doc, layer.id, { blendMode: cmd.blendMode });
    case "layer.setPosition":
      return layer.x === cmd.x && layer.y === cmd.y ? doc : updateLayer(doc, layer.id, { x: cmd.x, y: cmd.y });
    case "layer.reorder": {
      if (cmd.toIndex >= doc.layers.length) throw new Refused("invalid_request", `La posición ${cmd.toIndex} no existe.`);
      const moved = moveLayer(doc, layer.id, cmd.toIndex);
      if (!groupsStayTogether(moved))
        throw new Refused("not_available", "Ese movimiento separaría un grupo; los grupos solo se ordenan desde la app.");
      return moved;
    }
  }
}

/** Una sesión por proyecto abierto: lleva la revisión y recuerda lo ya aplicado. */
export class CommandSession {
  private seen?: StudioDocument;
  private done = new Map<string, { request: string; response: CommandResponse }>();

  /** La app empieza en un número que no se repite entre arranques, para que una petición vieja no coincida. */
  constructor(private current = 0) {}

  get revision(): number {
    return this.current;
  }

  /**
   * Revisión de `doc`. Si no es el mismo documento que se vio la última vez (la persona editó, deshizo o lo volvió a
   * abrir), sube: así no hace falta avisar desde cada cambio de la interfaz.
   */
  observe(doc: StudioDocument): number {
    if (this.seen && this.seen !== doc) this.current++;
    this.seen = doc;
    return this.current;
  }

  run(doc: StudioDocument, input: unknown, author: HistoryAuthor): Execution {
    this.observe(doc);
    const parsed = parseRequest(input);
    if (!parsed.ok) return this.refuse(parsed.error);
    const request = parsed.request;
    if (request.projectId !== doc.id) return this.refuse({ code: "project_not_found", message: "Ese proyecto no está abierto." });

    // Un reintento llega con la revisión vieja: la clave se mira antes que la revisión.
    const key = JSON.stringify([author.id, request.projectId, request.idempotencyKey]);
    const fingerprint = JSON.stringify(request);
    const before = this.done.get(key);
    if (before && !request.dryRun) {
      if (before.request === fingerprint) return { response: before.response };
      return this.refuse({ code: "idempotency_mismatch", message: "Esa clave ya se usó con otra petición." });
    }
    if (request.expectedRevision !== this.current) {
      return this.refuse({ code: "revision_conflict", message: "El proyecto cambió desde que se preparó la petición." });
    }
    return this.transaction(doc, request, author, key, fingerprint);
  }

  private transaction(doc: StudioDocument, request: CommandRequest, author: HistoryAuthor, key: string, fingerprint: string): Execution {
    let next = doc;
    const changed = new Set<string>();
    for (const [commandIndex, cmd] of request.commands.entries()) {
      try {
        const after = apply(next, cmd, author);
        if (after !== next) changed.add(touched(cmd));
        next = after;
      } catch (e) {
        if (e instanceof Refused || e instanceof EditRefused) return this.refuse({ code: e.code, message: e.message, commandIndex });
        throw e;
      }
    }
    if (request.dryRun) return { response: { status: "preview", revision: this.current, changed: [...changed] } };

    if (next !== doc) {
      this.current++;
      this.seen = next;
    }
    const response: CommandResponse = { status: "applied", revision: this.current, changed: [...changed] };
    this.done.set(key, { request: fingerprint, response });
    if (this.done.size > REMEMBERED) this.done.delete(this.done.keys().next().value!);
    if (next === doc) return { response };
    const count = request.commands.length;
    return { response, commit: { doc: next, author, label: `${author.name}: ${count === 1 ? "1 cambio" : `${count} cambios`}` } };
  }

  private refuse(error: CommandError): Execution {
    return { response: { status: "error", revision: this.current, error } };
  }
}
