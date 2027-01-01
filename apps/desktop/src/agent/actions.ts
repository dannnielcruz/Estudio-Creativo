/**
 * Funciones de la app que un agente ejecuta sobre su copia (ADR 0112): las que calculan píxeles, geometría o video no
 * caben en un comando de datos. Cada una llama a la misma función que usa la interfaz, en la app en vivo y en la
 * copia del paquete Linux, así que el resultado y sus límites son los mismos.
 */
import {
  addAsset, addImportedPost, applyPreset, applyShapeBuilder, builderRegions, paintRegion, regionAtPoint, shapeToPath, type PathLayer, createDocument, createField, cropDocument, defaultAdjustments, parseLightroomXmp, liquifyBrush, defaultWarp, FILTERS, GENERATOR_KINDS, setEnvelope, updateLayer, type BooleanOp, type FilterId, type Layer, type MaskMode, type RasterLayer,
} from "@estudio/document";
import { z } from "zod";
import { applyFilterToLayer, rasterizeActive } from "../filterOps";
import { historyPast } from "../historyBrush";
import { allPatterns, definePattern, fillWithPattern, patternSheet, usePatterns } from "../patterns";
import { runningInTauri } from "../platform";
import { SCHEMAS } from "./actionSchemas";
import { mergeDown, mergeVisible, flattenImage, fillActive, clearActive } from "../layerOps";
import { paintGradient } from "../photoTools";
import { fillFromSurroundings, moveWithContent, applyPatch } from "../patchOps";
import { saveSelectionAsChannel, loadChannel, selectColorChannel } from "../channelOps";
import { vectorizeActive } from "../traceOps";
import { meshWarpActive, perspectiveCropActive, puppetWarpActive, skewActive, applyRefine } from "../warpOps";
import { addMask, applyLayerMask, deleteMask, invertLayerMask } from "../maskOps";
import { applyCanvasSize, applyImageSize, flipActive, transformActive, upscaleImage } from "../photoOps";
import { commitFull } from "../raster";
import { createCanvas, ensureAssets, getBitmap, renderLayers } from "../render";
import { beginRetouch, retouchTo, setCloneSource, type RetouchTool } from "../retouchOps";
import { applyShape, invertSelection, lassoSelect, marqueeMask, modifySelection, setMask, wandSelect } from "../selectionOps";
import { useApp } from "../store";
import { liquifyActive, removeBackground, selectionFromLayer, selectSubjectAuto } from "../warpOps";
import { stampTip } from "../draw/brushEngine";
import { useVector } from "../vectorStore";
import {
  alignSelection, blendSelection, booleanOp, cutSelectedNodes, distributeSelection, groupSelection, offsetSelection, outlineStrokeSelection, simplifySelection, textSelectionToPaths, ungroupSelection,
} from "../vectorActions";

export interface AgentAuthor { id: string; name: string }
type Params = Record<string, unknown>;
interface Action { about: string; params?: string; run(p: Params, file?: File): unknown }

const fail = (message: string): never => { throw new Error(message); };
const app = () => useApp.getState();
const doc = () => app().doc ?? fail("No hay ningún proyecto abierto.");

function num(p: Params, key: string, min: number, max: number, def?: number): number {
  const v = p[key] ?? def;
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) return fail(`«${key}» debe ser un número entre ${min} y ${max}.`);
  return v;
}
function pick<T extends string>(p: Params, key: string, options: readonly T[], def?: T): T {
  const v = p[key] ?? def;
  return options.includes(v as T) ? (v as T) : fail(`«${key}» debe ser uno de: ${options.join(", ")}.`);
}
function points(p: Params, key = "points", min = 1): { x: number; y: number }[] {
  const list = p[key];
  if (!Array.isArray(list) || list.length < min || list.length > 2000) return fail(`«${key}» debe ser una lista de ${min} a 2000 puntos {x, y}.`);
  return list.map((q) => ({ x: num(q as Params, "x", -100_000, 100_000), y: num(q as Params, "y", -100_000, 100_000) }));
}
const color = (p: Params, def: string) => {
  const v = p.color ?? def;
  return typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fail("«color» debe tener la forma #rrggbb.");
};

/** La capa indicada (o la activa), que además queda como activa. */
function layer(p: Params): Layer {
  const id = typeof p.layerId === "string" ? p.layerId : app().activeLayerId;
  const found = doc().layers.find((l) => l.id === id) ?? fail("No existe esa capa: indica «layerId».");
  app().setActive(found.id);
  return found;
}
function raster(p: Params): RasterLayer {
  const l = layer(p);
  if (l.kind !== "raster" || !l.assetId) return fail("Esa función necesita una capa de imagen.");
  if (l.locked) return fail("La capa está bloqueada.");
  return l;
}
function vectors(p: Params, min: number) {
  const ids = Array.isArray(p.layerIds) ? p.layerIds.filter((x): x is string => typeof x === "string") : [];
  const known = new Set(doc().layers.map((l) => l.id));
  if (ids.length < min || ids.some((id) => !known.has(id))) return fail(`«layerIds» debe tener al menos ${min} capas del proyecto.`);
  app().switchWorkspace("vector");
  useVector.setState({ sel: ids });
  return ids;
}
function commitPixels(label: string, l: RasterLayer, canvas: HTMLCanvasElement) {
  const asset = commitFull(l.assetId, canvas);
  app().commit(label, (d) => updateLayer(addAsset(d, asset), l.id, { assetId: asset.id } as Partial<RasterLayer>));
}

