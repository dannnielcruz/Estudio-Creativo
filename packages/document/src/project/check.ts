import { normalizePrint } from "../inks";
import { sanitizeRuns } from "../textruns";
import { sanitizeTextWarp } from "../textwarp";
import { sanitizeBoard } from "../board";
import { GRID_MAX } from "../meshgrid";
import { ENVELOPE_PRESETS } from "../envelope";
import { sanitizeGenerator } from "../generative";
import { normalizeSetup } from "../setup";
import { sanitizeInfo, sanitizeReview } from "../review";
import { MAX_RUNS } from "../textruns";
import { CHAR_KEYS, PARAGRAPH_FORMAT_KEYS, sanitizeTypography } from "../typography";
import { normalizeVoiceData } from "../voice/project";
import { GRADIENT_SCALE, MAX_OVERLAYS, type TextRun, BLEND_MODES, PATTERN_KINDS, type Anchor, type Artboard, type Asset, type BlendMode, type Envelope, type Gradient, type Layer, type LayerFx, type LayerGroup, type LayerMask, type Paint, type PathBrush, type PathLayer, type StudioDocument, type Subpath, type Timeline, type WidthPoint } from "../types";
import { MAX_WIDTH_FACTOR, MAX_WIDTH_POINTS, normalizeWidths } from "../width";
import { SPACE_SLICES } from "../spaces";
import { normalizeTracks, cleanMaster, type MediaItem, type MediaKind, type VSequence, type VTrack } from "../video";
import { newComposition, sanitizeMotion } from "../motion";
import { normalizeAdjustments, isNeutral } from "../develop";
import { uid } from "../ids";
import { sanitizeLocals } from "../localadj";
import { sanitizeMarkers } from "../videofx";
import { MAX_LUTS, sanitizeLut, type LutItem } from "../lut";
import { LIMITS } from "./limits";
import { CATALOG_LABELS, type PhotoMeta } from "../catalog";

/** Error de apertura con mensaje pensado para la persona usuaria. */
export class InvalidFileError extends Error {
  constructor(message: string, readonly code: "not-project" | "corrupt" | "too-large" | "missing-asset" | "unsupported" = "corrupt") {
    super(message); this.name = "InvalidFileError";
  }
}

/** El archivo viene de una versión más nueva de la app: se puede mostrar, pero no se debe guardar encima. */
export class NewerVersionError extends InvalidFileError {
  constructor(readonly fileVersion: number, readonly supported: number) {
    super(`El proyecto fue creado con una versión más nueva de la app (formato ${fileVersion}; esta app entiende hasta ${supported}).`, "unsupported");
    this.name = "NewerVersionError";
  }
}

type Rec = Record<string, unknown>;
const bad = (path: string, what: string): never => { throw new InvalidFileError(`El proyecto está dañado: ${path} ${what}.`); };

export const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

function rec(v: unknown, path: string): Rec { return isRec(v) ? v : bad(path, "no es un objeto"); }
function arr(v: unknown, path: string, max: number): unknown[] {
  if (!Array.isArray(v)) return bad(path, "no es una lista");
  if (v.length > max) throw new InvalidFileError(`El proyecto supera el límite razonable (${path} tiene ${v.length} elementos, máximo ${max}).`, "too-large");
  return v;
}
function str(o: Rec, k: string, path: string, def?: string, max: number = LIMITS.stringLength): string {
  const v = o[k];
  if (v === undefined && def !== undefined) return def;
  if (typeof v !== "string") return bad(`${path}.${k}`, "no es texto");
  if (v.length > max) return bad(`${path}.${k}`, "es demasiado largo");
  return v;
}
function strOrNull(o: Rec, k: string, path: string, def: string | null): string | null {
  const v = o[k];
  if (v === undefined) return def;
  if (v === null) return null;
  return str(o, k, path);
}
function num(o: Rec, k: string, path: string, def?: number, min = -1e9, max = 1e9): number {
  const v = o[k];
  if (v === undefined && def !== undefined) return def;
  if (typeof v !== "number" || !Number.isFinite(v)) return bad(`${path}.${k}`, "no es un número válido");
  if (v < min || v > max) return bad(`${path}.${k}`, `está fuera de rango (${v})`);
  return v;
}
function bool(o: Rec, k: string, path: string, def: boolean): boolean {
  const v = o[k];
  if (v === undefined) return def;
  return typeof v === "boolean" ? v : bad(`${path}.${k}`, "no es sí/no");
}
function oneOf<T extends string>(o: Rec, k: string, path: string, allowed: readonly T[], def: T): T {
  const v = o[k];
  if (v === undefined) return def;
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : bad(`${path}.${k}`, `tiene un valor desconocido (${String(v)})`);
}

