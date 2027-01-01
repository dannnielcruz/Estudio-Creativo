// Importar Lottie (ADR 0137): un JSON o .lottie ajeno se traduce a capas editables y fotogramas clave.
// El archivo no es de fiar: solo se leen datos (las expresiones no se ejecutan), no se descarga nada y todo tiene límites.
import { unzipSync } from "fflate";
import { uid } from "./ids";
import { applyEase, LINEAR, type Ease, type Keyframe } from "./keyframes";
import { PROPS, withComp, type LayerAnim, type LayerMatte, type PropId } from "./motion";
import { BLEND_MODES, type Anchor, type Asset, type Layer, type LineCap, type LineJoin, type Paint, type PathLayer, type StudioDocument, type Subpath, type TextLayer } from "./types";
import type { Box } from "./path";
import { normalizeFps } from "./timebase";
import { boxOfLayer } from "./vector";

export interface LottieImport {
  name: string;
  width: number; height: number; fps: number; duration: number;
  /** De abajo hacia arriba, como `doc.layers`. */
  layers: Layer[];
  anims: Record<string, LayerAnim>;
  assets: Record<string, Asset>;
  warnings: string[];
}
export interface LottieImportOptions {
  /** La caja con la que la app mide las capas (el texto depende de la tipografía). */
  box?: (l: Layer) => Box;
}

export const LOTTIE_MAX_BYTES = 30 * 1024 * 1024;
const MAX_LAYERS = 500, MAX_KEYS = 3000, MAX_NODES = 4000, MAX_DEPTH = 8, MAX_ITEMS = 20000, MAX_ASSET = 16 * 1024 * 1024;

// ---------- Lectura segura ----------

type Obj = Record<string, any>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-1e6, Math.min(1e6, v)) : d);
const str = (v: unknown, d = "") => (typeof v === "string" && v ? v.slice(0, 120) : d);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Lee el archivo: JSON de Lottie o paquete .lottie (zip). */
export function readLottieFile(bytes: Uint8Array): unknown {
  if (bytes.length > LOTTIE_MAX_BYTES) throw new Error("El archivo es demasiado grande.");
  const dec = new TextDecoder();
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return JSON.parse(dec.decode(bytes));
  let total = 0, count = 0;
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (!/^(manifest\.json|animations\/[^/]+\.json|a\/[^/]+\.json|images\/[^/]+|i\/[^/]+)$/i.test(f.name)) return false;
      total += f.originalSize; count++;
      if (total > LOTTIE_MAX_BYTES * 2 || count > 300) throw new Error("El paquete es demasiado grande.");
      return true;
    },
  });
  const name = Object.keys(files).filter((n) => /^(animations|a)\//i.test(n)).sort()[0];
  if (!name) throw new Error("El paquete no trae ninguna animación.");
  const json = JSON.parse(dec.decode(files[name]));
  for (const a of arr(obj(json).assets)) {
    const p = str(obj(a).p);
    const hit = p && (files[`images/${p}`] ?? files[`i/${p}`]);
    const ext = /\.(png|jpe?g|webp|gif)$/i.exec(p)?.[1]?.toLowerCase();
    if (!hit || !ext) continue;
    let bin = "";
    for (let i = 0; i < hit.length; i += 0x8000) bin += String.fromCharCode(...hit.subarray(i, i + 0x8000));
    a.p = `data:image/${ext.replace("jpg", "jpeg")};base64,${btoa(bin)}`;
    a.u = ""; a.e = 1;
  }
  return json;
}

// ---------- Propiedades animadas ----------

interface Key { t: number; v: number[]; hold: boolean; o?: Obj; i?: Obj; spatial?: { to: number[]; ti: number[] } }
/** Una propiedad de Lottie: valor fijo o fotogramas (en fotogramas de su composición). */
interface Chan { value: number[]; keys?: Key[] }

const vec = (v: unknown, def: number[]) => (Array.isArray(v) ? v.slice(0, 64).map((x, i) => num(x, def[i] ?? 0)) : typeof v === "number" ? [num(v)] : def);

const bez = (a: number[], b: number[], c: number[], d: number[], u: number) =>
  a.map((_, i) => (1 - u) ** 3 * a[i]! + 3 * (1 - u) ** 2 * u * b[i]! + 3 * (1 - u) * u * u * c[i]! + u ** 3 * d[i]!);

/** El suavizado de un tramo para la dimensión `d`. */
function easeOf(k: Key, d: number): Ease {
  if (k.hold) return "hold";
  if (!k.o || !k.i) return LINEAR;
  const at = (v: unknown, def: number) => (Array.isArray(v) ? num(v[d] ?? v[0], def) : num(v, def));
  return [clamp(at(k.o.x, 0), 0, 1), at(k.o.y, 0), clamp(at(k.i.x, 1), 0, 1), at(k.i.y, 1)];
}