/** Un clip de la línea de tiempo por su id. */
function clip(p: Params, key = "clipId"): string {
  const id = p[key];
  return typeof id === "string" && doc().timeline.tracks?.some((t) => t.clips.some((c) => c.id === id)) ? id : fail(`No existe ese clip: indica «${key}».`);
}
const clipIds = (p: Params) => (Array.isArray(p.clipIds) ? p.clipIds.map((id) => clip({ clipId: id })) : []);

/** El documento visible a tamaño real: lo que mira la varita. */
function composite() {
  const d = doc(), c = createCanvas(d.width, d.height);
  renderLayers(c.getContext("2d", { willReadFrequently: true })!, d);
  return c;
}

const MODES: readonly MaskMode[] = ["replace", "add", "subtract", "intersect"];
const RETOUCH: readonly RetouchTool[] = ["clone", "heal", "spot", "smudge", "dodge", "blur", "sharpen", "sponge", "redeye", "bgerase", "pattern", "history"];

/** Deja elegido el patrón pedido (integrado o guardado en el equipo) mientras dura la función. */
function withPattern<T>(p: Params, run: () => T): T {
  const before = usePatterns.getState().current;
  if (p.pattern !== undefined) usePatterns.getState().pick(allPatterns(usePatterns.getState().own).find((x) => x.id === p.pattern)?.id ?? fail(`No existe ese patrón: ${allPatterns(usePatterns.getState().own).map((x) => x.id).join(", ")}.`));
  try { return run(); } finally { usePatterns.getState().pick(before); }
}