/** Recorre el JSON entero: profundidad, cantidad de valores, números infinitos y claves peligrosas. */
export function assertSane(root: unknown): void {
  let count = 0;
  const walk = (v: unknown, depth: number) => {
    if (++count > LIMITS.jsonValues) throw new InvalidFileError("El proyecto es demasiado grande para abrirse.", "too-large");
    if (depth > LIMITS.jsonDepth) throw new InvalidFileError("El proyecto está dañado: estructura demasiado profunda.");
    if (typeof v === "number") { if (!Number.isFinite(v)) throw new InvalidFileError("El proyecto está dañado: contiene números no válidos."); return; }
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1); return; }
    if (v && typeof v === "object") {
      for (const k of Object.keys(v)) {
        if (k === "__proto__") throw new InvalidFileError("El proyecto está dañado: contiene claves no permitidas.");
        walk((v as Rec)[k], depth + 1);
      }
    }
  };
  walk(root, 0);
}

const IMAGE_MIME = /^image\/(png|jpeg|webp|gif|avif|bmp|svg\+xml)$/;
export const isImageMime = (m: string) => IMAGE_MIME.test(m);

const sizeOk = (w: number, h: number, side: number, area: number) => w >= 1 && h >= 1 && w <= side && h <= side && w * h <= area;

function readAnchor(raw: unknown, path: string): Anchor {
  const o = rec(raw, path);
  return {
    x: num(o, "x", path), y: num(o, "y", path),
    inX: num(o, "inX", path, 0), inY: num(o, "inY", path, 0), outX: num(o, "outX", path, 0), outY: num(o, "outY", path, 0),
  };
}

function readGrid(raw: unknown, path: string, n: number): { x: number; y: number }[] {
  const list = arr(raw, path, n).map((p, i) => { const o = rec(p, `${path}[${i}]`); return { x: num(o, "x", `${path}[${i}]`, undefined, -10, 10), y: num(o, "y", `${path}[${i}]`, undefined, -10, 10) }; });
  if (list.length !== n) bad(path, "no coincide con la rejilla");
  return list;
}

function readSubpaths(raw: unknown, path: string): Subpath[] {
  let nodes = 0;
  return (raw === undefined ? [] : arr(raw, path, 100_000)).map((s, j) => {
    const sp = rec(s, `${path}[${j}]`);
    const list = arr(sp.nodes, `${path}[${j}].nodes`, LIMITS.subpathNodes);
    nodes += list.length;
    if (nodes > LIMITS.subpathNodes) throw new InvalidFileError("El proyecto supera el límite razonable de nodos vectoriales.", "too-large");
    return { closed: bool(sp, "closed", `${path}[${j}]`, false), nodes: list.map((a, k) => readAnchor(a, `${path}[${j}].nodes[${k}]`)) };
  });
}

function readEnvelope(raw: unknown, path: string): Envelope {
  const e = rec(raw, path), w = rec(e.warp, `${path}.warp`), b = rec(e.box, `${path}.box`);
  let warp: Envelope["warp"];
  if (w.type === "mesh") {
    const cols = Math.round(num(w, "cols", `${path}.warp`, 3, 1, GRID_MAX)), rows = Math.round(num(w, "rows", `${path}.warp`, 3, 1, GRID_MAX));
    warp = { type: "mesh", cols, rows, points: readGrid(w.points, `${path}.warp.points`, (cols + 1) * (rows + 1)) };
  } else warp = { type: "preset", preset: oneOf(w, "preset", `${path}.warp`, ENVELOPE_PRESETS.map((p) => p.id), "arc"), bend: num(w, "bend", `${path}.warp`, 0.5, -1, 1), vertical: bool(w, "vertical", `${path}.warp`, false) };
  const m = arr(e.m, `${path}.m`, 6).map((v, i) => (typeof v === "number" && Number.isFinite(v) ? v : bad(`${path}.m[${i}]`, "no es un número válido")));
  if (m.length !== 6) bad(`${path}.m`, "no es una matriz");
  return { id: str(e, "id", path, undefined, 200), source: readSubpaths(e.source, `${path}.source`), warp, m: m as Envelope["m"],
    box: { x: num(b, "x", `${path}.box`), y: num(b, "y", `${path}.box`), width: num(b, "width", `${path}.box`, undefined, 0), height: num(b, "height", `${path}.box`, undefined, 0) } };
}