function valueAt(c: Chan, frame: number, d: number): number {
  const ks = c.keys;
  if (!ks) return c.value[d] ?? 0;
  if (frame <= ks[0]!.t) return ks[0]!.v[d] ?? 0;
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i]!, b = ks[i + 1]!;
    if (frame >= b.t) continue;
    if (a.hold || b.t <= a.t) return a.v[d] ?? 0;
    const u = applyEase(easeOf(a, d), (frame - a.t) / (b.t - a.t));
    if (a.spatial && d < 2) {
      const p0 = a.v.slice(0, 2), p3 = b.v.slice(0, 2);
      const p1 = p0.map((v, j) => v + (a.spatial!.to[j] ?? 0)), p2 = p3.map((v, j) => v + (a.spatial!.ti[j] ?? 0));
      // La curva se recorre a ritmo constante, como en el reproductor oficial.
      const pts = Array.from({ length: 41 }, (_, s) => bez(p0, p1, p2, p3, s / 40));
      const lens = pts.map((p, s) => (s ? Math.hypot(p[0]! - pts[s - 1]![0]!, p[1]! - pts[s - 1]![1]!) : 0));
      let left = clamp(u, 0, 1) * lens.reduce((x, y) => x + y, 0);
      for (let s = 1; s < pts.length; s++) {
        if (left <= lens[s]! || s === pts.length - 1) return pts[s - 1]![d]! + (pts[s]![d]! - pts[s - 1]![d]!) * (lens[s] ? clamp(left / lens[s]!, 0, 1) : 1);
        left -= lens[s]!;
      }
    }
    return (a.v[d] ?? 0) + ((b.v[d] ?? 0) - (a.v[d] ?? 0)) * u;
  }
  return ks[ks.length - 1]!.v[d] ?? 0;
}

// ---------- Geometría ----------

const K = 0.5522847498;
const node = (x: number, y: number, inX = 0, inY = 0, outX = 0, outY = 0): Anchor => ({ x, y, inX, inY, outX, outY });

function ellipse(cx: number, cy: number, rx: number, ry: number): Subpath {
  return { closed: true, nodes: [
    node(cx, cy - ry, -rx * K, 0, rx * K, 0), node(cx + rx, cy, 0, -ry * K, 0, ry * K),
    node(cx, cy + ry, rx * K, 0, -rx * K, 0), node(cx - rx, cy, 0, ry * K, 0, -ry * K),
  ] };
}

function roundRect(cx: number, cy: number, w: number, h: number, radius: number): Subpath {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
  const r = clamp(radius, 0, Math.min(Math.abs(w), Math.abs(h)) / 2), k = r * K;
  if (!r) return { closed: true, nodes: [node(x1, y0), node(x1, y1), node(x0, y1), node(x0, y0)] };
  return { closed: true, nodes: [
    node(x1, y0 + r, 0, -k, 0, 0), node(x1, y1 - r, 0, 0, 0, k), node(x1 - r, y1, k, 0, 0, 0), node(x0 + r, y1, 0, 0, -k, 0),
    node(x0, y1 - r, 0, k, 0, 0), node(x0, y0 + r, 0, 0, 0, -k), node(x0 + r, y0, -k, 0, 0, 0), node(x1 - r, y0, 0, 0, k, 0),
  ] };
}

function star(cx: number, cy: number, points: number, outer: number, inner: number | null, rot: number): Subpath {
  const n = clamp(Math.round(points), 3, 100), total = inner === null ? n : n * 2;
  return { closed: true, nodes: Array.from({ length: total }, (_, i) => {
    const r = inner !== null && i % 2 ? inner : outer;
    const a = ((rot - 90) * Math.PI) / 180 + (i * Math.PI * 2) / total;
    return node(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }) };
}

function shapeData(v: unknown): Subpath | null {
  const s = obj(Array.isArray(v) ? v[0] : v);
  const pts = arr(s.v).slice(0, MAX_NODES);
  if (!pts.length) return null;
  return { closed: !!s.c, nodes: pts.map((p, i) => node(num(p?.[0]), num(p?.[1]), num(s.i?.[i]?.[0]), num(s.i?.[i]?.[1]), num(s.o?.[i]?.[0]), num(s.o?.[i]?.[1]))) };
}

type Affine = [number, number, number, number, number, number];
const ID: Affine = [1, 0, 0, 1, 0, 0];
const mul = (a: Affine, b: Affine): Affine => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];
const transformPath = (sp: Subpath, m: Affine): Subpath => ({
  closed: sp.closed,
  nodes: sp.nodes.map((n) => node(
    m[0] * n.x + m[2] * n.y + m[4], m[1] * n.x + m[3] * n.y + m[5],
    m[0] * n.inX + m[2] * n.inY, m[1] * n.inX + m[3] * n.inY, m[0] * n.outX + m[2] * n.outY, m[1] * n.outX + m[3] * n.outY,
  )),
});

const hex = (c: number[]) => {
  const scale = Math.max(...c.slice(0, 3)) > 1.001 ? 1 : 255;
  return "#" + [0, 1, 2].map((i) => Math.round(clamp((c[i] ?? 0) * scale, 0, 255)).toString(16).padStart(2, "0")).join("");
};

// ---------- Importación ----------

/** Cómo pasan los fotogramas de una composición (la raíz o una precomposición) a segundos. */
interface Time { sec: (frame: number) => number; frame: (sec: number) => number; inT: number; outT: number }
/** Opacidad heredada: lo fijo se multiplica y lo animado se guarda para juntarlo al final. */
interface Fade { k: number; anim: { chan: Chan; time: Time }[] }
interface Geo { path: Subpath; node: string | null; trim?: { s: Chan; e: Chan; time: Time } }
interface Draw { geos: Geo[]; fill?: Fill; stroke?: Stroke; fade: Fade }
interface Fill { paint: Paint; color?: { chan: Chan; time: Time }; rule: "nonzero" | "evenodd"; alpha: number }
interface Stroke { paint: Paint; color?: { chan: Chan; time: Time }; width: number; widthScale: number; cap: LineCap; join: LineJoin; dash: number[]; alpha: number }