export const ACTIONS: Record<string, Action> = {
  "seleccion.crear": {
    about: "Selecciona una zona del documento. Las funciones de píxeles posteriores respetan la selección.",
    params: "shape: rect|ellipse (x,y,width,height) | polygon (points) | wand (x,y,tolerance?,contiguous?) | all | none | subject | layer (layerId); mode?: replace|add|subtract|intersect",
    run(p) {
      const d = doc();
      const shape = pick(p, "shape", ["rect", "ellipse", "polygon", "wand", "all", "none", "subject", "layer"]);
      const mode = pick(p, "mode", MODES, "replace");
      const base = mode === "replace" ? null : app().selMask;
      if (shape === "none") return app().setSelection(null);
      if (shape === "all") return app().setSelection({ x: 0, y: 0, width: d.width, height: d.height });
      if (shape === "subject") return void selectSubjectAuto(1);
      if (shape === "layer") { layer(p); return void selectionFromLayer(); }
      if (shape === "polygon") return lassoSelect(base, points(p, "points", 3), mode);
      if (shape === "wand") {
        const options = app().options;
        app().setOptions({ wandTolerance: num(p, "tolerance", 0, 255, 32), wandContiguous: p.contiguous !== false });
        const canvas = composite();
        wandSelect(canvas, num(p, "x", 0, d.width - 1), num(p, "y", 0, d.height - 1), mode);
        app().setOptions({ wandTolerance: options.wandTolerance, wandContiguous: options.wandContiguous });
        return;
      }
      const rect = { x: num(p, "x", -100_000, 100_000), y: num(p, "y", -100_000, 100_000), width: num(p, "width", 1, 100_000), height: num(p, "height", 1, 100_000) };
      applyShape(base, marqueeMask(shape, rect, d.width, d.height), mode);
    },
  },
  "seleccion.ajustar": {
    about: "Invierte, amplía, contrae, difumina o afina la selección.",
    params: "op: invert|grow|shrink|feather (px?) | refine (smooth?, feather?, contrast?, shift?)",
    run(p) {
      const op = pick(p, "op", ["invert", "grow", "shrink", "feather", "refine"]);
      if (op === "refine") {
        const base = app().selMask ?? fail("Primero haz una selección.");
        return applyRefine(base, { smooth: num(p, "smooth", 0, 40, 4), feather: num(p, "feather", 0, 80, 0), contrast: num(p, "contrast", 0, 100, 0), shift: num(p, "shift", -40, 40, 0) });
      }
      if (op === "invert") invertSelection();
      else modifySelection(op, num(p, "px", 0, 1000, 5));
    },
  },
  "seleccion.canal": {
    about: "Guarda la selección, carga una guardada o selecciona por un canal de color.",
    params: "op: save(name?) | load(channelId, mode?) | color(channel: r|g|b|lum)",
    run(p) {
      const op = pick(p, "op", ["save", "load", "color"]);
      if (op === "save") return void saveSelectionAsChannel(typeof p.name === "string" ? p.name.slice(0, 80) : "");
      if (op === "color") return selectColorChannel(pick(p, "channel", ["r", "g", "b", "lum"]));
      const id = (doc().channels ?? []).find((c) => c.id === p.channelId)?.id ?? fail("No existe esa selección guardada.");
      loadChannel(id, pick(p, "mode", MODES, "replace"));
    },
  },
  "imagen.rellenar": {
    about: "Quita o mueve lo seleccionado rellenando con el entorno, o lo parchea con otra zona.",
    params: "layerId; op: surroundings | move(dx,dy) | patch(dx,dy). Necesita una selección.",
    run(p) {
      raster(p);
      const op = pick(p, "op", ["surroundings", "move", "patch"]);
      if (op === "surroundings") return fillFromSurroundings();
      const dx = num(p, "dx", -16384, 16384), dy = num(p, "dy", -16384, 16384);
      if (op === "move") moveWithContent(dx, dy);
      else applyPatch(dx, dy);
    },
  },
  "imagen.degradado": {
    about: "Pinta un degradado en una capa de imagen (dentro de la selección, si hay).",
    params: "layerId; from {x,y}; to {x,y}; color; color2; type?: linear|radial",
    run(p) {
      const l = raster(p), before = { fg: app().fg, bg: app().bg }, type = app().options.gradientType;
      const [from, to] = points({ points: [p.from, p.to] }, "points", 2);
      app().setColors({ fg: color(p, before.fg), bg: color({ color: p.color2 }, before.bg) });
      app().setOptions({ gradientType: pick(p, "type", ["linear", "radial"] as const, "linear") });
      const work = createCanvas(l.width, l.height);
      paintGradient(work, getBitmap(l.assetId)!, { x: l.x, y: l.y }, { x: from.x - l.x, y: from.y - l.y }, { x: to.x - l.x, y: to.y - l.y });
      app().setColors(before);
      app().setOptions({ gradientType: type });
      commitPixels("Degradado", l, work);
    },
  },
  "imagen.deformar": {
    about: "Sesgo y perspectiva, recorte en perspectiva, malla de deformación o marioneta sobre una capa de imagen.",
    params: "layerId; op: skew(skewX,skewY,perspH,perspV) | perspective-crop(quad: 4 puntos) | puppet(pins: [{x,y,tx,ty}]) | warp(warp)",
    run(p) {
      raster(p);
      const op = pick(p, "op", ["skew", "perspective-crop", "puppet", "warp"]);
      if (op === "skew") return skewActive({ skewX: num(p, "skewX", -60, 60, 0), skewY: num(p, "skewY", -60, 60, 0), perspH: num(p, "perspH", -0.8, 0.8, 0), perspV: num(p, "perspV", -0.8, 0.8, 0) });
      if (op === "perspective-crop") {
        const quad = points(p, "quad", 4).slice(0, 4).map((q) => [q.x, q.y]) as Parameters<typeof perspectiveCropActive>[0];
        return void perspectiveCropActive(quad);
      }
      if (op === "puppet") {
        const pins = Array.isArray(p.pins) && p.pins.length && p.pins.length <= 32 ? (p.pins as Params[]) : fail("«pins» debe tener de 1 a 32 chinchetas.");
        return void puppetWarpActive(pins.map((q) => ({ x: num(q, "x", -1e5, 1e5), y: num(q, "y", -1e5, 1e5), tx: num(q, "tx", -1e5, 1e5), ty: num(q, "ty", -1e5, 1e5) })));
      }
      meshWarpActive(p.warp as Parameters<typeof meshWarpActive>[0]);
    },
  },
  "imagen.licuar": {
    about: "Licúa una capa de imagen: empujar, inflar, encoger, remolino o restaurar.",
    params: "layerId; strokes: [{points:[{x,y}] en el documento, mode: push|bloat|pinch|twirl|restore, size?, strength? 0..1}]",
    run(p) {
      const l = raster(p);
      const strokes = Array.isArray(p.strokes) && p.strokes.length && p.strokes.length <= 200 ? (p.strokes as Params[]) : fail("«strokes» debe ser una lista de 1 a 200 trazos.");
      const field = createField(l.width, l.height);
      for (const s of strokes) {
        const list = points(s), mode = pick(s, "mode", ["push", "bloat", "pinch", "twirl", "restore"], "push");
        const radius = num(s, "size", 2, 4000, 120) / 2, strength = num(s, "strength", 0, 1, 0.5);
        list.forEach((q, i) => {
          const from = list[i - 1] ?? q;
          liquifyBrush(field, mode, q.x - l.x, q.y - l.y, radius, strength, q.x - from.x, q.y - from.y);
        });
      }
      liquifyActive(l.id, field);
    },
  },
  "imagen.recortar": {
    about: "Recorta el lienzo.",
    params: "x, y, width, height",
    run(p) {
      const rect = { x: Math.round(num(p, "x", -16384, 16384)), y: Math.round(num(p, "y", -16384, 16384)), width: Math.round(num(p, "width", 1, 16384)), height: Math.round(num(p, "height", 1, 16384)) };
      app().commit("Recortar", (d) => cropDocument(d, rect));
    },
  },
  "imagen.vectorizar": {
    about: "Convierte una capa de imagen en trazados.",
    params: "layerId",
    run(p) { raster(p); vectorizeActive({}); },
  },
  "imagen.filtro": {
    about: "Aplica un filtro a una capa de imagen (solo dentro de la selección, si hay).",
    params: `layerId; filter: ${FILTERS.map((f) => `${f.id}(${f.params.map((q) => q.key).join(",")})`).join(" | ")}; params?`,
    run(p) {
      const l = raster(p);
      const info = FILTERS.find((f) => f.id === p.filter) ?? fail("Ese filtro no existe.");
      const given = (p.params ?? {}) as Params;
      const values = Object.fromEntries(info.params.map((q) => [q.key, num(given, q.key, q.min, q.max, q.def)]));
      applyFilterToLayer(l.id, info.id as FilterId, values, info.label);
    },
  },
  "imagen.pintar": {
    about: "Pinta o borra con trazos sobre una capa de imagen.",
    params: "layerId; strokes: [{points:[{x,y}] en el documento, size?, color?, opacity? 0..1, hardness? 0..100, erase?}]",
    run(p) {
      const l = raster(p);
      if (l.rotation) fail("Rasteriza la capa girada antes de pintar en ella.");
      const strokes = p.strokes;
      if (!Array.isArray(strokes) || !strokes.length || strokes.length > 200) return fail("«strokes» debe ser una lista de 1 a 200 trazos.");
      const out = createCanvas(l.width, l.height), g = out.getContext("2d")!;
      g.drawImage(getBitmap(l.assetId)!, 0, 0, l.width, l.height);
      for (const [n, raw] of (strokes as Params[]).entries()) {
        const list = points(raw), size = num(raw, "size", 1, 2000, app().options.brushSize);
        const stamp = { tip: "round" as const, size, hard: num(raw, "hardness", 0, 100, 80), color: color(raw, app().fg), angle: 0, scatter: 0 };
        const line = createCanvas(l.width, l.height), lg = line.getContext("2d")!;
        const step = Math.max(1, size * 0.12);
        list.forEach((q, i) => {
          const from = list[i - 1] ?? q, parts = Math.max(1, Math.ceil(Math.hypot(q.x - from.x, q.y - from.y) / step));
          for (let k = 1; k <= parts; k++) stampTip(lg, from.x + ((q.x - from.x) * k) / parts - l.x, from.y + ((q.y - from.y) * k) / parts - l.y, stamp, n + 1);
        });
        const sel = app().selMask, rect = app().selection;
        if (sel || rect) {
          const clip = createCanvas(l.width, l.height), cg = clip.getContext("2d")!;
          if (sel) {
            const data = cg.createImageData(sel.width, sel.height);
            sel.data.forEach((a, i) => { data.data[i * 4 + 3] = a; });
            cg.putImageData(data, sel.x - l.x, sel.y - l.y);
          } else cg.fillRect(rect!.x - l.x, rect!.y - l.y, rect!.width, rect!.height);
          lg.globalCompositeOperation = "destination-in";
          lg.drawImage(clip, 0, 0);
        }
        g.globalAlpha = num(raw, "opacity", 0, 1, 1);
        g.globalCompositeOperation = raw.erase === true ? "destination-out" : "source-over";
        g.drawImage(line, 0, 0);
      }
      commitPixels("Pintar", l, out);
    },
  },
  "imagen.retocar": {
    about: "Retoque con el pincel: clonar, corregir, quitar manchas, difuminar, enfocar, aclarar, ojos rojos, borrar el fondo, sello de motivos o pincel de historia.",
    params: `layerId; tool: ${RETOUCH.join("|")}; points:[{x,y}]; size?; strength? 1..100; source? {x,y} (clone y heal); pattern? (id, con pattern); step? (paso del historial de esta sesión, con history; 0 = como se abrió)`,
    run(p) {
      const l = raster(p), tool = pick(p, "tool", RETOUCH), list = points(p);
      if (l.rotation) fail("Rasteriza la capa girada antes de retocarla.");
      const options = app().options;
      const size = num(p, "size", 1, 2000, 40);
      app().setOptions({ ...(tool === "bgerase" ? { eraserSize: size } : { retouchSize: size }), retouchStrength: num(p, "strength", 1, 100, 50), historyStep: Math.round(num(p, "step", 0, 10_000, 0)) });
      try {
        if (tool === "clone" || tool === "heal") {
          const s = (p.source ?? fail("Indica «source» {x, y}: de dónde se copia.")) as Params;
          setCloneSource(num(s, "x", -100_000, 100_000), num(s, "y", -100_000, 100_000));
        }
        const local = list.map((q) => ({ x: q.x - l.x, y: q.y - l.y }));
        // El sello de clonar trabaja en coordenadas del documento; el resto, en las de la capa.
        const sheet = tool === "history" ? historyPast(l) : tool === "pattern" ? withPattern(p, () => patternSheet(l)) : undefined;
        if (sheet === null) return fail(tool === "history" ? "La capa no tenía imagen en ese paso del historial." : "Ese patrón no está listo.");
        const session = beginRetouch(tool, getBitmap(l.assetId)!, l.width, l.height, l.x, l.y, local[0], sheet) ?? fail("No se pudo empezar el retoque en ese punto.");
        local.forEach((q, i) => { retouchTo(session, q, i === 0); session.last = q; });
        session.work.getContext("2d")!.putImageData(session.img, 0, 0);
        commitPixels("Retocar", l, session.work);
      } finally {
        app().setOptions({ retouchSize: options.retouchSize, eraserSize: options.eraserSize, retouchStrength: options.retouchStrength, historyStep: options.historyStep });
      }
    },
  },
  "imagen.patron": {
    about: "Rellena la capa (o la selección) con un patrón, o define uno nuevo con lo seleccionado.",
    params: "op: fill (layerId, pattern?) | define (solo en la copia)",
    run(p) {
      if (p.op === "define") {
        // La biblioteca de patrones es del equipo de la persona: en la app no se toca.
        if (runningInTauri()) fail("Los patrones del equipo los define la persona.");
        return definePattern();
      }
      raster(p);
      withPattern(p, fillWithPattern);
    },
  },
  "imagen.capa": {
    about: "Operaciones de capa que calculan píxeles.",
    params: "layerId; op: fill(color?)|clear|rasterize|merge-down|merge-visible|flatten|flip-h|flip-v|transform(scale % , angle)|mask-reveal|mask-hide|mask-selection|mask-invert|mask-apply|mask-delete|remove-background",
    async run(p) {
      const op = pick(p, "op", ["fill", "clear", "rasterize", "merge-down", "merge-visible", "flatten", "flip-h", "flip-v", "transform", "mask-reveal", "mask-hide", "mask-selection", "mask-invert", "mask-apply", "mask-delete", "remove-background"]);
      if (op === "merge-visible") return mergeVisible();
      if (op === "flatten") return flattenImage();
      layer(p);
      if (op === "fill") { const before = app().fg; app().setColors({ fg: color(p, before) }); fillActive(); app().setColors({ fg: before }); return; }
      if (op === "clear") return clearActive();
      if (op === "rasterize") return rasterizeActive();
      if (op === "merge-down") return mergeDown();
      if (op === "flip-h") return flipActive("h");
      if (op === "flip-v") return flipActive("v");
      if (op === "transform") return transformActive(num(p, "scale", 1, 1000, 100), num(p, "angle", -360, 360, 0));
      if (op === "mask-reveal") return addMask("reveal");
      if (op === "mask-hide") return addMask("hide");
      if (op === "mask-selection") return addMask("selection");
      if (op === "mask-invert") return invertLayerMask();
      if (op === "mask-apply") return applyLayerMask();
      if (op === "mask-delete") return deleteMask();
      removeBackground();
    },
  },
  "imagen.tamano": {
    about: "Cambia el tamaño de la imagen o del lienzo, o la amplía.",
    params: "op: image(width,height) | canvas(width,height,anchor? 0..8) | upscale(factor 2|3|4)",
    run(p) {
      const op = pick(p, "op", ["image", "canvas", "upscale"]);
      if (op === "upscale") return upscaleImage(num(p, "factor", 2, 4) as 2 | 3 | 4);
      const w = Math.round(num(p, "width", 1, 16384)), h = Math.round(num(p, "height", 1, 16384));
      if (op === "image") return applyImageSize(w, h);
      const n = Math.round(num(p, "anchor", 0, 8, 4));
      applyCanvasSize(w, h, { col: (n % 3) as 0 | 1 | 2, row: Math.floor(n / 3) as 0 | 1 | 2 });
    },
  },
  "vector.combinar": {
    about: "Une, resta, intersecta o excluye formas y trazados.",
    params: "layerIds (2 o más); op: union|subtract|intersect|exclude",
    run(p) { vectors(p, 2); booleanOp(pick(p, "op", ["union", "subtract", "intersect", "exclude"]) as BooleanOp); },
  },
  "vector.trazado": {
    about: "Desplaza, simplifica o convierte en contorno los trazados; convierte texto en trazados.",
    params: "layerIds; op: offset(distance)|simplify(tolerance)|outline-stroke|text-to-paths|blend(steps)",
    async run(p) {
      const op = pick(p, "op", ["offset", "simplify", "outline-stroke", "text-to-paths", "blend"]);
      vectors(p, 1);
      if (op === "offset") return offsetSelection(num(p, "distance", -2000, 2000));
      if (op === "simplify") return simplifySelection(num(p, "tolerance", 0.1, 100, 2));
      if (op === "outline-stroke") return outlineStrokeSelection();
      if (op === "blend") return blendSelection(Math.round(num(p, "steps", 1, 100, 5)));
      await textSelectionToPaths();
    },
  },
  "vector.organizar": {
    about: "Alinea, distribuye, agrupa o desagrupa objetos.",
    params: "layerIds; op: group|ungroup|align(mode: left|hcenter|right|top|vcenter|bottom)|distribute(mode: h|v)",
    run(p) {
      const op = pick(p, "op", ["group", "ungroup", "align", "distribute"]);
      vectors(p, 1);
      if (op === "group") return groupSelection();
      if (op === "ungroup") return ungroupSelection();
      if (op === "align") return alignSelection(pick(p, "mode", ["left", "hcenter", "right", "top", "vcenter", "bottom"]) as Parameters<typeof alignSelection>[0]);
      distributeSelection(pick(p, "mode", ["h", "v"]) as Parameters<typeof distributeSelection>[0]);
    },
  },
  "vector.constructor": {
    about: "Constructor de formas: une o borra las regiones que forman las formas al cruzarse.",
    params: "layerIds (2 o más); points: uno dentro de cada región; erase? (borrarlas en lugar de unirlas)",
    run(p) {
      const ids = vectors(p, 2);
      const prepared = ids.reduce((acc, id) => shapeToPath(acc, id), doc());
      const paths = prepared.layers.filter((l): l is PathLayer => l.kind === "path" && ids.includes(l.id) && l.visible);
      const regions = builderRegions(paths.map((l) => ({ id: l.id, subpaths: l.subpaths, x: l.x, y: l.y })));
      const picked = [...new Set(points(p).map((q) => (regionAtPoint(regions, q) ?? fail(`El punto ${q.x}, ${q.y} no cae en ninguna forma.`)).id))];
      if (p.erase !== true && picked.length < 2) fail("Para unir, da puntos en dos o más regiones distintas.");
      app().commit("Constructor de formas", () => applyShapeBuilder(prepared, ids, p.erase === true ? [] : [picked], p.erase === true ? picked : []).doc);
    },
  },
  "vector.pintar": {
    about: "Pintura interactiva: rellena el recinto que encierran unos trazos.",
    params: "layerIds (los trazos); at {x,y} dentro del recinto; color #rrggbb",
    run(p) {
      const ids = vectors(p, 1), at = points({ points: [p.at] })[0];
      const made = paintRegion(doc(), ids, at, color(p, "#6d5efc"));
      if (!made.id) fail("Ahí no hay un recinto cerrado por los trazos.");
      app().commit("Pintar recinto", () => made.doc);
    },
  },
  "video.anadir": {
    about: "Pone en la línea de tiempo un medio que ya está en el proyecto.",
    params: "mediaId; at? (segundos)",
    async run(p) {
      const id = typeof p.mediaId === "string" && doc().timeline.media?.[p.mediaId] ? p.mediaId : fail("No existe ese medio: míralos en project_summary.");
      app().switchWorkspace("video");
      (await import("../video/videoStore")).addToTimeline(id, undefined, p.at === undefined ? undefined : num(p, "at", 0, 1e6));
    },
  },
  "video.quitar-silencios": {
    about: "Corta las pausas de un clip con sonido.",
    params: "clipId; threshold? (dB); minSilence? (s); pad? (s); shiftOthers?",
    async run(p) {
      app().switchWorkspace("video");
      const { applySilences, openSilences, useAuto } = await import("../video/auto/autoStore");
      await openSilences(typeof p.clipId === "string" ? p.clipId : undefined);
      const s = useAuto.getState().silence;
      if (!s) return;
      useAuto.setState({
        silence: {
          ...s,
          options: { threshold: num(p, "threshold", -90, 0, s.options.threshold), minSilence: num(p, "minSilence", 0.1, 30, s.options.minSilence), pad: num(p, "pad", 0, 5, s.options.pad) },
          shiftOthers: p.shiftOthers !== false,
        },
      });
      applySilences();
      useAuto.setState({ silence: null });
    },
  },
  "video.vertical-auto": {
    about: "Pasa el montaje a 9:16 siguiendo a la persona (modelo local).",
    async run() {
      app().switchWorkspace("video");
      await (await import("../video/auto/autoStore")).autoVertical();
    },
  },
  "video.recortar-persona": {
    about: "Quita el fondo de un clip recortando a la persona (modelo local).",
    params: "clipId",
    async run(p) {
      app().switchWorkspace("video");
      await (await import("../video/auto/autoStore")).autoRoto(typeof p.clipId === "string" ? p.clipId : undefined);
    },
  },
  "revelado.seleccionar": {
    about: "Ajuste local sobre el cielo o las personas de una foto (modelo local). Luego se ajusta con doc.set.",
    params: "layerId; subject: sky|person",
    async run(p) {
      raster(p);
      app().switchWorkspace("revelado");
      await (await import("../segment/subjectLocal")).addSubjectMask(pick(p, "subject", ["sky", "person"]));
    },
  },
  "archivo.importar": {
    about: "Trae al proyecto un archivo de la carpeta autorizada: imagen, SVG, EPS, video, audio, subtítulos .srt, animación Lottie .json/.lottie, fuente .ttf/.otf, perfil .icc, preajuste .xmp (se aplica a layerId), RAW o PSD.",
    params: "file: nombre del archivo en la carpeta; space?: foto|dibujo|vector|video|ui|motion; asProject? (RAW como proyecto nuevo); addToTimeline? (con space video, sí por omisión); replaceLayerId? (sustituye el contenido de ese objeto inteligente); layerId? (para .xmp); post? foto|reel (la imagen entra como publicación del perfil). Un PSD siempre abre un proyecto nuevo.",
    async run(p, file) {
      if (!file) return fail("No se recibió el archivo.");
      if (/\.estudio(-propuesta)?$/i.test(file.name)) return fail("Un proyecto no se importa: la persona lo abre y comparte su copia.");
      // La biblioteca de fuentes y el perfil de color son del equipo, no del proyecto: en la app los pone la persona.
      if (/\.(ttf|otf|ttc|otc|ic[cm])$/i.test(file.name) && runningInTauri()) fail("Las fuentes y los perfiles de color del equipo los instala la persona.");
      if (/\.(ttf|otf|ttc|otc)$/i.test(file.name)) {
        const { importFontFiles } = await import("../projectFonts");
        const r = await importFontFiles([{ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }]);
        if (!r.added.length) fail("No se pudo leer esa fuente.");
        return;
      }
      if (/\.ic[cm]$/i.test(file.name)) return (await import("../icc")).useIcc.getState().loadFile(file);
      if (p.replaceLayerId !== undefined) {
        raster({ layerId: p.replaceLayerId });
        return (await import("../smartOps")).replaceSmartContent(file);
      }
      if (/\.(lottie|json)$/i.test(file.name)) {
        const { importLottie, readLottieFile, addLottie, LOTTIE_MAX_BYTES } = await import("@estudio/document");
        if (file.size > LOTTIE_MAX_BYTES) fail("El archivo es demasiado grande.");
        const { layerBounds } = await import("../render");
        const res = importLottie(readLottieFile(new Uint8Array(await file.arrayBuffer())), { box: layerBounds });
        app().switchWorkspace("motion");
        app().commit("Importar Lottie", (d) => addLottie(d, res));
        app().toast([`Lottie importado: ${res.layers.length} capas.`, ...res.warnings].join(" "), "info");
        return;
      }
      if (/\.srt$/i.test(file.name)) {
        app().switchWorkspace("video");
        await (await import("../video/videoStore")).importSrt(file);
        return;
      }
      if (/\.xmp$/i.test(file.name)) {
        // Se aplica a la capa; no entra en la biblioteca de preajustes de la persona.
        const l = raster(p);
        if (file.size > 2_000_000) fail("El archivo es demasiado grande para ser un preajuste.");
        const { preset } = parseLightroomXmp(await file.text(), file.name.replace(/\.xmp$/i, ""));
        app().commit(`Preajuste: ${preset.name}`, (d) => updateLayer(d, l.id, { adjustments: applyPreset(l.adjustments ?? defaultAdjustments(), preset) } as Partial<RasterLayer>));
        return;
      }
      if (/\.(dng|cr2|cr3|nef|arw|raf|orf|rw2|pef|srw)$/i.test(file.name)) {
        const { openRaw, useRaw } = await import("../rawImport");
        useRaw.setState({ fresh: p.asProject === true });
        try { await openRaw(file, { wb: "camera", half: false, autoBright: true, lens: true, deep: true }); } finally { useRaw.setState({ fresh: false }); }
        return;
      }
      if (p.post !== undefined) {
        const { imageAsset } = await import("../content/profileActions");
        const asset = await imageAsset(file).catch(() => fail("No se pudo leer esa imagen."));
        app().commit("Importar al perfil", (d) => addImportedPost(d, asset, pick(p, "post", ["foto", "reel"] as const)).doc);
        return;
      }
      if (p.space !== undefined) app().switchWorkspace(pick(p, "space", ["foto", "dibujo", "vector", "video", "ui", "motion"]));
      if (app().workspace === "video" && !/\.psd$/i.test(file.name)) {
        await (await import("../video/videoStore")).importFiles([file], { addToTimeline: p.addToTimeline !== false });
        return;
      }
      await (await import("../importFile")).importIntoApp(file);
    },
  },
  "video.subtitulos": {
    about: "Escucha el montaje y escribe los subtítulos con el modelo local ya descargado. En la copia, el modelo se descarga la primera vez.",
    params: "language?: es|en|auto; model? base|small",
    async run(p) {
      const { engineAvailable, listModels } = await import("../video/subtitles/engine");
      if (!engineAvailable()) fail("Aquí no está el motor de voz: importa los subtítulos desde un archivo .srt.");
      const { transcribe, useSubs } = await import("../video/subtitles/subtitleStore");
      const s = useSubs.getState();
      // En la app el agente no descarga modelos: usa uno que la persona ya tenga.
      const model = p.model === undefined ? s.model : pick(p, "model", ["base", "small"] as const);
      if (!(await listModels()).some((m) => m.id === model && m.downloaded)) fail("La persona aún no ha descargado ese modelo de voz: que lo haga en Video › Subtítulos.");
      app().switchWorkspace("video");
      const before = s.model;
      s.set({ language: pick(p, "language", ["es", "en", "auto"], "auto") as typeof s.language, model });
      try { await transcribe(); } finally { useSubs.getState().set({ model: before }); }
      const error = useSubs.getState().error;
      if (error) fail(error);
    },
  },
  "video.golpes": {
    about: "Corta los clips en los golpes de la música.",
    params: "every? (cada cuántos golpes); clipIds?",
    async run(p) {
      app().switchWorkspace("video");
      const { useVideo } = await import("../video/videoStore");
      useVideo.getState().set({ selected: clipIds(p) });
      (await import("../video/reelActions")).cutOnBeats(Math.round(num(p, "every", 1, 64, 1)));
    },
  },
  "video.estabilizar": {
    about: "Estabiliza un clip de video.",
    params: "clipId",
    async run(p) {
      app().switchWorkspace("video");
      const { stabilizeClip } = await import("../video/videoStore");
      await stabilizeClip(clip(p), () => undefined);
    },
  },
  "video.congelar": {
    about: "Congela el fotograma de un instante.",
    params: "time (s); seconds? (cuánto dura); clipId?",
    async run(p) {
      app().switchWorkspace("video");
      const { freezeAtPlayhead, player, useVideo } = await import("../video/videoStore");
      if (p.clipId !== undefined) useVideo.getState().set({ selected: [clip(p)] });
      await player.seek(num(p, "time", 0, 1e6));
      await freezeAtPlayhead(num(p, "seconds", 0.1, 60, 2));
    },
  },
  "video.seguir": {
    about: "Sigue un punto de un clip y, opcionalmente, hace que otro clip lo acompañe.",
    params: "clipId; time (s); x, y (desde el centro del lienzo); followerId?",
    async run(p) {
      app().switchWorkspace("video");
      const { player, useVideo } = await import("../video/videoStore");
      const { pickTrackPoint, followPoint } = await import("../video/trackStore");
      const source = clip(p);
      await player.seek(num(p, "time", 0, 1e6));
      useVideo.getState().set({ trackPick: source });
      pickTrackPoint({ x: num(p, "x", -1e5, 1e5), y: num(p, "y", -1e5, 1e5) });
      // El análisis sigue solo: se espera a que termine.
      for (let i = 0; i < 6000; i++) {
        await new Promise((done) => setTimeout(done, 100));
        if (useVideo.getState().tracking === null) break;
      }
      useVideo.getState().set({ trackPick: null });
      if (p.followerId !== undefined) followPoint(source, clip(p, "followerId"));
    },
  },
  "video.sticker": {
    about: "Añade un sticker de la app en un instante del montaje.",
    params: "id: flecha|estrella|corazon|nuevo|atencion|circulo…; time? (s)",
    async run(p) {
      app().switchWorkspace("video");
      const { STICKERS } = await import("../video/stickers");
      const id = STICKERS.find((s) => s.id === p.id)?.id ?? fail(`«id» debe ser uno de: ${STICKERS.map((s) => s.id).join(", ")}.`);
      const { player } = await import("../video/videoStore");
      if (p.time !== undefined) await player.seek(num(p, "time", 0, 1e6));
      await (await import("../video/reelActions")).addSticker(id);
    },
  },
  "vector.envoltura": {
    about: "Deforma trazados con una envoltura (arco) o una malla.",
    params: "layerIds; bend? -1..1; vertical?",
    run(p) {
      const ids = vectors(p, 1);
      app().commit("Envoltura", (d) => setEnvelope(d, ids, { ...defaultWarp(), bend: num(p, "bend", -1, 1, 0.5), vertical: p.vertical === true } as ReturnType<typeof defaultWarp>));
    },
  },
  "vector.cortar": {
    about: "Corta un trazado en los nodos indicados.",
    params: "layerId; nodes: [{sub, idx}]",
    run(p) {
      const l = layer(p);
      if (l.kind !== "path") return fail("Esa función necesita un trazado.");
      const nodes = Array.isArray(p.nodes) && p.nodes.length ? (p.nodes as Params[]) : fail("«nodes» debe ser una lista de {sub, idx}.");
      app().switchWorkspace("vector");
      useVector.setState({ sel: [l.id], nodes: nodes.map((n) => ({ layerId: l.id, sub: Math.round(num(n, "sub", 0, 10_000)), idx: Math.round(num(n, "idx", 0, 100_000)) })) });
      cutSelectedNodes();
    },
  },
  "vector.generativa": {
    about: "Añade una forma generativa en el centro del lienzo.",
    params: `kind: ${GENERATOR_KINDS.join("|")}`,
    async run(p) {
      const kind = pick(p, "kind", GENERATOR_KINDS);
      (await import("../components/GeneratorSection")).addGenerator(kind);
    },
  },
  "proyecto.nuevo": {
    about: "Crea un proyecto en blanco (archivo nuevo; no hace falta copia).",
    params: "name?; width?; height?; background? #rrggbb o null",
    run(p) {
      app().startProject(createDocument({
        name: typeof p.name === "string" ? p.name.slice(0, 200) : "Proyecto del agente",
        width: Math.round(num(p, "width", 1, 16384, 1920)), height: Math.round(num(p, "height", 1, 16384, 1080)),
        background: p.background === null ? null : color({ color: p.background }, "#ffffff"),
      }), "foto");
    },
  },
};