function readPaint(raw: unknown, path: string): Paint | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === "string") return raw.length <= 200 ? raw : bad(path, "no es un color válido");
  const o = rec(raw, path);
  if (o.type === "pattern") {
    return {
      type: "pattern", kind: oneOf(o, "kind", path, PATTERN_KINDS, "dots"), fg: str(o, "fg", path, "#000000", 200),
      bg: o.bg === null || o.bg === undefined ? null : str(o, "bg", path, "#ffffff", 200), size: num(o, "size", path, 24, 2, 2000), angle: num(o, "angle", path, 0, -1e5, 1e5),
    };
  }
  if (o.type === "mesh") {
    const cols = Math.round(num(o, "cols", path, 2, 1, GRID_MAX)), rows = Math.round(num(o, "rows", path, 2, 1, GRID_MAX)), n = (cols + 1) * (rows + 1);
    const colors = arr(o.colors, `${path}.colors`, n).map((c, i) => (typeof c === "string" && c.length <= 200 ? c : bad(`${path}.colors[${i}]`, "no es un color")));
    if (colors.length !== n) bad(`${path}.colors`, "no coincide con la rejilla");
    return { type: "mesh", cols, rows, colors, points: readGrid(o.points, `${path}.points`, n) };
  }
  const stops = arr(o.stops, `${path}.stops`, 64).map((s, i) => {
    const so = rec(s, `${path}.stops[${i}]`);
    return { offset: num(so, "offset", `${path}.stops[${i}]`, undefined, 0, 1), color: str(so, "color", `${path}.stops[${i}]`, undefined, 200) };
  });
  if (!stops.length) bad(path, "no tiene paradas de color");
  const g: Gradient = { type: oneOf(o, "type", path, ["linear", "radial", "conic"] as const, "linear"), angle: num(o, "angle", path, 0, -1e5, 1e5), stops, ...(o.scale === undefined ? {} : { scale: num(o, "scale", path, 1, GRADIENT_SCALE.min, GRADIENT_SCALE.max) }) };
  return g;
}

function readMask(raw: unknown, path: string, assetIds: ReadonlySet<string>): LayerMask {
  const m = rec(raw, path);
  const assetId = str(m, "assetId", path, undefined, 200);
  if (!assetIds.has(assetId)) throw new InvalidFileError("Falta la imagen de una máscara de capa. El archivo está incompleto o dañado.", "missing-asset");
  return {
    assetId, x: num(m, "x", path, 0, -1e6, 1e6), y: num(m, "y", path, 0, -1e6, 1e6),
    width: num(m, "width", path, undefined, 1, LIMITS.imageSide * 4), height: num(m, "height", path, undefined, 1, LIMITS.imageSide * 4),
    outside: m.outside === 255 ? 255 : 0, enabled: bool(m, "enabled", path, true),
  };
}

const color = (o: Rec, k: string, path: string, def: string): string => {
  const v = o[k];
  return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : v === undefined ? def : bad(`${path}.${k}`, "no es un color");
};
function readFx(raw: unknown, path: string): LayerFx | undefined {
  const f = rec(raw, path); const out: LayerFx = {};
  if (f.shadow !== undefined) { const o = rec(f.shadow, `${path}.shadow`); out.shadow = { enabled: bool(o, "enabled", path, true), color: color(o, "color", path, "#000000"), opacity: num(o, "opacity", path, 0.5, 0, 1), dx: num(o, "dx", path, 0, -2000, 2000), dy: num(o, "dy", path, 0, -2000, 2000), blur: num(o, "blur", path, 0, 0, 500) }; }
  if (f.glow !== undefined) { const o = rec(f.glow, `${path}.glow`); out.glow = { enabled: bool(o, "enabled", path, true), color: color(o, "color", path, "#ffd24a"), opacity: num(o, "opacity", path, 0.8, 0, 1), size: num(o, "size", path, 16, 0, 500) }; }
  if (f.stroke !== undefined) { const o = rec(f.stroke, `${path}.stroke`); out.stroke = { enabled: bool(o, "enabled", path, true), color: color(o, "color", path, "#ffffff"), opacity: num(o, "opacity", path, 1, 0, 1), width: num(o, "width", path, 4, 0, 200), position: o.position === "inside" ? "inside" : "outside" }; }
  if (f.overlays !== undefined) {
    const list = arr(f.overlays, `${path}.overlays`, MAX_OVERLAYS).map((raw, i) => {
      const at = `${path}.overlays[${i}]`; const o = rec(raw, at);
      const paint = readPaint(o.paint, `${at}.paint`);
      if (!paint || (typeof paint !== "string" && (paint.type === "pattern" || paint.type === "mesh"))) bad(`${at}.paint`, "debe ser un color o un degradado");
      return { id: str(o, "id", at, undefined, 200), enabled: bool(o, "enabled", at, true), opacity: num(o, "opacity", at, 1, 0, 1), paint: paint as string | Gradient };
    });
    if (list.length) out.overlays = list;
  }
  return Object.keys(out).length ? out : undefined;
}

function readRuns(raw: unknown, path: string): TextRun[] {
  return arr(raw, path, MAX_RUNS).map((item, i) => {
    const at = `${path}[${i}]`; const r = rec(item, at);
    return {
      start: num(r, "start", at, 0, 0, LIMITS.textLength), end: num(r, "end", at, 0, 0, LIMITS.textLength),
      ...(r.color === undefined ? {} : { color: str(r, "color", at, "#111111", 200) }),
      ...(r.bold === undefined ? {} : { bold: bool(r, "bold", at, false) }),
      ...(r.italic === undefined ? {} : { italic: bool(r, "italic", at, false) }),
      ...(r.underline === undefined ? {} : { underline: bool(r, "underline", at, false) }),
      ...(r.fontFamily === undefined ? {} : { fontFamily: str(r, "fontFamily", at, "Inter, system-ui, sans-serif", 500) }),
      ...(r.fontSize === undefined ? {} : { fontSize: num(r, "fontSize", at, 64, 1, 20000) }),
      ...(r.letterSpacing === undefined ? {} : { letterSpacing: num(r, "letterSpacing", at, 0, -200, 1000) }),
      ...sanitizeTypography(r, [...CHAR_KEYS, ...PARAGRAPH_FORMAT_KEYS]),
    };
  });
}