export function importLottie(data: unknown, opts: LottieImportOptions = {}): LottieImport {
  const root = obj(data);
  if (!Array.isArray(root.layers) || !(num(root.w) > 0) || !(num(root.h) > 0)) throw new Error("No es una animación Lottie.");
  const box = opts.box ?? boxOfLayer;
  const warnings: string[] = [];
  const warn = (s: string) => { if (!warnings.includes(s) && warnings.length < 60) warnings.push(s); };
  const fr = clamp(num(root.fr, 30), 1, 240), fps = normalizeFps(fr, 120);
  if (Math.abs(fps - fr) > 0.01) warn(`Los ${fr} fotogramas por segundo del archivo quedan en ${fps}.`);
  const ip = num(root.ip), op = num(root.op, ip + fr * 5);
  const duration = clamp((op - ip) / fr, 0.1, 600);
  const width = Math.round(clamp(num(root.w), 1, 8192)), height = Math.round(clamp(num(root.h), 1, 8192));

  const layers: Layer[] = []; // de arriba hacia abajo mientras se arma
  const anims: Record<string, LayerAnim> = {};
  const assets: Record<string, Asset> = {};
  const byRef = new Map(arr(root.assets).slice(0, 2000).map((a) => [str(obj(a).id), obj(a)]));
  const fonts = new Map(arr(obj(root.fonts).list).slice(0, 100).map((f) => [str(obj(f).fName), obj(f)]));
  let items = 0;
  const budget = () => { if (++items > MAX_ITEMS || layers.length > MAX_LAYERS) throw new Error("La animación tiene demasiadas capas para importarla."); };

  // ----- Propiedades -----
  const read = (p: unknown, def: number[]): Chan => {
    const o = obj(p);
    if (typeof o.x === "string") warn("El archivo trae expresiones: no se ejecutan (se usa el valor guardado).");
    const k = o.k;
    if (!Array.isArray(k) || !k.length || typeof k[0] !== "object" || k[0] === null || !("t" in k[0])) return { value: vec(k, def) };
    if (k.length > MAX_KEYS) warn("Una propiedad tenía demasiados fotogramas: se recortó.");
    const keys: Key[] = [];
    let prevEnd: unknown;
    for (const raw of k.slice(0, MAX_KEYS)) {
      const r = obj(raw);
      const v = r.s !== undefined ? r.s : prevEnd;
      prevEnd = r.e;
      const to = vec(r.to, []), ti = vec(r.ti, []);
      keys.push({
        t: num(r.t), v: vec(v, keys[keys.length - 1]?.v ?? def), hold: r.h === 1, o: r.o ? obj(r.o) : undefined, i: r.i ? obj(r.i) : undefined,
        ...([...to, ...ti].some((x) => Math.abs(x) > 1e-3) ? { spatial: { to, ti } } : {}),
      });
    }
    keys.sort((a, b) => a.t - b.t);
    return { value: keys[0]!.v, keys };
  };
  const still = (p: unknown, def: number[], what: string) => {
    const c = read(p, def);
    if (c.keys && c.keys.some((k) => k.v.some((v, i) => Math.abs(v - c.keys![0]!.v[i]!) > 1e-3))) warn(what);
    return c.value;
  };

  const animOf = (id: string): LayerAnim => (anims[id] ??= { values: {}, tracks: {}, parentId: null, pathLayerId: null, autoOrient: false, inT: 0, outT: null });
  const limit = (p: PropId, v: number) => Math.round(clamp(v, PROPS[p].min, PROPS[p].max) * 1000) / 1000;
  const keyframe = (t: number, v: number | string, ease: Ease): Keyframe => ({ id: uid("kf"), t: Math.round(t * 1e4) / 1e4, v, ease });

  /**
   * Escribe `prop` a partir de una o varias dimensiones de Lottie. Si solo una está animada se conservan sus
   * fotogramas y suavizados; si hay varias o una trayectoria curva, se escribe fotograma a fotograma.
   */
  const write = (id: string, prop: PropId, parts: { c: Chan; d: number }[], f: (v: number[]) => number, time: Time) => {
    const at = (frame: number) => limit(prop, f(parts.map((p) => valueAt(p.c, frame, p.d))));
    const moving = parts.filter((p) => p.c.keys && p.c.keys.some((k) => Math.abs((k.v[p.d] ?? 0) - (p.c.keys![0]!.v[p.d] ?? 0)) > 1e-4 || k.spatial));
    if (!moving.length) {
      const v = at(parts.find((p) => p.c.keys)?.c.keys![0]!.t ?? 0);
      if (Math.abs(v - Number(PROPS[prop].def)) > 1e-6) animOf(id).values[prop] = v;
      return;
    }
    const only = moving.length === 1 && !(moving[0]!.d < 2 && moving[0]!.c.keys!.some((k) => k.spatial)) ? moving[0]! : null;
    let keys: Keyframe[];
    if (only) keys = only.c.keys!.map((k) => keyframe(time.sec(k.t), at(k.t), easeOf(k, only.d)));
    else {
      const ts = moving.flatMap((p) => p.c.keys!.map((k) => k.t));
      const a = Math.min(...ts), b = Math.min(Math.max(...ts), a + MAX_KEYS);
      keys = [];
      for (let fNo = Math.floor(a); fNo <= Math.ceil(b); fNo++) keys.push(keyframe(time.sec(fNo), at(fNo), LINEAR));
    }
    animOf(id).tracks[prop] = keys;
  };

  /** Posición, ancla, escala y giro de una capa o grupo sobre el nodo `l`. */
  const transform = (l: Layer, ks: Obj, time: Time, name: string) => {
    const b = box(l), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const a = read(ks.a, [0, 0]);
    const p = obj(ks.p);
    const px = p.s ? { c: read(p.x, [0]), d: 0 } : null, py = p.s ? { c: read(p.y, [0]), d: 0 } : null;
    const pos = p.s ? null : read(ks.p, [0, 0]);
    const x = px ?? { c: pos!, d: 0 }, y = py ?? { c: pos!, d: 1 };
    write(l.id, "x", [x, { c: a, d: 0 }], ([v, an]) => v! - an!, time);
    write(l.id, "y", [y, { c: a, d: 1 }], ([v, an]) => v! - an!, time);
    write(l.id, "anchorX", [{ c: a, d: 0 }], ([v]) => v! - cx, time);
    write(l.id, "anchorY", [{ c: a, d: 1 }], ([v]) => v! - cy, time);
    const s = read(ks.s, [100, 100]);
    write(l.id, "scaleX", [{ c: s, d: 0 }], ([v]) => v!, time);
    write(l.id, "scaleY", [{ c: s, d: 1 }], ([v]) => v!, time);
    write(l.id, "rotation", [{ c: read(ks.r ?? ks.rz, [0]), d: 0 }], ([v]) => v!, time);
    if (ks.sk && still(ks.sk, [0], "").some((v) => Math.abs(v) > 0.01)) warn(`“${name}”: la inclinación (skew) no se importa.`);
    if (ks.rx || ks.ry || ks.or) warn(`“${name}”: los giros en 3D no se importan.`);
  };

  const fadeWith = (fade: Fade, p: unknown, time: Time): Fade => {
    if (p === undefined) return fade;
    const c = read(p, [100]);
    return c.keys ? { k: fade.k, anim: [...fade.anim, { chan: c, time }] } : { k: fade.k * clamp((c.value[0] ?? 100) / 100, 0, 1), anim: fade.anim };
  };
  const applyFade = (l: Layer, fade: Fade) => {
    if (!fade.anim.length) { l.opacity = clamp(fade.k, 0, 1); return; }
    const [first, ...rest] = fade.anim;
    l.opacity = 1;
    if (!rest.length) write(l.id, "opacity", [{ c: first!.chan, d: 0 }], ([v]) => v! * fade.k, first!.time);
    else {
      const t = first!.time;
      const frames = fade.anim.flatMap((a) => a.chan.keys!.map((k) => t.frame(a.time.sec(k.t))));
      const keys: Keyframe[] = [];
      for (let f = Math.floor(Math.min(...frames)); f <= Math.min(Math.ceil(Math.max(...frames)), Math.floor(Math.min(...frames)) + MAX_KEYS); f++) {
        const v = fade.anim.reduce((acc, a) => acc * (valueAt(a.chan, a.time.frame(t.sec(f)), 0) / 100), fade.k);
        keys.push(keyframe(t.sec(f), limit("opacity", v * 100), LINEAR));
      }
      animOf(l.id).tracks.opacity = keys;
    }
  };

  const base = { visible: true, locked: false, opacity: 1, blendMode: "normal" as const, x: 0, y: 0 };
  const nullNode = (name: string): Layer => ({ ...base, id: uid("layer"), kind: "raster", name, assetId: null, width: 1, height: 1 });
  const setLife = (id: string, time: Time) => {
    const a = animOf(id);
    a.inT = Math.round(clamp(time.inT, 0, duration) * 1e4) / 1e4;
    a.outT = time.outT >= duration - 1e-6 ? null : Math.round(Math.max(a.inT, time.outT) * 1e4) / 1e4;
  };

  // ----- Capas de formas -----
  const geometry = (it: Obj, time: Time, name: string): Subpath | null => {
    if (it.ty === "sh") {
      const k = obj(it.ks).k;
      if (Array.isArray(k) && k.length && k[0]?.s) {
        if (k.length > 1) warn(`“${name}”: un trazado cambia de forma; se importa su primera forma.`);
        return shapeData(k[0].s);
      }
      return shapeData(k);
    }
    const moving = `“${name}”: una figura cambia de tamaño o lugar por sí sola; queda como al principio.`;
    void time;
    const p = still(it.p, [0, 0], moving);
    if (it.ty === "el") { const s = still(it.s, [0, 0], moving); return ellipse(p[0]!, p[1]!, s[0]! / 2, s[1]! / 2); }
    if (it.ty === "rc") { const s = still(it.s, [0, 0], moving); return roundRect(p[0]!, p[1]!, s[0]!, s[1]!, still(it.r, [0], moving)[0]!); }
    const outer = still(it.or, [0], moving)[0]!;
    if (still(it.os, [0], moving)[0] || (it.sy === 1 && still(it.is, [0], moving)[0])) warn(`“${name}”: las puntas redondeadas de una estrella salen rectas.`);
    return star(p[0]!, p[1]!, still(it.pt, [5], moving)[0]!, outer, it.sy === 1 ? still(it.ir, [outer / 2], moving)[0]! : null, still(it.r, [0], moving)[0]!);
  };

  const paintOf = (it: Obj, time: Time, name: string): { paint: Paint; color?: { chan: Chan; time: Time } } => {
    if (it.ty === "fl" || it.ty === "st") {
      const c = read(it.c, [0, 0, 0]);
      return { paint: hex(c.value), ...(c.keys ? { color: { chan: c, time } } : {}) };
    }
    const g = obj(it.g), count = clamp(num(g.p, 2), 1, 64);
    const data = still(g.k, [], `“${name}”: el degradado animado queda como al principio.`);
    const stops = Array.from({ length: count }, (_, i) => ({ offset: clamp(data[i * 4] ?? i, 0, 1), color: hex([data[i * 4 + 1] ?? 0, data[i * 4 + 2] ?? 0, data[i * 4 + 3] ?? 0]) }));
    if (data.length > count * 4) warn(`“${name}”: la transparencia dentro de un degradado no se importa.`);
    const s = still(it.s, [0, 0], ""), e = still(it.e, [100, 0], "");
    warn("Los degradados se ajustan a la caja de cada figura: su posición puede variar un poco.");
    const radial = num(it.t, 1) === 2;
    return { paint: { type: radial ? "radial" : "linear", angle: radial ? 0 : Math.round((Math.atan2(e[1]! - s[1]!, e[0]! - s[0]!) * 180) / Math.PI), stops } };
  };

  /** Recorre un grupo: las pinturas afectan a las figuras que tienen encima (incluidas las de sus subgrupos). */
  const walk = (list: unknown[], m: Affine, parent: string | null, fade: Fade, time: Time, name: string, draws: Draw[], nodes: Layer[], depth: number): Geo[] => {
    if (depth > MAX_DEPTH) { warn(`“${name}”: hay grupos demasiado anidados; lo más hondo no se importa.`); return []; }
    const geos: Geo[] = [];
    for (const raw of list) {
      budget();
      const it = obj(raw);
      if (it.hd) continue;
      if (it.ty === "sh" || it.ty === "rc" || it.ty === "el" || it.ty === "sr") {
        const path = geometry(it, time, name);
        if (path) geos.push({ path: transformPath(path, m), node: parent });
      } else if (it.ty === "gr") {
        const inner = arr(it.it).slice(0, MAX_ITEMS);
        const tr = obj(inner.find((x) => obj(x).ty === "tr"));
        const animated = [tr.a, tr.p, tr.s, tr.r, obj(tr.p).x, obj(tr.p).y].some((p) => obj(p).a === 1 || (Array.isArray(obj(p).k) && typeof obj(p).k[0] === "object"));
        let m2 = m, p2 = parent;
        if (animated) {
          // El grupo se mueve: un nodo nulo lleva su transformación y las figuras cuelgan de él.
          const n = nullNode(str(it.nm, "Grupo"));
          transform(n, tr, time, name);
          animOf(n.id).parentId = parent;
          if (m.some((v, i) => Math.abs(v - ID[i]!) > 1e-9)) warn(`“${name}”: un grupo animado dentro de otro transformado puede quedar desplazado.`);
          nodes.push(n); p2 = n.id; m2 = ID;
        } else if (tr.ty) {
          const a = vec(obj(tr.a).k, [0, 0]), p = vec(obj(tr.p).k, [0, 0]), s = vec(obj(tr.s).k, [100, 100]), r = (vec(obj(tr.r).k, [0])[0]! * Math.PI) / 180;
          const c = Math.cos(r), sn = Math.sin(r);
          m2 = mul(m, mul([1, 0, 0, 1, p[0]!, p[1]!], mul([c, sn, -sn, c, 0, 0], mul([s[0]! / 100, 0, 0, s[1]! / 100, 0, 0], [1, 0, 0, 1, -a[0]!, -a[1]!]))));
        }
        geos.push(...walk(inner, m2, p2, fadeWith(fade, tr.o, time), time, name, draws, nodes, depth + 1));
      } else if (it.ty === "fl" || it.ty === "gf") {
        if (geos.length) draws.push({ geos: [...geos], fade: fadeWith(fade, it.o, time), fill: { ...paintOf(it, time, name), rule: it.r === 2 ? "evenodd" : "nonzero", alpha: 1 } });
      } else if (it.ty === "st" || it.ty === "gs") {
        const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
        if (Math.abs(Math.hypot(m[0], m[1]) - Math.hypot(m[2], m[3])) > 0.01) warn(`“${name}”: un borde estirado de forma desigual queda con grosor uniforme.`);
        const dash = arr(it.d).filter((d) => obj(d).n !== "o").map((d) => (vec(obj(obj(d).v).k, [0])[0] ?? 0) * scale);
        if (geos.length) draws.push({ geos: [...geos], fade: fadeWith(fade, it.o, time), stroke: {
          ...paintOf(it, time, name), width: still(it.w, [1], `“${name}”: el grosor animado del borde queda como al principio.`)[0]! * scale, widthScale: scale,
          cap: (["butt", "round", "square"] as const)[num(it.lc, 2) - 1] ?? "round", join: (["miter", "round", "bevel"] as const)[num(it.lj, 2) - 1] ?? "round", dash, alpha: 1,
        } });
      } else if (it.ty === "tm") {
        const trim = { s: read(it.s, [0]), e: read(it.e, [100]), time };
        if (still(it.o, [0], "").some((v) => Math.abs(v) > 0.01)) warn(`“${name}”: el desplazamiento del recorte de trazo no se importa.`);
        for (const g of geos) g.trim = trim;
      } else if (it.ty !== "tr") {
        const what: Record<string, string> = { rp: "el repetidor", mm: "la combinación de trazados", rd: "las esquinas redondeadas", pb: "el efecto de inflar", zz: "el zigzag", op: "el desplazamiento de trazado", tw: "el retorcido" };
        warn(`“${name}”: ${what[String(it.ty)] ?? "un elemento de forma"} no se importa.`);
      }
    }
    return geos;
  };

  /** Convierte las pinturas en capas de trazado (de arriba hacia abajo). */
  const paths = (draws: Draw[], name: string, parent: string): { layer: PathLayer; node: string | null; draw: Draw; geos: Geo[] }[] => {
    const out: { layer: PathLayer; node: string | null; draw: Draw; geos: Geo[] }[] = [];
    for (let i = 0; i < draws.length; i++) {
      let d = draws[i]!;
      // Borde y relleno de las mismas figuras (el borde encima) van en una sola capa.
      const next = draws[i + 1];
      const same = next && next.geos.length === d.geos.length && next.geos.every((g, j) => g === d.geos[j]);
      if (d.stroke && !d.fill && next?.fill && same && JSON.stringify(next.fade) === JSON.stringify(d.fade)) { d = { ...d, fill: next.fill }; i++; }
      const groups = new Map<string | null, Geo[]>();
      for (const g of d.geos) groups.set(g.node, [...(groups.get(g.node) ?? []), g]);
      for (const [nodeId, geos] of groups) {
        const layer: PathLayer = {
          ...base, id: uid("layer"), kind: "path", name, subpaths: geos.map((g) => g.path),
          fill: d.fill?.paint ?? null, fillRule: d.fill?.rule ?? "nonzero", stroke: d.stroke?.paint ?? null, strokeWidth: d.stroke ? Math.max(0, d.stroke.width) : 0,
          cap: d.stroke?.cap ?? "round", join: d.stroke?.join ?? "round", miterLimit: 4, dash: d.stroke?.dash ?? [],
        };
        out.push({ layer, node: nodeId ?? parent, draw: d, geos });
      }
    }
    return out;
  };

  const colorAndTrim = (id: string, draw: Draw, geos: Geo[]) => {
    const color = draw.fill ? draw.fill.color : draw.stroke?.color;
    if (color) animOf(id).tracks.color = color.chan.keys!.map((k) => keyframe(color.time.sec(k.t), hex(k.v), easeOf(k, 0)));
    if (draw.fill && draw.stroke?.color) warn("Un borde con color animado sobre una figura con relleno queda con su primer color.");
    const trim = geos.find((g) => g.trim)?.trim;
    if (trim) {
      write(id, "trimStart", [{ c: trim.s, d: 0 }], ([v]) => v!, trim.time);
      write(id, "trimEnd", [{ c: trim.e, d: 0 }], ([v]) => v!, trim.time);
    }
  };

  // ----- Capas -----
  /** Devuelve las capas de contenido (las que se ven) de cada capa Lottie, para mates. */
  const composition = (list: unknown[], parent: string | null, fade: Fade, time: Time, depth: number, seen: Set<string>): void => {
    const entries = list.slice(0, MAX_LAYERS).map((raw) => obj(raw));
    const nodeIds = new Map<number, string>();
    const built: { ly: Obj; node: Layer; content: Layer[]; extra: Layer[] }[] = [];

    for (const ly of entries) {
      budget();
      const name = str(ly.nm, `Capa ${built.length + 1}`);
      const stretch = num(ly.sr, 1) || 1;
      const life: Time = { ...time, inT: Math.max(time.inT, time.sec(num(ly.ip, -1e6))), outT: Math.min(time.outT, time.sec(num(ly.op, 1e6))) };
      const ks = obj(ly.ks);
      const own = fadeWith(fade, ks.o, time);
      const content: Layer[] = []; // de arriba hacia abajo
      const extra: Layer[] = [];
      let node: Layer | null = null;
      let pending: (() => void) | null = null;
      const single = (l: Layer, f: Fade = own) => { node = l; content.push(l); applyFade(l, f); };

      if (ly.ty === 4) {
        const draws: Draw[] = [], inner: Layer[] = [];
        walk(arr(ly.shapes), ID, null, { k: 1, anim: [] }, time, name, draws, inner, 0);
        const made = paths(draws, name, "");
        const merge = made.length === 1 && !inner.length && !made[0]!.draw.fade.anim.length;
        if (merge) {
          const m = made[0]!;
          colorAndTrim(m.layer.id, m.draw, m.geos);
          single(m.layer, { k: own.k * m.draw.fade.k, anim: own.anim });
        } else {
          node = nullNode(name);
          for (const n of inner) { animOf(n.id).parentId ??= node.id; setLife(n.id, life); extra.push(n); }
          for (const m of made) {
            animOf(m.layer.id).parentId = m.node || node.id;
            colorAndTrim(m.layer.id, m.draw, m.geos);
            applyFade(m.layer, { k: own.k * m.draw.fade.k, anim: [...own.anim, ...m.draw.fade.anim] });
            content.push(m.layer);
          }
        }
      } else if (ly.ty === 1) {
        const sw = num(ly.sw, width), sh = num(ly.sh, height);
        single({ ...base, id: uid("layer"), kind: "shape", shape: "rect", name, width: sw, height: sh, fill: /^#[0-9a-f]{6}$/i.test(str(ly.sc)) ? str(ly.sc) : "#000000", stroke: null, strokeWidth: 0, radius: 0 });
      } else if (ly.ty === 2) {
        const a = byRef.get(str(ly.refId));
        const src = typeof a?.p === "string" ? a.p : "";
        const mime = /^data:(image\/(?:png|jpe?g|webp|gif));base64,[A-Za-z0-9+/=\s]+$/.exec(src)?.[1];
        if (a && mime && src.length <= MAX_ASSET) {
          const id = uid("asset");
          const w = Math.max(1, num(a.w, 1)), h = Math.max(1, num(a.h, 1));
          assets[id] = { id, mime, src, width: Math.round(w), height: Math.round(h) };
          single({ ...base, id: uid("layer"), kind: "raster", name, assetId: id, width: w, height: h });
        } else warn(`“${name}”: la imagen no viene dentro del archivo (o no es PNG, JPG, WebP ni GIF); no se descarga nada.`);
      } else if (ly.ty === 5) {
        const t = obj(ly.t), docs = arr(obj(t.d).k);
        const s = obj(obj(docs[0]).s);
        if (docs.length > 1) warn(`“${name}”: el texto cambia con el tiempo; se importa el primero.`);
        if (arr(t.a).length) warn(`“${name}”: los animadores de texto (letra a letra) no se importan.`);
        if (obj(t.p).m !== undefined) warn(`“${name}”: el texto sobre trazado queda recto.`);
        const font = fonts.get(str(s.f));
        const family = str(font?.fFamily, str(s.f, "Inter")).replace(/["',;{}]/g, "");
        const style = str(font?.fStyle);
        const size = clamp(num(s.s, 40), 1, 2000);
        const align = s.j === 1 ? "right" : s.j === 2 ? "center" : "left";
        // eslint-disable-next-line no-control-regex -- Lottie separa los renglones con U+0003
        const text = (typeof s.t === "string" ? s.t : "").slice(0, 5000).replace(/\r\n?|\u0003/g, "\n");
        const l: TextLayer = {
          ...base, id: uid("layer"), kind: "text", name, text, fontFamily: family, fontSize: size, bold: /bold|black|heavy/i.test(style), italic: /italic|oblique/i.test(style),
          color: hex(vec(s.fc, [0, 0, 0])), align, y: -size * 0.86,
          ...(num(s.lh) ? { lineHeight: clamp(num(s.lh) / size, 0.5, 4) } : {}), ...(num(s.tr) ? { letterSpacing: (num(s.tr) * size) / 1000 } : {}),
        };
        if (Array.isArray(s.sz)) { l.boxWidth = clamp(num(s.sz[0], 100), 1, 8192); l.x = num(s.ps?.[0]); l.y = num(s.ps?.[1]); }
        else if (align !== "left") { const w = box(l).width; l.x = align === "center" ? -w / 2 : -w; }
        if (s.sc) warn(`“${name}”: el borde de las letras no se importa.`);
        warn(`La tipografía «${family}» debe estar instalada o importada en el proyecto para verse igual.`);
        single(l);
      } else if (ly.ty === 0) {
        const ref = str(ly.refId), a = byRef.get(ref);
        node = nullNode(name);
        if (!a || !Array.isArray(a.layers)) warn(`“${name}”: falta su precomposición.`);
        else if (seen.has(ref) || depth >= MAX_DEPTH) warn(`“${name}”: la precomposición se contiene a sí misma o está demasiado anidada.`);
        else {
          if (ly.tm) warn(`“${name}”: la reasignación de tiempo no se importa.`);
          const st = num(ly.st);
          const inner: Time = { sec: (f) => time.sec(st + f * stretch), frame: (sec) => (time.frame(sec) - st) / stretch, inT: life.inT, outT: life.outT };
          const nodeId = node.id;
          // Las capas de dentro se crean en su sitio de la pila, debajo de esta.
          pending = () => composition(a.layers, nodeId, own, inner, depth + 1, new Set([...seen, ref]));
        }
      } else if (ly.ty === 3) node = nullNode(name);
      else warn(`“${name}”: este tipo de capa no se importa.`);

      node ??= nullNode(name);
      const n = node as Layer;
      const anim = animOf(n.id);
      transform(n, ks, time, name);
      setLife(n.id, life);
      for (const c of content) if (c.id !== n.id) setLife(c.id, life);
      const blend = BLEND_MODES[num(ly.bm)];
      if (blend) for (const c of content) c.blendMode = blend;
      else if (num(ly.bm)) warn(`“${name}”: su modo de fusión no existe aquí.`);
      if (ly.hd) for (const c of [n, ...content]) c.visible = false;
      anim.parentId = null;
      if (typeof ly.ind === "number") nodeIds.set(ly.ind, n.id);
      if (ly.ao === 1) warn(`“${name}”: la orientación automática sobre la trayectoria no se importa.`);
      if (ly.ddd === 1) warn(`“${name}”: es una capa 3D; se importa plana.`);
      if (arr(ly.ef).length) warn(`“${name}”: sus efectos no se importan.`);
      if (arr(ly.sy).length) warn(`“${name}”: sus estilos de capa no se importan.`);
      built.push({ ly, node: n, content, extra });
      // El orden en la pila: el nodo, sus grupos y su contenido.
      if (!content.includes(n)) layers.push(n);
      layers.push(...extra, ...content);
      (pending as (() => void) | null)?.();
    }

    built.forEach((b, i) => {
      const a = animOf(b.node.id);
      a.parentId = typeof b.ly.parent === "number" ? nodeIds.get(b.ly.parent) ?? parent : parent;
      // Mate de pista: la capa indicada (o la anterior de la lista) recorta a esta.
      const name = b.node.name;
      let source: string | null = null, mode: LayerMatte["mode"] = "alpha";
      if (num(b.ly.tt) > 0) {
        const src = typeof b.ly.tp === "number" ? built.find((x) => x.ly.ind === b.ly.tp) : built[i - 1];
        mode = (["alpha", "alphaInv", "luma", "lumaInv"] as const)[num(b.ly.tt) - 1] ?? "alpha";
        if (src?.content.length === 1) source = src.content[0]!.id;
        else if (src && src.content.length > 1 && src.content.every((c) => c.kind === "path" && animOf(c.id).parentId === src.node.id)) {
          // Varias figuras quietas entre sí: se juntan en una sola silueta.
          const first = src.content[0] as PathLayer;
          first.subpaths = src.content.flatMap((c) => (c as PathLayer).subpaths);
          for (const extra of src.content.slice(1)) { layers.splice(layers.indexOf(extra), 1); delete anims[extra.id]; }
          src.content = [first]; source = first.id;
        } else warn(`“${name}”: su mate no se pudo importar (se ve sin recorte).`);
      }
      const masks = arr(b.ly.masksProperties).map(obj).filter((m) => m.mode !== "n");
      if (masks.length && !source) {
        const m = masks[0]!;
        const k = obj(m.pt).k;
        const moving = Array.isArray(k) && k.length && k[0]?.s;
        const path = shapeData(moving ? k[0].s : k);
        if (moving && k.length > 1) warn(`“${name}”: la máscara animada queda como al principio.`);
        if (masks.length > 1 || (m.mode !== "a" && m.mode !== "s")) warn(`“${name}”: solo se importa una máscara, de sumar o restar.`);
        if (still(m.o, [100], "")[0]! < 99 || still(m.x, [0], "")[0]) warn(`“${name}”: la opacidad y expansión de la máscara no se importan.`);
        if (path) {
          const mask: PathLayer = { ...base, id: uid("layer"), kind: "path", name: `Máscara de ${name}`, subpaths: [path], fill: "#ffffff", fillRule: "nonzero", stroke: null, strokeWidth: 0, cap: "round", join: "round", miterLimit: 4, dash: [] };
          animOf(mask.id).parentId = b.node.id;
          layers.splice(layers.indexOf(b.content[0] ?? b.node), 0, mask);
          source = mask.id; mode = (m.mode === "s") !== !!m.inv ? "alphaInv" : "alpha";
        }
      } else if (masks.length) warn(`“${name}”: tiene mate y máscara; se importa el mate.`);
      if (source) for (const c of b.content) animOf(c.id).matte = { layerId: source, mode };
    });
    // Las fuentes de mate que ya nadie usa no se ven (en Lottie nunca se pintan).
    const used = new Set(Object.values(anims).map((a) => a.matte?.layerId).filter(Boolean));
    for (const b of built) if (b.ly.td) for (const c of b.content) if (!used.has(c.id)) c.visible = false;
  };

  composition(root.layers, null, { k: 1, anim: [] }, { sec: (f) => (f - ip) / fr, frame: (s) => s * fr + ip, inT: 0, outT: duration }, 0, new Set());
  if (!layers.length) throw new Error("La animación no trae capas que se puedan importar.");
  layers.reverse();
  return { name: str(root.nm, "Lottie"), width, height, fps, duration, layers, anims, assets, warnings };
}

/**
 * Pone lo importado en el proyecto: si está vacío toma el tamaño y el ritmo de la animación; si no, la suma a la
 * composición activa, centrada y sin salirse, colgada de un nodo que la mueve entera.
 */
export function addLottie(doc: StudioDocument, res: LottieImport): StudioDocument {
  const empty = !doc.layers.length;
  let layers = res.layers;
  const anims = { ...res.anims };
  if (!empty) {
    const k = Math.min(1, doc.width / res.width, doc.height / res.height);
    const group: Layer = { id: uid("layer"), kind: "raster", name: `Lottie: ${res.name}`, visible: true, locked: false, opacity: 1, blendMode: "normal", x: 0, y: 0, assetId: null, width: 1, height: 1 };
    for (const [id, a] of Object.entries(anims)) if (!a.parentId) anims[id] = { ...a, parentId: group.id };
    anims[group.id] = {
      values: { anchorX: -0.5, anchorY: -0.5, x: (doc.width - res.width * k) / 2, y: (doc.height - res.height * k) / 2, scaleX: k * 100, scaleY: k * 100 },
      tracks: {}, parentId: null, pathLayerId: null, autoOrient: false, inT: 0, outT: null,
    };
    layers = [group, ...layers];
  }
  const out: StudioDocument = { ...doc, ...(empty ? { width: res.width, height: res.height } : {}), layers: [...doc.layers, ...layers], assets: { ...doc.assets, ...res.assets } };
  return withComp(out, null, (c) => ({
    ...c, anims: { ...c.anims, ...anims },
    ...(empty ? { fps: res.fps, duration: res.duration } : { duration: Math.max(c.duration, res.duration) }),
  }));
}
