/**
 * Contrato de los comandos que un agente puede pedir a la app (ADR 0075).
 * Es la única definición: de aquí sale el JSON Schema que lee Rust (`schema/`).
 * Todo objeto es estricto: un campo de más es un error, nunca se ignora.
 */
import { z } from "zod";
import { DECK_TEMPLATE_IDS, ELEMENTS, VIDEO_TEMPLATES, type DeckTemplateId, type VideoTemplateId } from "@estudio/document";

export const PROTOCOL_VERSION = 1;

export const COMMAND_LIMITS = {
  commands: 500,
  nameLength: 200,
  refLength: 200,
  textLength: 20_000,
  coordinate: 1e7,
} as const;

/** Longitud en caracteres Unicode, como `maxLength` de JSON Schema (y no en unidades UTF-16 como `.length`). */
function text(min: number, max: number) {
  return z
    .string()
    .refine((s) => {
      const n = [...s].length;
      return n >= min && n <= max;
    }, `debe tener entre ${min} y ${max} caracteres`)
    .meta({ minLength: min, maxLength: max });
}

/** Id de algo que ya existe: los proyectos guardados admiten cualquier texto de hasta 200 caracteres. */
const ref = text(1, COMMAND_LIMITS.refLength);
/** Id de algo nuevo, asignado por quien pide el comando para que repetirlo dé lo mismo. */
const newId = z.string().regex(/^[A-Za-z0-9_-]{8,128}$/);
const coordinate = z.number().min(-COMMAND_LIMITS.coordinate).max(COMMAND_LIMITS.coordinate);
const opacity = z.number().min(0).max(1);
const name = text(1, COMMAND_LIMITS.nameLength);

export const BLEND_MODE_NAMES = [
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity",
] as const;

/** Un paso dentro del documento: nombre de campo, posición en una lista o elemento de una lista por su id. */
const segment = z.union([z.string().min(1).max(200), z.int().min(0).max(1_000_000), z.strictObject({ id: ref })]);
const path = z.array(segment).min(1).max(24);

export const command = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("layer.rename"), layerId: ref, name }),
  z.strictObject({ type: z.literal("layer.setVisible"), layerId: ref, visible: z.boolean() }),
  z.strictObject({ type: z.literal("layer.setOpacity"), layerId: ref, opacity }),
  z.strictObject({ type: z.literal("layer.setBlendMode"), layerId: ref, blendMode: z.enum(BLEND_MODE_NAMES) }),
  z.strictObject({ type: z.literal("layer.setPosition"), layerId: ref, x: coordinate, y: coordinate }),
  /** `toIndex` cuenta de abajo hacia arriba, como `StudioDocument.layers`. */
  z.strictObject({ type: z.literal("layer.reorder"), layerId: ref, toIndex: z.int().min(0).max(1_000_000) }),
  z.strictObject({
    type: z.literal("layer.addText"),
    layerId: newId,
    name: name.optional(),
    text: text(0, COMMAND_LIMITS.textLength),
    x: coordinate,
    y: coordinate,
    fontSize: z.number().min(1).max(20_000).optional(),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
  }),
  /** Presentaciones y manual de marca (ADR 0103): la app maqueta las láminas con el kit de marca. */
  /** Comentarios (ADR 0120): el autor es siempre el agente que lo pide; no puede firmar por nadie. */
  z.strictObject({
    type: z.literal("comment.add"),
    commentId: newId,
    text: text(1, 4000),
    layerId: ref.optional(),
    x: coordinate.optional(),
    y: coordinate.optional(),
  }),
  z.strictObject({ type: z.literal("comment.reply"), commentId: ref, replyId: newId, text: text(1, 4000) }),
  z.strictObject({ type: z.literal("deck.manual"), deckId: newId }),
  z.strictObject({
    type: z.literal("deck.create"),
    deckId: newId,
    name: name.optional(),
    template: z.enum(DECK_TEMPLATE_IDS as [DeckTemplateId, ...DeckTemplateId[]]).optional(),
  }),
  z.strictObject({
    type: z.literal("deck.addSlide"),
    deckId: ref,
    slideId: newId,
    layout: z.enum(["portada", "seccion", "contenido", "columnas", "imagen", "cierre"]),
    title: text(0, COMMAND_LIMITS.textLength).optional(),
    body: text(0, COMMAND_LIMITS.textLength).optional(),
  }),
  /** Elementos y plantillas de video (ADR 0124 y 0125): la app los dibuja con la marca del proyecto. */
  z.strictObject({
    type: z.literal("element.insert"),
    elementId: z.enum(ELEMENTS.map((e) => e.id) as [string, ...string[]]),
    id: newId,
    artboardId: ref.optional(),
    x: coordinate.optional(),
    y: coordinate.optional(),
    width: z.number().min(10).max(20_000).optional(),
  }),
  z.strictObject({
    type: z.literal("video.addTemplate"),
    template: z.enum(VIDEO_TEMPLATES.map((t) => t.id) as [VideoTemplateId, ...VideoTemplateId[]]),
    id: newId,
    at: z.number().min(0).max(36_000).optional(),
  }),
  /** Edición general (ver `edit.ts`): vale para cualquier parte del proyecto que el formato acepte. */
  z.strictObject({ type: z.literal("doc.set"), path, value: z.json() }),
  z.strictObject({ type: z.literal("doc.insert"), path, value: z.json(), index: z.int().min(0).max(1_000_000).optional() }),
  z.strictObject({ type: z.literal("doc.remove"), path }),
]);

/** Una petición es una transacción: se aplican todos los comandos o ninguno, con una sola entrada de historial. */
export const request = z.strictObject({
  protocol: z.literal(PROTOCOL_VERSION),
  projectId: ref,
  /** Revisión sobre la que se calcularon los comandos; si el proyecto ya va en otra, no se aplica nada. */
  expectedRevision: z.int().min(0),
  /** La misma clave no se aplica dos veces: un reintento recibe el resultado de la primera. */
  idempotencyKey: newId,
  dryRun: z.boolean(),
  commands: z.array(command).min(1).max(COMMAND_LIMITS.commands),
});

export const ERROR_CODES = [
  "invalid_request",
  "permission_denied",
  "project_not_found",
  "revision_conflict",
  "target_not_found",
  "target_locked",
  "duplicate_id",
  "idempotency_mismatch",
  "not_available",
] as const;

export const error = z.strictObject({
  code: z.enum(ERROR_CODES),
  message: z.string(),
  /** Qué comando de la lista falló, contando desde 0. */
  commandIndex: z.int().min(0).optional(),
  issues: z.array(z.strictObject({ path: z.string(), message: z.string() })).optional(),
});

export const response = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("applied"), revision: z.int().min(0), changed: z.array(ref) }),
  /** Respuesta a `dryRun`: qué cambiaría. La revisión no se mueve. */
  z.strictObject({ status: z.literal("preview"), revision: z.int().min(0), changed: z.array(ref) }),
  z.strictObject({ status: z.literal("error"), revision: z.int().min(0).optional(), error }),
]);

export type Command = z.infer<typeof command>;
export type CommandRequest = z.infer<typeof request>;
export type CommandError = z.infer<typeof error>;
export type CommandResponse = z.infer<typeof response>;

export function jsonSchema(schema: z.ZodType): string {
  return `${JSON.stringify(z.toJSONSchema(schema, { target: "draft-2020-12" }), null, 2)}\n`;
}