function readWidths(raw: unknown, path: string): { widths?: WidthPoint[] } {
  const widths = normalizeWidths(arr(raw, path, MAX_WIDTH_POINTS).map((item, i) => {
    const at = `${path}[${i}]`; const r = rec(item, at);
    return { t: num(r, "t", at, 0, 0, 1), l: num(r, "l", at, 1, 0, MAX_WIDTH_FACTOR), r: num(r, "r", at, 1, 0, MAX_WIDTH_FACTOR) };
  }));
  return widths ? { widths } : {};
}

const BRUSH_SHAPES = ["circle", "square", "diamond", "star", "leaf", "arrow"] as const;
function readBrush(b: Rec, path: string): PathBrush {
  return {
    shape: oneOf(b, "shape", path, BRUSH_SHAPES, "circle"), size: num(b, "size", path, 8, 0.1, 2000), spacing: num(b, "spacing", path, 100, 1, 1000),
    scatter: num(b, "scatter", path, 0, 0, 2000), sizeJitter: num(b, "sizeJitter", path, 0, 0, 100), rotateJitter: num(b, "rotateJitter", path, 0, 0, 180),
    follow: bool(b, "follow", path, true), taper: oneOf(b, "taper", path, ["none", "end", "both"] as const, "none"), seed: num(b, "seed", path, 1, 0, 1e9),
  };
}

/** Metadatos de catálogo: solo valores conocidos y acotados. */
function sanitizeMeta(m: Rec): PhotoMeta | undefined {
  const out: PhotoMeta = {};
  if (typeof m.rating === "number" && m.rating >= 1 && m.rating <= 5) out.rating = Math.round(m.rating);
  if (m.flag === "pick" || m.flag === "reject") out.flag = m.flag;
  if (typeof m.label === "string" && (CATALOG_LABELS as { id: string }[]).some((c) => c.id === m.label)) out.label = m.label as PhotoMeta["label"];
  if (Array.isArray(m.tags)) { const t = m.tags.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 60).slice(0, 24); if (t.length) out.tags = t; }
  return Object.keys(out).length ? out : undefined;
}

