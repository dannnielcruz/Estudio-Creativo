/**
 * El contrato de cada función de `actions.ts` (ADR 0112). Nada que no esté aquí se ejecuta, y un argumento de más,
 * de otro tipo o fuera de rango se rechaza antes de tocar la copia.
 */
import { ENVELOPE_PRESETS, FILTERS, GENERATOR_KINDS } from "@estudio/document";
import { z } from "zod";

const n = (min: number, max: number) => z.number().min(min).max(max);
const id = z.string().min(1).max(200);
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
const at = z.strictObject({ x: n(-100_000, 100_000), y: n(-100_000, 100_000) });
const path = (min = 1) => z.array(at).min(min).max(2000);
const none = z.strictObject({});
const obj = z.strictObject;
const list = z.array(id).min(1).max(1000);
const opt = <T extends z.ZodType>(t: T) => t.optional();
const mode = z.enum(["replace", "add", "subtract", "intersect"]);
const offset = n(-16384, 16384);
const side = n(1, 16384);

export const SCHEMAS = {
  "seleccion.crear": obj({
    shape: z.enum(["rect", "ellipse", "polygon", "wand", "all", "none", "subject", "layer"]),
    mode: opt(mode), x: opt(n(-100_000, 100_000)), y: opt(n(-100_000, 100_000)), width: opt(n(1, 100_000)), height: opt(n(1, 100_000)),
    points: opt(path(3)), tolerance: opt(n(0, 255)), contiguous: opt(z.boolean()), layerId: opt(id),
  }),
  "seleccion.ajustar": obj({
    op: z.enum(["invert", "grow", "shrink", "feather", "refine"]),
    px: opt(n(0, 1000)), smooth: opt(n(0, 40)), feather: opt(n(0, 80)), contrast: opt(n(0, 100)), shift: opt(n(-40, 40)),
  }),
  "seleccion.canal": obj({ op: z.enum(["save", "load", "color"]), name: opt(z.string().max(80)), channelId: opt(id), channel: opt(z.enum(["r", "g", "b", "lum"])), mode: opt(mode) }),
  "imagen.rellenar": obj({ layerId: opt(id), op: z.enum(["surroundings", "move", "patch"]), dx: opt(offset), dy: opt(offset) }),
  "imagen.degradado": obj({ layerId: opt(id), from: at, to: at, color: opt(hex), color2: opt(hex), type: opt(z.enum(["linear", "radial"])) }),
  "imagen.deformar": obj({
    layerId: opt(id), op: z.enum(["skew", "perspective-crop", "puppet", "warp"]),
    skewX: opt(n(-60, 60)), skewY: opt(n(-60, 60)), perspH: opt(n(-0.8, 0.8)), perspV: opt(n(-0.8, 0.8)), quad: opt(z.array(at).length(4)),
    pins: opt(z.array(obj({ x: n(-1e5, 1e5), y: n(-1e5, 1e5), tx: n(-1e5, 1e5), ty: n(-1e5, 1e5) })).min(1).max(32)),
    warp: opt(z.discriminatedUnion("type", [
      obj({ type: z.literal("preset"), preset: z.enum(ENVELOPE_PRESETS.map((p) => p.id)), bend: n(-1, 1), vertical: z.boolean() }),
      obj({ type: z.literal("mesh"), cols: z.int().min(2).max(8), rows: z.int().min(2).max(8), points: z.array(at).max(64) }),
    ])),
  }),
  "imagen.licuar": obj({
    layerId: opt(id),
    strokes: z.array(obj({ points: path(), mode: opt(z.enum(["push", "bloat", "pinch", "twirl", "restore"])), size: opt(n(2, 4000)), strength: opt(n(0, 1)) })).min(1).max(200),
  }),
  "imagen.recortar": obj({ x: offset, y: offset, width: side, height: side }),
  "imagen.vectorizar": obj({ layerId: opt(id) }),
  "imagen.filtro": obj({ layerId: opt(id), filter: z.enum(FILTERS.map((f) => f.id)), params: opt(z.record(z.string().max(30), z.number())) }),
  "imagen.pintar": obj({
    layerId: opt(id),
    strokes: z.array(obj({ points: path(), size: opt(n(1, 2000)), color: opt(hex), opacity: opt(n(0, 1)), hardness: opt(n(0, 100)), erase: opt(z.boolean()) })).min(1).max(200),
  }),
  "imagen.retocar": obj({
    layerId: opt(id), tool: z.enum(["clone", "heal", "spot", "smudge", "dodge", "blur", "sharpen", "sponge", "redeye", "bgerase", "pattern", "history"]),
    points: path(), size: opt(n(1, 2000)), strength: opt(n(1, 100)), source: opt(at), pattern: opt(id), step: opt(n(0, 10_000)),
  }),
  "imagen.patron": obj({ op: z.enum(["fill", "define"]), layerId: opt(id), pattern: opt(id) }),
  "imagen.capa": obj({
    layerId: opt(id),
    op: z.enum(["fill", "clear", "rasterize", "merge-down", "merge-visible", "flatten", "flip-h", "flip-v", "transform", "mask-reveal", "mask-hide", "mask-selection", "mask-invert", "mask-apply", "mask-delete", "remove-background"]),
    color: opt(hex), scale: opt(n(1, 1000)), angle: opt(n(-360, 360)),
  }),
  "imagen.tamano": obj({ op: z.enum(["image", "canvas", "upscale"]), width: opt(side), height: opt(side), anchor: opt(n(0, 8)), factor: opt(z.union([z.literal(2), z.literal(3), z.literal(4)])) }),
  "vector.combinar": obj({ layerIds: list, op: z.enum(["union", "subtract", "intersect", "exclude"]) }),
  "vector.trazado": obj({ layerIds: list, op: z.enum(["offset", "simplify", "outline-stroke", "text-to-paths", "blend"]), distance: opt(n(-2000, 2000)), tolerance: opt(n(0.1, 100)), steps: opt(n(1, 100)) }),
  "vector.organizar": obj({ layerIds: list, op: z.enum(["group", "ungroup", "align", "distribute"]), mode: opt(z.enum(["left", "hcenter", "right", "top", "vcenter", "bottom", "h", "v"])) }),
  "vector.envoltura": obj({ layerIds: list, bend: opt(n(-1, 1)), vertical: opt(z.boolean()) }),
  "vector.cortar": obj({ layerId: id, nodes: z.array(obj({ sub: n(0, 10_000), idx: n(0, 100_000) })).min(1).max(1000) }),
  "vector.generativa": obj({ kind: z.enum(GENERATOR_KINDS) }),
  "vector.constructor": obj({ layerIds: list, points: path(), erase: opt(z.boolean()) }),
  "vector.pintar": obj({ layerIds: list, at, color: opt(hex) }),
  "video.anadir": obj({ mediaId: id, at: opt(n(0, 1e6)) }),
  "video.quitar-silencios": obj({ clipId: opt(id), threshold: opt(n(-90, 0)), minSilence: opt(n(0.1, 30)), pad: opt(n(0, 5)), shiftOthers: opt(z.boolean()) }),
  "video.vertical-auto": none,
  "video.recortar-persona": obj({ clipId: opt(id) }),
  "video.subtitulos": obj({ language: opt(z.enum(["es", "en", "auto"])), model: opt(z.enum(["base", "small"])) }),
  "video.golpes": obj({ every: opt(n(1, 64)), clipIds: opt(list) }),
  "video.estabilizar": obj({ clipId: id }),
  "video.congelar": obj({ time: n(0, 1e6), seconds: opt(n(0.1, 60)), clipId: opt(id) }),
  "video.seguir": obj({ clipId: id, time: n(0, 1e6), x: n(-1e5, 1e5), y: n(-1e5, 1e5), followerId: opt(id) }),
  "video.sticker": obj({ id, time: opt(n(0, 1e6)) }),
  "revelado.seleccionar": obj({ layerId: opt(id), subject: z.enum(["sky", "person"]) }),
  "archivo.importar": obj({
    file: z.string().min(1).max(255), space: opt(z.enum(["foto", "dibujo", "vector", "video", "ui", "motion"])),
    asProject: opt(z.boolean()), addToTimeline: opt(z.boolean()), replaceLayerId: opt(id), layerId: opt(id), post: opt(z.enum(["foto", "reel"])),
  }),
  "proyecto.nuevo": obj({ name: opt(z.string().max(200)), width: opt(side), height: opt(side), background: opt(hex.nullable()) }),
};