export const catalog = () => Object.entries(ACTIONS).map(([action, a]) => ({ action, about: a.about, params: a.params, schema: z.toJSONSchema(SCHEMAS[action as keyof typeof SCHEMAS]) }));

/** Solo las funciones de la lista, con los argumentos de su contrato. */
export function parseAction(name: string, params: unknown): Params {
  // `hasOwn`: «toString» o «constructor» no son funciones.
  if (!Object.hasOwn(ACTIONS, name) || !Object.hasOwn(SCHEMAS, name)) fail("No existe esa función. Pide el catálogo sin «action».");
  const parsed = SCHEMAS[name as keyof typeof SCHEMAS].safeParse(params);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return fail(`Argumentos de «${name}»: ${issue.path.join(".") || "params"}: ${issue.message}`);
  }
  return parsed.data;
}

export interface ActionResult { changed: boolean; newProjectId?: string; messages: string[] }

/** Ejecuta una función como el agente: un solo paso en el historial, con su nombre, y los avisos de la app de vuelta. */
export async function runAction(name: string, params: Params, author: AgentAuthor, file?: File): Promise<ActionResult> {
  const args = parseAction(name, params);
  const action = ACTIONS[name];
  const before = doc();
  const seen = new Set(app().toasts.map((t) => t.id));
  const messages: { text: string; kind: string }[] = [];
  const off = useApp.subscribe((s) => {
    for (const t of s.toasts) if (!seen.has(t.id)) { seen.add(t.id); messages.push(t); }
  });
  try {
    await ensureAssets(before);
    await app().asAgent({ kind: "agent", ...author }, action.about.split(/[.:(]/)[0].trim(), async () => { await action.run(args, file); });
  } finally {
    off();
  }
  const after = doc(), changed = after !== before;
  const error = messages.find((m) => m.kind === "error");
  if (error && !changed) fail(error.text);
  // Si no pasó nada, el agente tiene que saber por qué.
  if (!changed && !messages.length && !name.startsWith("seleccion.")) messages.push({ kind: "info", text: "No cambió nada: la función no encontró sobre qué actuar con esos datos." });
  return { changed, newProjectId: after.id !== before.id ? after.id : undefined, messages: messages.map((m) => m.text) };
}