function readLayer(raw: unknown, i: number, assetIds: ReadonlySet<string>): Layer {
  const path = `layers[${i}]`;
  const l = rec(raw, path);
  const kind = l.kind;
  const base = {
    id: str(l, "id", path, undefined, 200), name: str(l, "name", path, "Capa", 1000),
    visible: bool(l, "visible", path, true), locked: bool(l, "locked", path, false),
    opacity: Math.min(1, Math.max(0, num(l, "opacity", path, 1))),
    blendMode: (typeof l.blendMode === "string" && (BLEND_MODES as string[]).includes(l.blendMode) ? l.blendMode : "normal") as BlendMode,
    x: num(l, "x", path, 0), y: num(l, "y", path, 0),
    ...(typeof l.groupId === "string" ? { groupId: l.groupId } : l.groupId === null ? { groupId: null } : {}),
    ...(l.mask !== undefined && l.mask !== null ? { mask: readMask(l.mask, `${path}.mask`, assetIds) } : {}),
    ...(l.clip === true ? { clip: true } : {}),
    ...(l.alphaLock === true ? { alphaLock: true } : {}),
    ...(l.reference === true ? { reference: true } : {}),
    ...(l.fx !== undefined && l.fx !== null && readFx(l.fx, `${path}.fx`) ? { fx: readFx(l.fx, `${path}.fx`) } : {}),
  };
  switch (kind) {
    case "raster": {
      const assetId = strOrNull(l, "assetId", path, null);
      if (assetId !== null && !assetIds.has(assetId))
        throw new InvalidFileError(`Falta una imagen del proyecto (capa «${base.name}»). El archivo está incompleto o dañado.`, "missing-asset");
      const width = num(l, "width", path, undefined, 1, LIMITS.imageSide), height = num(l, "height", path, undefined, 1, LIMITS.imageSide);
      const layer: Layer = { ...base, kind: "raster", assetId, width, height };
      if (l.adjustments !== undefined && l.adjustments !== null) {
        const adj = normalizeAdjustments(rec(l.adjustments, `${path}.adjustments`));
        if (!isNeutral(adj)) layer.adjustments = adj;
      }
      if (assetId !== null) { const lo = sanitizeLocals(l.local); if (lo) layer.local = lo; }
      if (l.adjustsBelow === true && assetId === null) layer.adjustsBelow = true;
      if (l.smart === true && assetId !== null) layer.smart = true;
      if (layer.smart && isRec(l.link) && typeof l.link.path === "string" && l.link.path && l.link.path.length <= 4096) {
        layer.link = { path: l.link.path, mtime: num(l.link, "mtime", `${path}.link`, 0, 0, 1e18), size: num(l.link, "size", `${path}.link`, 0, 0, 1e15) };
      }
      if (l.rotation !== undefined && assetId !== null) { const r = num(l, "rotation", path, 0, -3600, 3600); if (r % 360 !== 0) layer.rotation = r; }
      if (assetId !== null && isRec(l.meta)) { const m = sanitizeMeta(l.meta); if (m) layer.meta = m; }
      return layer;
    }
    case "text":
      return { ...base, kind: "text", text: str(l, "text", path, "", LIMITS.textLength), fontFamily: str(l, "fontFamily", path, "Inter, system-ui, sans-serif", 500),
        fontSize: num(l, "fontSize", path, 64, 1, 20000), bold: bool(l, "bold", path, false), italic: bool(l, "italic", path, false),
        color: str(l, "color", path, "#111111", 200), align: oneOf(l, "align", path, ["left", "center", "right"] as const, "left"),
        ...(l.lineHeight !== undefined ? { lineHeight: num(l, "lineHeight", path, 1.2, 0.5, 10) } : {}),
        ...(l.letterSpacing !== undefined ? { letterSpacing: num(l, "letterSpacing", path, 0, -200, 1000) } : {}),
        ...(l.underline === true ? { underline: true } : {}),
        ...(l.boxWidth !== undefined ? { boxWidth: num(l, "boxWidth", path, 100, 1, 100000) } : {}),
        ...(l.boxHeight !== undefined ? { boxHeight: num(l, "boxHeight", path, 100, 1, 100000) } : {}),
        ...(typeof l.nextFrame === "string" && l.nextFrame ? { nextFrame: str(l, "nextFrame", path, "", 200) } : {}),
        ...(typeof l.styleId === "string" && l.styleId ? { styleId: str(l, "styleId", path, "", 200) } : {}),
        ...(l.runs === undefined ? {} : { runs: readRuns(l.runs, `${path}.runs`) }),
        ...(sanitizeTextWarp(l.warp) ? { warp: sanitizeTextWarp(l.warp) } : {}),
        ...sanitizeTypography(l),
        ...(typeof l.pathId === "string" && l.pathId ? { pathId: str(l, "pathId", path, "", 200) } : {}),
        ...(l.pathOffset !== undefined ? { pathOffset: num(l, "pathOffset", path, 0, 0, 100) } : {}),
        ...(l.rotation !== undefined ? { rotation: num(l, "rotation", path, 0, -3600, 3600) } : {}) };
    case "shape":
      return { ...base, kind: "shape", shape: oneOf(l, "shape", path, ["rect", "ellipse", "line"] as const, "rect"),
        width: num(l, "width", path, 0, -1e6, 1e6), height: num(l, "height", path, 0, -1e6, 1e6),
        fill: strOrNull(l, "fill", path, null), stroke: strOrNull(l, "stroke", path, null),
        strokeWidth: num(l, "strokeWidth", path, 0, 0, 1e5), radius: num(l, "radius", path, 0, 0, 1e6) };
    case "path": {
      const subpaths = readSubpaths(l.subpaths, `${path}.subpaths`);
      const dash = (l.dash === undefined ? [] : arr(l.dash, `${path}.dash`, 64)).map((n, j) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : bad(`${path}.dash[${j}]`, "no es un número válido")));
      return { ...base, kind: "path", subpaths, fill: readPaint(l.fill, `${path}.fill`), stroke: readPaint(l.stroke, `${path}.stroke`),
        strokeWidth: num(l, "strokeWidth", path, 0, 0, 1e5), dash,
        cap: oneOf(l, "cap", path, ["butt", "round", "square"] as const, "butt"), join: oneOf(l, "join", path, ["miter", "round", "bevel"] as const, "miter"),
        miterLimit: num(l, "miterLimit", path, 4, 0, 1000), fillRule: oneOf(l, "fillRule", path, ["nonzero", "evenodd"] as const, "nonzero"),
        ...(l.widths !== undefined && l.widths !== null ? readWidths(l.widths, `${path}.widths`) : {}),
        ...(isRec(l.brush) ? { brush: readBrush(l.brush, `${path}.brush`) } : {}),
        ...(isRec(l.envelope) ? { envelope: readEnvelope(l.envelope, `${path}.envelope`) } : {}),
        ...(sanitizeGenerator(l.generator) ? { generator: sanitizeGenerator(l.generator) } : {}),
        ...(isRec(l.live) ? { live: { sources: arr(l.live.sources, `${path}.live.sources`, 500).map((x) => (typeof x === "string" && x.length <= 200 ? x : bad(`${path}.live.sources`, "no es válido"))), seed: { x: num(rec(l.live.seed, `${path}.live.seed`), "x", `${path}.live.seed`), y: num(rec(l.live.seed, `${path}.live.seed`), "y", `${path}.live.seed`) }, sig: str(l.live, "sig", `${path}.live`, "", 200) } } : {}),
        ...(isRec(l.symbol) && typeof l.symbol.id === "string" && l.symbol.id && l.symbol.id.length <= 200 ? { symbol: { id: l.symbol.id, w: num(l.symbol, "w", `${path}.symbol`, 0, 0, 1e7), h: num(l.symbol, "h", `${path}.symbol`, 0, 0, 1e7) } } : {}) };
    }
    default:
      return bad(`${path}.kind`, `tiene un tipo de capa desconocido (${String(kind)})`);
  }
}

/** Metadatos de un asset ya con su `src` (data URL) resuelto. */
function readAsset(id: string, raw: unknown): Asset {
  const path = `assets.${id}`;
  const a = rec(raw, path);
  const mime = str(a, "mime", path, undefined, 100);
  if (!isImageMime(mime)) bad(`${path}.mime`, `no es una imagen compatible (${mime})`);
  const src = str(a, "src", path, undefined, Number.MAX_SAFE_INTEGER);
  if (!src.startsWith("data:image/")) bad(`${path}.src`, "no contiene una imagen");
  const width = num(a, "width", path, undefined, 1, LIMITS.imageSide), height = num(a, "height", path, undefined, 1, LIMITS.imageSide);
  if (!sizeOk(width, height, LIMITS.imageSide, LIMITS.imageArea)) throw new InvalidFileError(`La imagen «${id}» es demasiado grande (${width}×${height}).`, "too-large");
  return { id, mime, src, width, height };
}

const MEDIA_KINDS: readonly MediaKind[] = ["video", "audio", "image"];
function readMedia(raw: unknown): Record<string, MediaItem> {
  if (raw === undefined || raw === null) return {};
  const o = rec(raw, "timeline.media");
  const ids = Object.keys(o);
  if (ids.length > LIMITS.media) throw new InvalidFileError("El proyecto supera el límite razonable de medios.", "too-large");
  const out: Record<string, MediaItem> = {};
  for (const id of ids) {
    const path = `timeline.media.${id}`; const m = rec(o[id], path);
    const item: MediaItem = {
      id, kind: oneOf(m, "kind", path, MEDIA_KINDS, "video"), name: str(m, "name", path, "Medio", 1000), mime: str(m, "mime", path, "application/octet-stream", 100),
      duration: num(m, "duration", path, 0, 0, 1e7), width: num(m, "width", path, 0, 0, LIMITS.imageSide), height: num(m, "height", path, 0, 0, LIMITS.imageSide),
      hasAudio: bool(m, "hasAudio", path, false), size: num(m, "size", path, 0, 0, Number.MAX_SAFE_INTEGER),
    };
    if (typeof m.thumb === "string" && m.thumb.startsWith("data:image/")) item.thumb = m.thumb;
    out[id] = item;
  }
  return out;
}

/** Comprueba la forma de pistas y clips antes de normalizarlas (los normalizadores son permisivos). */
function checkTracks(raw: unknown, path: string) {
  if (raw === undefined || raw === null) return;
  const tracks = arr(raw, path, LIMITS.tracks);
  let clips = 0;
  tracks.forEach((t, i) => {
    const to = rec(t, `${path}[${i}]`);
    if (to.id !== undefined) str(to, "id", `${path}[${i}]`, undefined, 200);
    for (const k of ["volume", "pan"]) if (to[k] !== undefined) num(to, k, `${path}[${i}]`, 0);
    if (to.clips === undefined) return;
    arr(to.clips, `${path}[${i}].clips`, LIMITS.clipsTotal).forEach((c, j) => {
      clips++;
      const p = `${path}[${i}].clips[${j}]`; const co = rec(c, p);
      if (clips > LIMITS.clipsTotal) throw new InvalidFileError("El proyecto supera el límite razonable de clips.", "too-large");
      for (const k of ["start", "duration", "in", "volume", "speed", "fadeIn", "fadeOut", "opacity", "x", "y", "scale", "rotation"]) if (co[k] !== undefined) num(co, k, p, 0);
      if (co.id !== undefined) str(co, "id", p, undefined, 200);
      if (co.mediaId !== undefined && co.mediaId !== null) str(co, "mediaId", p, undefined, 200);
      if (co.kind !== undefined) oneOf(co, "kind", p, ["media", "title", "sequence", "adjust"] as const, "media");
      if (co.sequenceId !== undefined) str(co, "sequenceId", p, undefined, 200);
    });
  });
}

/** Migra a la línea de tiempo v3+ (reloj, medios, pistas y composiciones en `timeline`). */
function readTimeline(d: Rec, version: number): Timeline {
  const legacy = version < 3;
  const video = isRec(d.video) ? d.video : undefined;
  const tl = isRec(d.timeline) ? d.timeline : undefined;
  const fpsOf = (n: unknown) => (typeof n === "number" && n >= 1 && n <= 240 ? n : null);
  const fps = (legacy ? fpsOf(video?.fps) : null) ?? fpsOf(tl?.fps) ?? 30;
  const media = readMedia(legacy ? (tl?.media ?? video?.media) : tl?.media);
  const rawTracks = legacy ? video?.tracks : tl?.tracks;
  checkTracks(rawTracks, "timeline.tracks");
  const tracks: VTrack[] = normalizeTracks({ tracks: rawTracks }, fps, media);
  const sequences: Record<string, VSequence> = {};
  if (isRec(tl?.sequences)) {
    const entries = Object.entries(tl.sequences);
    if (entries.length > 200) throw new InvalidFileError("El proyecto supera el límite razonable de secuencias.", "too-large");
    for (const [id, raw] of entries) {
      const s = rec(raw, `timeline.sequences.${id}`);
      checkTracks(s.tracks, `timeline.sequences.${id}.tracks`);
      sequences[id] = { id, name: str(s, "name", `timeline.sequences.${id}`, "Secuencia", 200), tracks: normalizeTracks({ tracks: s.tracks }, fps, media) };
    }
  }
  const seqPath = Array.isArray(tl?.seqPath) ? tl.seqPath.filter((x): x is string => typeof x === "string" && !!sequences[x]).slice(0, 8) : [];
  const rawMotion = legacy ? d.motion : { comps: tl?.comps, activeId: tl?.activeComp };
  if (isRec(rawMotion) && rawMotion.comps !== undefined) arr(rawMotion.comps, "timeline.comps", LIMITS.comps);
  const motion = sanitizeMotion(rawMotion);
  const comps = motion?.comps ?? [newComposition("Composición 1", fps)];
  const luts: Record<string, LutItem> = {};
  if (isRec(tl?.luts)) {
    for (const [id, raw] of Object.entries(tl.luts).slice(0, MAX_LUTS)) { const l = sanitizeLut(raw); if (l) luts[id.slice(0, 100)] = l; }
  }
  const markers = sanitizeMarkers(tl?.markers);
  const duckDb = typeof tl?.duckDb === "number" && tl.duckDb > 0 ? Math.min(tl.duckDb, 40) : undefined;
  const master = cleanMaster(tl?.master);
  return { fps, media, tracks, comps, activeComp: motion?.activeId ?? comps[0].id, ...(Object.keys(luts).length ? { luts } : {}), ...(markers ? { markers } : {}), ...(duckDb ? { duckDb } : {}), ...(master ? { master } : {}), ...(Object.keys(sequences).length ? { sequences } : {}), ...(seqPath.length ? { seqPath } : {}) };
}

/**
 * Valida y normaliza el cuerpo de un documento (cualquier versión conocida). `assets` debe traer ya `src`.
 * Lanza `InvalidFileError` con un mensaje claro si algo no cuadra; nunca devuelve datos sin validar.
 */
export function validateDocument(raw: unknown, version: number): StudioDocument {
  assertSane(raw);
  const d = rec(raw, "documento");
  const width = num(d, "width", "documento", undefined, 1, LIMITS.docSide), height = num(d, "height", "documento", undefined, 1, LIMITS.docSide);
  if (!sizeOk(width, height, LIMITS.docSide, LIMITS.docArea)) throw new InvalidFileError(`El lienzo es demasiado grande (${width}×${height}).`, "too-large");

  const rawAssets = d.assets === undefined ? {} : rec(d.assets, "assets");
  const assetKeys = Object.keys(rawAssets);
  if (assetKeys.length > LIMITS.assets) throw new InvalidFileError("El proyecto supera el límite razonable de imágenes.", "too-large");
  const assets: Record<string, Asset> = {};
  for (const id of assetKeys) assets[id] = readAsset(id, rawAssets[id]);

  const assetIds = new Set(assetKeys);
  const layers = arr(d.layers, "layers", LIMITS.layers).map((l, i) => readLayer(l, i, assetIds));
  const seen = new Set<string>();
  for (const l of layers) { if (seen.has(l.id)) bad("layers", `tiene dos capas con el mismo id (${l.id})`); seen.add(l.id); }

  const artboards: Artboard[] = (d.artboards === undefined ? [] : arr(d.artboards, "artboards", LIMITS.artboards)).map((a, i) => {
    const p = `artboards[${i}]`; const o = rec(a, p);
    return { id: str(o, "id", p, undefined, 200), name: str(o, "name", p, "Mesa", 1000), x: num(o, "x", p, 0), y: num(o, "y", p, 0),
      width: num(o, "width", p, undefined, 1, LIMITS.docSide), height: num(o, "height", p, undefined, 1, LIMITS.docSide) };
  });

  const timeline = readTimeline(d, version);
  const now = Date.now();
  const doc: StudioDocument = {
    id: typeof d.id === "string" && d.id && d.id.length <= 200 ? d.id : uid("doc"),
    name: str(d, "name", "documento", "Sin título", 500), width, height,
    background: strOrNull(d, "background", "documento", null), layers, artboards, assets, timeline,
    createdAt: num(d, "createdAt", "documento", now, 0, 1e15), updatedAt: num(d, "updatedAt", "documento", now, 0, 1e15),
  };
  const board = sanitizeBoard(d.board);
  if (board?.items.length) doc.board = board;
  if (d.guides !== undefined && d.guides !== null) {
    const guides = arr(d.guides, "guides", 200).flatMap((g) => {
      if (!isRec(g) || (g.axis !== "x" && g.axis !== "y") || typeof g.pos !== "number" || !Number.isFinite(g.pos) || typeof g.id !== "string" || !g.id || g.id.length > 200) return [];
      return [{ id: g.id, axis: g.axis, pos: Math.min(Math.max(Math.round(g.pos), -100000), 100000) } as const];
    });
    if (guides.length) doc.guides = guides.map((g) => ({ ...g }));
  }
  if (d.groups !== undefined && d.groups !== null) {
    const used = new Set(layers.map((l) => l.groupId).filter((g): g is string => typeof g === "string"));
    const groups = arr(d.groups, "groups", 500).flatMap((g) => {
      if (!isRec(g) || typeof g.id !== "string" || !g.id || g.id.length > 200 || !used.has(g.id)) return [];
      const out: LayerGroup = { id: g.id, name: typeof g.name === "string" && g.name ? g.name.slice(0, 200) : "Grupo" };
      if (g.collapsed === true) out.collapsed = true;
      if (g.visible === false) out.visible = false;
      if (typeof g.opacity === "number" && Number.isFinite(g.opacity) && g.opacity < 1) out.opacity = Math.min(Math.max(g.opacity, 0), 1);
      if (typeof g.blendMode === "string" && g.blendMode !== "normal" && (BLEND_MODES as string[]).includes(g.blendMode)) out.blendMode = g.blendMode as BlendMode;
      return [out];
    });
    if (groups.length) doc.groups = groups;
  }
  if (d.channels !== undefined && d.channels !== null) {
    const ch = arr(d.channels, "channels", 100).flatMap((c) => {
      if (!isRec(c) || typeof c.id !== "string" || !c.id || c.id.length > 200 || typeof c.assetId !== "string" || !assets[c.assetId]) return [];
      const n = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(Math.max(Math.round(v), lo), hi) : null);
      const x = n(c.x, -100000, 100000), y = n(c.y, -100000, 100000), w = n(c.width, 1, 100000), h = n(c.height, 1, 100000), dw = n(c.docWidth, 1, 100000), dh = n(c.docHeight, 1, 100000);
      if (x === null || y === null || w === null || h === null || dw === null || dh === null) return [];
      return [{ id: c.id, name: typeof c.name === "string" && c.name ? c.name.slice(0, 200) : "Selección", assetId: c.assetId, x, y, width: w, height: h, docWidth: dw, docHeight: dh }];
    });
    if (ch.length) doc.channels = ch;
  }
  if (Array.isArray(d.charStyles)) {
    const list = d.charStyles.slice(0, 200).flatMap((raw) => {
      const c = raw as Record<string, unknown> | null;
      if (!c || typeof c.id !== "string" || typeof c.name !== "string") return [];
      const run = sanitizeRuns([{ ...(c.style as object), start: 0, end: 1 }])?.[0];
      if (!run) return [];
      const { start: _s, end: _e, ...style } = run;
      return [{ id: c.id.slice(0, 100), name: c.name.slice(0, 120) || "Estilo", style }];
    });
    if (list.length) doc.charStyles = list;
  }
  if (d.symbols !== undefined && d.symbols !== null) {
    const list = arr(d.symbols, "symbols", 500).flatMap((sy, i) => {
      if (!isRec(sy) || typeof sy.id !== "string" || !sy.id || sy.id.length > 200) return [];
      const layers = arr(sy.layers ?? [], `symbols[${i}].layers`, 2000).map((l, j) => readLayer(l, j, new Set())).filter((l): l is PathLayer => l.kind === "path");
      if (!layers.length) return [];
      return [{ id: sy.id, name: typeof sy.name === "string" && sy.name ? sy.name.slice(0, 200) : "Símbolo", width: num(sy, "width", `symbols[${i}]`, 0, 0, 1e7), height: num(sy, "height", `symbols[${i}]`, 0, 0, 1e7), layers }];
    });
    if (list.length) doc.symbols = list;
  }
  if (d.colorMode === "cmyk") doc.colorMode = "cmyk";
  const print = normalizePrint(d.print);
  if (print) doc.print = print;
  const voice = normalizeVoiceData(d.voice);
  if (voice) doc.voice = voice;
  const setup = normalizeSetup(d.setup);
  if (setup) doc.setup = setup;
  const review = sanitizeReview(d.review);
  if (review) doc.review = review;
  const info = sanitizeInfo(d.info);
  if (info) doc.info = info;
  for (const slice of SPACE_SLICES) {
    const s = d[slice.key];
    if (s === undefined || s === null) continue;
    const so = rec(s, slice.key);
    if (isRec(so.nodes) && Object.keys(so.nodes).length > LIMITS.uiNodes) throw new InvalidFileError("El diseño de interfaz supera el límite razonable de elementos.", "too-large");
    (doc as unknown as Rec)[slice.key] = slice.normalize(so, doc);
  }
  return doc;
}
