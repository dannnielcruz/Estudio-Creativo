// Modelo de Motion: composiciones con fotogramas clave sobre las capas del documento compartido.
// Las composiciones viven en `doc.timeline.comps`, indexadas por id de capa: las capas creadas en Foto o Vector
// se animan sin copiarlas. Todo son funciones puras (inmutables) para poder deshacer/rehacer.
import { sanitizeStates } from "./motionstates";
import { sanitizeRig, skinPins, solveRig, isRestPose } from "./rig";
import type { PuppetPin } from "./puppet";
import { normalizeFps } from "./timebase";
import { uid } from "./ids";
import {
  DEFAULT_EASE, EASE_PRESETS, LINEAR, applyEase, bezierEase, clampNum, mixColor, newKeyframe, snapTime, upsertKey, valueAtTrack, sortKeys,
  type Ease, type Keyframe,
} from "./keyframes";
import { flattenSubpath, type Box, type Matrix } from "./path";
import type { Layer, PathLayer, StudioDocument } from "./types";
import { boxOfLayer } from "./vector";
import { sanitizeParticles, type Particles } from "./particles";

// ---------- Tipos ----------

/** Propiedades animables. Posición, ancla y trayecto son desplazamientos respecto a la capa original. */
export type PropId =
  | "x" | "y" | "scaleX" | "scaleY" | "rotation" | "opacity" | "anchorX" | "anchorY" | "z"
  | "color" | "reveal" | "pathT" | "blur" | "shadowOpacity" | "shadowX" | "shadowY" | "shadowBlur"
  | "glow" | "tint" | "tintHue" | "noise" | "waveAmp" | "waveLength" | "waveSpeed"
  | "gradAmount" | "gradHue" | "gradHue2" | "gradAngle"
  | "wiggleX" | "wiggleY" | "wiggleRot" | "wiggleSpeed" | "trimStart" | "trimEnd";

export interface LayerAnim {
  /** Valor fijo de cada propiedad sin fotogramas clave. */
  values: Partial<Record<PropId, number | string>>;
  tracks: Partial<Record<PropId, Keyframe[]>>;
  parentId: string | null;
  /** Capa de trazado a lo largo de la cual se mueve esta capa. */
  pathLayerId: string | null;
  autoOrient: boolean;
  /** Visible desde `inT` hasta `outT` (null = fin de la composición). */
  inT: number;
  outT: number | null;
  /** Mate de pista: otra capa de la composición recorta o enmascara a esta. */
  matte?: LayerMatte;
  /** Si existe, la capa se emite como partículas. */
  particles?: Particles;
  /** Tras el último fotograma clave, cada propiedad animada vuelve a empezar o va y viene. */
  loop?: LoopMode;
}
export type LoopMode = "cycle" | "pingpong";
export const LOOP_MODES: { id: LoopMode; label: string }[] = [{ id: "cycle", label: "En bucle" }, { id: "pingpong", label: "Ida y vuelta" }];

/** La cámara 2.5D se anima como una capa más, con este id: paneo (x, y), avance (z) y giro. */
export const CAMERA_ID = "@camera";
export const CAMERA_PROPS: PropId[] = ["x", "y", "z", "rotation"];
export const CAMERA_LABELS: Partial<Record<PropId, string>> = { x: "Paneo X", y: "Paneo Y", z: "Acercar", rotation: "Giro" };

export type MatteMode = "alpha" | "alphaInv" | "luma" | "lumaInv";
export interface LayerMatte { layerId: string; mode: MatteMode }
export const MATTE_MODES: { id: MatteMode; label: string }[] = [
  { id: "alpha", label: "Alfa" }, { id: "alphaInv", label: "Alfa invertido" },
  { id: "luma", label: "Luminosidad" }, { id: "lumaInv", label: "Luminosidad invertida" },
];

export interface Composition {
  id: string; name: string; fps: number; duration: number;
  anims: Record<string, LayerAnim>;
  /** Esqueleto: huesos, cinemática inversa y capas unidas. Sus animaciones van en `anims`, por id de hueso u objetivo. */
  rig?: import("./rig").Rig;
  /** Máquina de estados: el primero es el de partida. */
  states?: import("./motionstates").MotionState[];
}

export interface Motion { version: 1; activeId: string; comps: Composition[] }

export interface PropInfo {
  id: PropId; label: string; group: string; def: number | string; min: number; max: number; step: number; unit: string;
}

export const PROPS: Record<PropId, PropInfo> = {
  x: { id: "x", label: "Posición X", group: "Posición", def: 0, min: -20000, max: 20000, step: 1, unit: "px" },
  y: { id: "y", label: "Posición Y", group: "Posición", def: 0, min: -20000, max: 20000, step: 1, unit: "px" },
  scaleX: { id: "scaleX", label: "Escala X", group: "Escala", def: 100, min: -1000, max: 1000, step: 1, unit: "%" },
  scaleY: { id: "scaleY", label: "Escala Y", group: "Escala", def: 100, min: -1000, max: 1000, step: 1, unit: "%" },
  rotation: { id: "rotation", label: "Rotación", group: "Rotación", def: 0, min: -3600, max: 3600, step: 1, unit: "°" },
  opacity: { id: "opacity", label: "Opacidad", group: "Opacidad", def: 100, min: 0, max: 100, step: 1, unit: "%" },
  anchorX: { id: "anchorX", label: "Ancla X", group: "Punto de ancla", def: 0, min: -20000, max: 20000, step: 1, unit: "px" },
  anchorY: { id: "anchorY", label: "Ancla Y", group: "Punto de ancla", def: 0, min: -20000, max: 20000, step: 1, unit: "px" },
  color: { id: "color", label: "Color", group: "Color", def: "", min: 0, max: 0, step: 1, unit: "" },
  reveal: { id: "reveal", label: "Escritura", group: "Escritura", def: 100, min: 0, max: 100, step: 1, unit: "%" },
  blur: { id: "blur", label: "Desenfoque", group: "Efectos", def: 0, min: 0, max: 200, step: 1, unit: "px" },
  shadowOpacity: { id: "shadowOpacity", label: "Sombra: opacidad", group: "Efectos", def: 0, min: 0, max: 100, step: 1, unit: "%" },
  shadowX: { id: "shadowX", label: "Sombra: desplazamiento X", group: "Efectos", def: 0, min: -500, max: 500, step: 1, unit: "px" },
  shadowY: { id: "shadowY", label: "Sombra: desplazamiento Y", group: "Efectos", def: 0, min: -500, max: 500, step: 1, unit: "px" },
  shadowBlur: { id: "shadowBlur", label: "Sombra: desenfoque", group: "Efectos", def: 0, min: 0, max: 200, step: 1, unit: "px" },
  glow: { id: "glow", label: "Brillo", group: "Efectos", def: 0, min: 0, max: 100, step: 1, unit: "px" },
  tint: { id: "tint", label: "Tinte: cantidad", group: "Efectos", def: 0, min: 0, max: 100, step: 1, unit: "%" },
  tintHue: { id: "tintHue", label: "Tinte: tono", group: "Efectos", def: 210, min: 0, max: 360, step: 1, unit: "°" },
  noise: { id: "noise", label: "Ruido", group: "Efectos", def: 0, min: 0, max: 100, step: 1, unit: "%" },
  waveAmp: { id: "waveAmp", label: "Ondas: altura", group: "Efectos", def: 0, min: 0, max: 200, step: 1, unit: "px" },
  waveLength: { id: "waveLength", label: "Ondas: largo", group: "Efectos", def: 120, min: 8, max: 2000, step: 1, unit: "px" },
  waveSpeed: { id: "waveSpeed", label: "Ondas: velocidad", group: "Efectos", def: 1, min: -10, max: 10, step: 0.1, unit: "Hz" },
  gradAmount: { id: "gradAmount", label: "Degradado: cantidad", group: "Efectos", def: 0, min: 0, max: 100, step: 1, unit: "%" },
  gradHue: { id: "gradHue", label: "Degradado: tono inicial", group: "Efectos", def: 280, min: 0, max: 360, step: 1, unit: "°" },
  gradHue2: { id: "gradHue2", label: "Degradado: tono final", group: "Efectos", def: 30, min: 0, max: 360, step: 1, unit: "°" },
  gradAngle: { id: "gradAngle", label: "Degradado: ángulo", group: "Efectos", def: 90, min: -360, max: 360, step: 1, unit: "°" },
  wiggleX: { id: "wiggleX", label: "Oscilación: X", group: "Oscilación", def: 0, min: 0, max: 1000, step: 1, unit: "px" },
  wiggleY: { id: "wiggleY", label: "Oscilación: Y", group: "Oscilación", def: 0, min: 0, max: 1000, step: 1, unit: "px" },
  wiggleRot: { id: "wiggleRot", label: "Oscilación: giro", group: "Oscilación", def: 0, min: 0, max: 180, step: 1, unit: "°" },
  wiggleSpeed: { id: "wiggleSpeed", label: "Oscilación: velocidad", group: "Oscilación", def: 2, min: 0.1, max: 20, step: 0.1, unit: "Hz" },
  trimStart: { id: "trimStart", label: "Recortar trazo: inicio", group: "Recortar trazo", def: 0, min: 0, max: 100, step: 1, unit: "%" },
  trimEnd: { id: "trimEnd", label: "Recortar trazo: fin", group: "Recortar trazo", def: 100, min: 0, max: 100, step: 1, unit: "%" },
  z: { id: "z", label: "Profundidad", group: "Cámara", def: 0, min: -20000, max: 20000, step: 10, unit: "px" },
  pathT: { id: "pathT", label: "Recorrido", group: "Trayecto", def: 0, min: 0, max: 100, step: 1, unit: "%" },
};
export const PROP_ORDER: PropId[] = ["x", "y", "scaleX", "scaleY", "rotation", "opacity", "anchorX", "anchorY", "z", "color", "reveal", "pathT", "blur", "shadowOpacity", "shadowX", "shadowY", "shadowBlur", "glow", "tint", "tintHue", "noise", "waveAmp", "waveLength", "waveSpeed", "gradAmount", "gradHue", "gradHue2", "gradAngle", "wiggleX", "wiggleY", "wiggleRot", "wiggleSpeed", "trimStart", "trimEnd"];

/** Efectos animables: desenfoque, sombra paralela, brillo, tinte, ruido, ondas y degradado. */
export const EFFECT_PROPS: PropId[] = ["blur", "shadowOpacity", "shadowX", "shadowY", "shadowBlur", "glow", "tint", "tintHue", "noise", "waveAmp", "waveLength", "waveSpeed", "gradAmount", "gradHue", "gradHue2", "gradAngle"];
/** Oscilación aleatoria (wiggle) y recorte de trazo (trim paths). */
export const WIGGLE_PROPS: PropId[] = ["wiggleX", "wiggleY", "wiggleRot", "wiggleSpeed"];
export const TRIM_PROPS: PropId[] = ["trimStart", "trimEnd"];
const SHADOW_PROPS: PropId[] = ["shadowOpacity", "shadowX", "shadowY", "shadowBlur"];

/** ¿La propiedad está animada o tiene un valor fijo propio? (si no, no pisa lo que ya trae la capa) */
const isSet = (a: LayerAnim | undefined, p: PropId) => !!a?.tracks[p]?.length || a?.values[p] !== undefined;

/** Propiedades aplicables a una capa concreta. */
export function propsFor(layer: Layer, anim?: LayerAnim): PropId[] {
  const base: PropId[] = ["x", "y", "scaleX", "scaleY", "rotation", "opacity", "anchorX", "anchorY", "z"];
  if (layer.kind !== "raster") base.push("color");
  if (layer.kind === "text") base.push("reveal");
  base.push(...EFFECT_PROPS, ...WIGGLE_PROPS);
  if (layer.kind === "path") base.push(...TRIM_PROPS);
  if (anim?.pathLayerId) base.push("pathT");
  return base;
}

// ---------- Oscilación ----------

const hash01 = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const seedOf = (id: string) => { let h = 7; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 9973; return h; };
/** Ruido suave determinista en -1..1 (mismo valor para el mismo instante: la vista previa y la exportación coinciden). */
export function wiggleNoise(seed: number, x: number): number {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  const a = hash01(seed * 17.31 + i) * 2 - 1, b = hash01(seed * 17.31 + i + 1) * 2 - 1;
  return a + (b - a) * u;
}
export const wiggleSeed = seedOf;

// ---------- Valores en el tiempo ----------

export function newLayerAnim(): LayerAnim {
  return { values: {}, tracks: {}, parentId: null, pathLayerId: null, autoOrient: false, inT: 0, outT: null };
}

/** Instante de la pista que corresponde a `t` cuando la animación se repite. */
export function loopTime(track: Keyframe[], loop: LoopMode | undefined, t: number): number {
  if (!loop || track.length < 2) return t;
  const first = track[0].t, last = track[track.length - 1].t, span = last - first;
  if (span <= 1e-6 || t <= last) return t;
  if (loop === "cycle") return first + ((t - first) % span);
  const m = (t - first) % (2 * span);
  return first + (m <= span ? m : 2 * span - m);
}

const mirrorEase = (e: Ease): Ease => (e === "hold" ? "hold" : [1 - e[2], 1 - e[3], 1 - e[0], 1 - e[1]]);

/** Las repeticiones escritas como fotogramas reales hasta `duration`, para quien no entiende de bucles (Lottie). */
export function expandLoops(comp: Composition): Composition {
  const anims: Record<string, LayerAnim> = {};
  for (const [id, a] of Object.entries(comp.anims)) {
    if (!a.loop) { anims[id] = a; continue; }
    const tracks: LayerAnim["tracks"] = {};
    for (const [p, tr] of Object.entries(a.tracks) as [PropId, Keyframe[]][]) {
      const first = tr[0], end = tr[tr.length - 1], span = tr.length > 1 ? end.t - first.t : 0;
      if (span <= 1e-6) { tracks[p] = tr; continue; }
      const out = tr.map((k) => ({ ...k }));
      for (let n = 1; out[out.length - 1].t < comp.duration && out.length < 2000; n++) {
        const t0 = first.t + n * span, prev = out[out.length - 1];
        if (a.loop === "cycle") {
          // Salto seco al principio: el último valor se retiene y la vuelta empieza un instante después.
          prev.ease = "hold";
          tr.forEach((k, i) => out.push({ ...k, id: uid("kf"), t: t0 + (i ? k.t - first.t : 0.001) }));
        } else if (n % 2) {
          for (let i = tr.length - 2; i >= 0; i--) {
            out[out.length - 1].ease = mirrorEase(tr[i].ease);
            out.push({ ...tr[i], id: uid("kf"), t: t0 + (end.t - tr[i].t) });
          }
        } else {
          for (let i = 1; i < tr.length; i++) {
            out[out.length - 1].ease = tr[i - 1].ease;
            out.push({ ...tr[i], id: uid("kf"), t: t0 + (tr[i].t - first.t) });
          }
        }
      }
      tracks[p] = out;
    }
    anims[id] = { ...a, tracks, loop: undefined };
  }
  return { ...comp, anims };
}

/** Valor de la propiedad en `t` (animada o fija). `null` para color sin definir. */
export function valueAt(anim: LayerAnim | undefined, prop: PropId, t: number): number | string {
  const tr = anim?.tracks[prop];
  if (tr && tr.length) return valueAtTrack(tr, loopTime(tr, anim!.loop, t));
  const v = anim?.values[prop];
  return v === undefined ? PROPS[prop].def : v;
}
export const numAt = (anim: LayerAnim | undefined, prop: PropId, t: number): number => Number(valueAt(anim, prop, t)) || 0;

export const isAnimated = (anim: LayerAnim | undefined, prop: PropId) => !!anim?.tracks[prop]?.length;
export const layerHasKeys = (anim: LayerAnim | undefined) => !!anim && Object.values(anim.tracks).some((t) => t && t.length);

// ---------- Composiciones ----------

export function newComposition(name = "Composición 1", fps = 30, duration = 5): Composition {
  return { id: uid("comp"), name, fps: normalizeFps(fps, 120), duration: clampNum(duration, 0.1, 600), anims: {} };
}

export function defaultMotion(fps = 30): Motion {
  const c = newComposition("Composición 1", fps);
  return { version: 1, activeId: c.id, comps: [c] };
}

const motionCache = new WeakMap<Composition[], Motion>();

/** Vista de Motion sobre `doc.timeline` (composiciones y composición activa). Estable por referencia. */
export function getMotion(doc: StudioDocument): Motion {
  const tl = doc.timeline;
  const hit = motionCache.get(tl.comps);
  if (hit && hit.activeId === tl.activeComp) return hit;
  const view: Motion = { version: 1, activeId: tl.activeComp, comps: tl.comps };
  motionCache.set(tl.comps, view);
  return view;
}

/** Escribe una vista de Motion de vuelta en la línea de tiempo del documento. */
function putMotion(doc: StudioDocument, m: Motion): StudioDocument {
  const view: Motion = { version: 1, activeId: m.activeId, comps: m.comps };
  motionCache.set(m.comps, view);
  return { ...doc, timeline: { ...doc.timeline, comps: m.comps, activeComp: m.activeId }, updatedAt: Date.now() };
}

export function activeComp(m: Motion): Composition {
  return m.comps.find((c) => c.id === m.activeId) ?? m.comps[0];
}


/** Aplica un cambio a la composición `compId`. */
export function withComp(doc: StudioDocument, compId: string | null, fn: (c: Composition) => Composition): StudioDocument {
  const m = getMotion(doc);
  const id = compId ?? m.activeId;
  let found = false;
  const comps = m.comps.map((c) => { if (c.id !== id) return c; found = true; return fn(c); });
  if (!found) return doc;
  return putMotion(doc, { ...m, comps });
}

export function withAnim(doc: StudioDocument, compId: string | null, layerId: string, fn: (a: LayerAnim) => LayerAnim): StudioDocument {
  return withComp(doc, compId, (c) => ({ ...c, anims: { ...c.anims, [layerId]: fn(c.anims[layerId] ?? newLayerAnim()) } }));
}

export function setActiveComp(doc: StudioDocument, id: string): StudioDocument {
  const m = getMotion(doc);
  if (!m.comps.some((c) => c.id === id)) return doc;
  return putMotion(doc, { ...m, activeId: id });
}

export function addComposition(doc: StudioDocument, opts: { name?: string; fps?: number; duration?: number } = {}): { doc: StudioDocument; comp: Composition } {
  const m = getMotion(doc);
  const comp = newComposition(opts.name ?? `Composición ${m.comps.length + 1}`, opts.fps ?? activeComp(m).fps, opts.duration ?? activeComp(m).duration);
  return { doc: putMotion(doc, { ...m, comps: [...m.comps, comp], activeId: comp.id }), comp };
}

export function duplicateComposition(doc: StudioDocument, id: string): StudioDocument {
  const m = getMotion(doc);
  const src = m.comps.find((c) => c.id === id);
  if (!src) return doc;
  const copy: Composition = {
    ...JSON.parse(JSON.stringify(src)), id: uid("comp"), name: `${src.name} copia`,
  };
  for (const a of Object.values(copy.anims)) for (const tr of Object.values(a.tracks)) tr?.forEach((k) => { k.id = uid("kf"); });
  return putMotion(doc, { ...m, comps: [...m.comps, copy], activeId: copy.id });
}

export function removeComposition(doc: StudioDocument, id: string): StudioDocument {
  const m = getMotion(doc);
  if (m.comps.length <= 1) return doc;
  const comps = m.comps.filter((c) => c.id !== id);
  return putMotion(doc, { ...m, comps, activeId: m.activeId === id ? comps[0].id : m.activeId });
}

export function updateComposition(doc: StudioDocument, id: string, patch: Partial<Pick<Composition, "name" | "fps" | "duration">>): StudioDocument {
  return withComp(doc, id, (c) => ({
    ...c, ...patch,
    name: patch.name !== undefined ? (patch.name.trim() || c.name) : c.name,
    fps: patch.fps !== undefined && patch.fps >= 1 ? normalizeFps(patch.fps, 120) : c.fps,
    duration: patch.duration !== undefined ? clampNum(patch.duration || c.duration, 0.1, 600) : c.duration,
  }));
}

// ---------- Edición de propiedades y fotogramas ----------

const normValue = (prop: PropId, v: number | string): number | string =>
  typeof v === "number" ? clampNum(v, PROPS[prop].min, PROPS[prop].max) : v;

/** Cambia un valor: si la propiedad está animada crea/actualiza el fotograma en `t`; si no, cambia su valor fijo. */
export function setPropValue(doc: StudioDocument, compId: string | null, layerId: string, prop: PropId, v: number | string, t: number): StudioDocument {
  const c = activeOrId(doc, compId);
  const val = normValue(prop, v);
  return withAnim(doc, compId, layerId, (a) => {
    const tr = a.tracks[prop];
    if (tr && tr.length) return { ...a, tracks: { ...a.tracks, [prop]: upsertKey(tr, snapTime(t, c.fps), val, c.fps) } };
    return { ...a, values: { ...a.values, [prop]: val } };
  });
}

function activeOrId(doc: StudioDocument, id: string | null): Composition {
  const m = getMotion(doc);
  return (id && m.comps.find((c) => c.id === id)) || activeComp(m);
}

/** Cronómetro: activa la animación (crea un fotograma con el valor actual) o la desactiva (conserva el valor de `t`). */
export function toggleAnimated(doc: StudioDocument, compId: string | null, layerId: string, prop: PropId, t: number): StudioDocument {
  const c = activeOrId(doc, compId);
  return withAnim(doc, compId, layerId, (a) => {
    const tr = a.tracks[prop];
    if (tr && tr.length) {
      const { [prop]: _drop, ...rest } = a.tracks;
      return { ...a, tracks: rest, values: { ...a.values, [prop]: valueAtTrack(tr, t) } };
    }
    const cur = a.values[prop] ?? PROPS[prop].def;
    return { ...a, tracks: { ...a.tracks, [prop]: [newKeyframe(snapTime(t, c.fps), cur)] } };
  });
}

/** Agrega (o quita, si ya existe) un fotograma con el valor actual en `t`. */
export function toggleKeyframe(doc: StudioDocument, compId: string | null, layerId: string, prop: PropId, t: number): StudioDocument {
  const c = activeOrId(doc, compId);
  return withAnim(doc, compId, layerId, (a) => {
    const tr = a.tracks[prop] ?? [];
    const eps = 0.5 / c.fps;
    const hit = tr.find((k) => Math.abs(k.t - t) < eps);
    if (hit) {
      const left = tr.filter((k) => k !== hit);
      if (!left.length) { const { [prop]: _d, ...rest } = a.tracks; return { ...a, tracks: rest, values: { ...a.values, [prop]: hit.v } }; }
      return { ...a, tracks: { ...a.tracks, [prop]: left } };
    }
    const cur = tr.length ? valueAtTrack(tr, t) : a.values[prop] ?? PROPS[prop].def;
    return { ...a, tracks: { ...a.tracks, [prop]: upsertKey(tr, snapTime(t, c.fps), cur, c.fps) } };
  });
}

export interface KeyRef { layerId: string; prop: PropId; id: string }

export function moveKeyframes(doc: StudioDocument, compId: string | null, refs: KeyRef[], dt: number, dv = 0): StudioDocument {
  const c = activeOrId(doc, compId);
  const byLayer = new Map<string, KeyRef[]>();
  refs.forEach((r) => byLayer.set(r.layerId, [...(byLayer.get(r.layerId) ?? []), r]));
  let out = doc;
  for (const [layerId, rs] of byLayer) {
    out = withAnim(out, compId, layerId, (a) => {
      const tracks = { ...a.tracks };
      for (const prop of new Set(rs.map((r) => r.prop))) {
        const ids = new Set(rs.filter((r) => r.prop === prop).map((r) => r.id));
        const tr = tracks[prop]; if (!tr) continue;
        // los fotogramas movidos sustituyen a los que queden debajo
        const moved = tr.filter((k) => ids.has(k.id)).map((k) => ({
          ...k, t: clampNum(snapTime(k.t + dt, c.fps), 0, c.duration),
          v: typeof k.v === "number" && dv ? normValue(prop, k.v + dv) : k.v,
        }));
        const rest = tr.filter((k) => !ids.has(k.id) && !moved.some((m) => Math.abs(m.t - k.t) < 0.5 / c.fps));
        tracks[prop] = sortKeys([...rest, ...moved]);
      }
      return { ...a, tracks };
    });
  }
  return out;
}

export function setKeyframeValue(doc: StudioDocument, compId: string | null, ref: KeyRef, v: number | string): StudioDocument {
  return withAnim(doc, compId, ref.layerId, (a) => {
    const tr = a.tracks[ref.prop]; if (!tr) return a;
    return { ...a, tracks: { ...a.tracks, [ref.prop]: tr.map((k) => (k.id === ref.id ? { ...k, v: normValue(ref.prop, v) } : k)) } };
  });
}

export function deleteKeyframes(doc: StudioDocument, compId: string | null, refs: KeyRef[]): StudioDocument {
  let out = doc;
  const t0 = 0;
  for (const r of refs) {
    out = withAnim(out, compId, r.layerId, (a) => {
      const tr = a.tracks[r.prop]; if (!tr) return a;
      const left = tr.filter((k) => k.id !== r.id);
      if (left.length === tr.length) return a;
      const { [r.prop]: _d, ...rest } = a.tracks;
      if (!left.length) {
        const gone = tr.find((k) => k.id === r.id)!;
        return { ...a, tracks: rest, values: { ...a.values, [r.prop]: gone.v ?? valueAtTrack(tr, t0) } };
      }
      return { ...a, tracks: { ...a.tracks, [r.prop]: left } };
    });
  }
  return out;
}

export function setKeyframeEase(doc: StudioDocument, compId: string | null, refs: KeyRef[], ease: Ease): StudioDocument {
  let out = doc;
  for (const r of refs) {
    out = withAnim(out, compId, r.layerId, (a) => {
      const tr = a.tracks[r.prop]; if (!tr) return a;
      return { ...a, tracks: { ...a.tracks, [r.prop]: tr.map((k) => (k.id === r.id ? { ...k, ease } : k)) } };
    });
  }
  return out;
}

export function findKeyframe(doc: StudioDocument, compId: string | null, ref: KeyRef): Keyframe | undefined {
  return activeOrId(doc, compId).anims[ref.layerId]?.tracks[ref.prop]?.find((k) => k.id === ref.id);
}

export function setLayerAnim(doc: StudioDocument, compId: string | null, layerId: string, patch: Partial<Pick<LayerAnim, "autoOrient" | "pathLayerId" | "inT" | "outT" | "particles" | "loop">>): StudioDocument {
  return withAnim(doc, compId, layerId, (a) => ({ ...a, ...patch }));
}

/** Asigna (o quita con `null`) el mate de pista de una capa. Una capa no puede ser su propio mate ni formar ciclos. */
export function setMatte(doc: StudioDocument, compId: string | null, layerId: string, matte: LayerMatte | null): StudioDocument {
  const c = activeOrId(doc, compId);
  if (matte) {
    if (matte.layerId === layerId || !doc.layers.some((l) => l.id === matte.layerId)) return doc;
    // ciclo: la fuente no puede depender (por mate) de esta capa
    let cur: string | undefined = matte.layerId; let guard = 0;
    while (cur && guard++ < 100) { if (cur === layerId) return doc; cur = c.anims[cur]?.matte?.layerId; }
  }
  return withAnim(doc, compId, layerId, (a) => {
    const { matte: _old, ...rest } = a; void _old;
    return matte ? { ...rest, matte } : rest;
  });
}

/** ¿`ancestor` es `id` o uno de sus principales? (evita ciclos al emparentar) */
export function isAncestor(comp: Composition, ancestor: string, id: string): boolean {
  let cur: string | null = id; let guard = 0;
  while (cur && guard++ < 100) { if (cur === ancestor) return true; cur = comp.anims[cur]?.parentId ?? null; }
  return false;
}

export function setParent(doc: StudioDocument, compId: string | null, layerId: string, parentId: string | null): StudioDocument {
  const c = activeOrId(doc, compId);
  if (parentId && (parentId === layerId || isAncestor(c, layerId, parentId))) return doc;
  return withAnim(doc, compId, layerId, (a) => ({ ...a, parentId }));
}

/** Quita toda la animación de una capa. */
export function clearLayerAnim(doc: StudioDocument, compId: string | null, layerId: string): StudioDocument {
  return withComp(doc, compId, (c) => {
    const { [layerId]: _x, ...anims } = c.anims;
    for (const k of Object.keys(anims)) if (anims[k].parentId === layerId) anims[k] = { ...anims[k], parentId: null };
    return { ...c, anims };
  });
}

// ---------- Trayecto vectorial ----------

export interface PathSample { x: number; y: number; angle: number }
export interface PathSampler { length: number; at(u: number): PathSample }

const samplerCache = new WeakMap<object, { pts: { x: number; y: number }[]; cum: number[] }>();

/** Muestrea el primer subtrazado de una capa vectorial por longitud de arco (coordenadas de documento). */
export function pathSampler(layer: PathLayer): PathSampler | null {
  let e = samplerCache.get(layer.subpaths);
  if (!e) {
    const sp = layer.subpaths.find((s) => s.nodes.length >= 2);
    if (!sp) return null;
    const pts = flattenSubpath(sp, 0.2);
    if (sp.closed && pts.length > 1) pts.push({ ...pts[0] });
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    e = { pts, cum }; samplerCache.set(layer.subpaths, e);
  }
  const { pts, cum } = e;
  const length = cum[cum.length - 1];
  return {
    length,
    at(u) {
      const d = clampNum(u, 0, 1) * length;
      let i = 1;
      while (i < pts.length - 1 && cum[i] < d) i++;
      const a = pts[i - 1], b = pts[i];
      const seg = cum[i] - cum[i - 1] || 1;
      const k = clampNum((d - cum[i - 1]) / seg, 0, 1);
      return { x: layer.x + a.x + (b.x - a.x) * k, y: layer.y + a.y + (b.y - a.y) * k, angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI };
    },
  };
}

// ---------- Resolución de un fotograma ----------


export interface MotionFx {
  glow: number; tint: number; tintHue: number; noise: number;
  waveAmp: number; waveLength: number; wavePhase: number;
  grad: number; gradHue: number; gradHue2: number; gradAngle: number;
  /** Semilla del grano: cambia en cada fotograma. */
  seed: number;
}
function motionFx(a: LayerAnim | undefined, t: number, fps: number): MotionFx | null {
  const at = (p: PropId) => numAt(a, p, t);
  const glow = Math.max(0, at("glow")), tint = clampNum(at("tint") / 100, 0, 1), noise = clampNum(at("noise") / 100, 0, 1), waveAmp = Math.max(0, at("waveAmp"));
  const grad = clampNum(at("gradAmount") / 100, 0, 1);
  if (!glow && !tint && !noise && !waveAmp && !grad) return null;
  return { grad, gradHue: Number(valueAt(a, "gradHue", t)), gradHue2: Number(valueAt(a, "gradHue2", t)), gradAngle: Number(valueAt(a, "gradAngle", t)), glow, tint, tintHue: at("tintHue"), noise, waveAmp, waveLength: Math.max(8, at("waveLength")), wavePhase: t * at("waveSpeed") * Math.PI * 2, seed: Math.floor(t * fps + 1e-6) };
}
export interface Resolved {
  /** Matriz completa (incluye principales y cámara) que se aplica al contenido original de la capa. */
  matrix: Matrix;
  /** Profundidad 2.5D (px): a mayor valor, más lejos. */
  depth: number;
  /** Multiplicador de opacidad (0..1) */
  opacity: number;
  /** Color que sustituye al relleno/texto, o null */
  color: string | null;
  /** Fracción de texto visible (0..1) */
  reveal: number;
  /** Desenfoque animado en px de documento (0 = ninguno) */
  blur: number;
  /** Brillo, tinte, ruido y ondas de este instante; null si la capa no usa ninguno. */
  fx: MotionFx | null;
  /** Recorte de trazo (fracciones 0..1) si la capa lo define; null si no. */
  trim: { start: number; end: number } | null;
  /** Valores animados de la sombra (solo los que la animación define); null si no hay ninguno */
  shadow: { opacity?: number; dx?: number; dy?: number; blur?: number } | null;
  visible: boolean;
  /** Chinchetas con las que los huesos doblan la capa (coordenadas del documento, antes de `matrix`). */
  skin?: PuppetPin[];
  /** Centro de la capa y punto de ancla en coordenadas del documento (sin transformar) */
  center: { x: number; y: number };
  anchor: { x: number; y: number };
}

const mul = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];
const T = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
export const IDENT: Matrix = [1, 0, 0, 1, 0, 0];

export function invertMatrix(m: Matrix): Matrix | null {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-12) return null;
  const a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}
export const applyMatrix = (m: Matrix, x: number, y: number) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
export const multiplyMatrix = mul;

export type BoxFn = (l: Layer) => Box;

/** Posición, ancla, giro y escala locales de una capa en `t`, con trayecto y oscilación ya aplicados. */
export function localPose(doc: StudioDocument, l: Layer, a: LayerAnim | undefined, t: number, box: BoxFn = boxOfLayer) {
  const b = box(l);
  const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const anchor = { x: center.x + numAt(a, "anchorX", t), y: center.y + numAt(a, "anchorY", t) };
  let dx = numAt(a, "x", t), dy = numAt(a, "y", t), rot = numAt(a, "rotation", t);
  if (a?.pathLayerId) {
    const pl = doc.layers.find((x) => x.id === a.pathLayerId);
    const s = pl && pl.kind === "path" ? pathSampler(pl) : null;
    if (s) {
      const p = s.at(numAt(a, "pathT", t) / 100);
      dx += p.x - center.x; dy += p.y - center.y;
      if (a.autoOrient) rot += p.angle;
    }
  }
  const wx = numAt(a, "wiggleX", t), wy = numAt(a, "wiggleY", t), wr = numAt(a, "wiggleRot", t);
  if (wx || wy || wr) {
    const seed = seedOf(l.id), x = t * (Number(valueAt(a, "wiggleSpeed", t)) || 2);
    dx += wx * wiggleNoise(seed, x); dy += wy * wiggleNoise(seed + 1, x); rot += wr * wiggleNoise(seed + 2, x);
  }
  const sx = numAt(a, "scaleX", t) / 100, sy = numAt(a, "scaleY", t) / 100;
  return { center, anchor, dx, dy, rot, sx, sy };
}

/** Transformación local de una capa en `t` (sin principal). */
function resolveOne(doc: StudioDocument, comp: Composition, l: Layer, a: LayerAnim | undefined, t: number, box: BoxFn): Omit<Resolved, "matrix" | "depth"> & { local: Matrix } {
  const { center, anchor, dx, dy, rot, sx, sy } = localPose(doc, l, a, t, box);
  const r = (rot * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r);
  const local = mul(T(dx, dy), mul(T(anchor.x, anchor.y), mul([cs, sn, -sn, cs, 0, 0], mul([sx, 0, 0, sy, 0, 0], T(-anchor.x, -anchor.y)))));
  const out = a?.outT ?? comp.duration;
  const col = valueAt(a, "color", t);
  return {
    local, center, anchor,
    opacity: clampNum(numAt(a, "opacity", t) / 100, 0, 1),
    color: typeof col === "string" && col ? col : null,
    reveal: clampNum(numAt(a, "reveal", t) / 100, 0, 1),
    blur: Math.max(0, numAt(a, "blur", t)),
    fx: motionFx(a, t, comp.fps),
    shadow: SHADOW_PROPS.some((p) => isSet(a, p))
      ? {
          ...(isSet(a, "shadowOpacity") ? { opacity: clampNum(numAt(a, "shadowOpacity", t) / 100, 0, 1) } : {}),
          ...(isSet(a, "shadowX") ? { dx: numAt(a, "shadowX", t) } : {}),
          ...(isSet(a, "shadowY") ? { dy: numAt(a, "shadowY", t) } : {}),
          ...(isSet(a, "shadowBlur") ? { blur: Math.max(0, numAt(a, "shadowBlur", t)) } : {}),
        }
      : null,
    trim: isSet(a, "trimStart") || isSet(a, "trimEnd") ? { start: clampNum(numAt(a, "trimStart", t) / 100, 0, 1), end: clampNum(numAt(a, "trimEnd", t) / 100, 0, 1) } : null,
    visible: l.visible && t >= (a?.inT ?? 0) - 1e-9 && t <= out + 1e-9,
  };
}

/** Resuelve todas las capas de la composición en el instante `t` (respeta el emparentado). */
export function resolveFrame(doc: StudioDocument, comp: Composition, t: number, box: BoxFn = boxOfLayer): Map<string, Resolved> {
  const out = new Map<string, Resolved>();
  const byId = new Map(doc.layers.map((l) => [l.id, l]));
  const visiting = new Set<string>();
  // Huesos rígidos: la capa gira con su hueso y quien la tiene de principal la sigue. Una capa con hueso propio
  // (o que se dobla) parte de su principal sin posar, para no girar dos veces.
  const rig = comp.rig && Object.keys(comp.rig.binds).length ? comp.rig : null;
  const pose = rig ? solveRig(comp, t) : null;
  const unposed = new Map<string, Matrix>();
  const go = (id: string): Resolved | null => {
    const done = out.get(id); if (done) return done;
    const l = byId.get(id); if (!l || visiting.has(id)) return null;
    visiting.add(id);
    const a = comp.anims[id];
    const r = resolveOne(doc, comp, l, a, t, box);
    const parent = a?.parentId ? go(a.parentId) : null;
    visiting.delete(id);
    const base = parent ? mul(unposed.get(a!.parentId!)!, r.local) : r.local;
    unposed.set(id, base);
    const bind = rig?.binds[id];
    const bone = bind?.mode === "rigid" ? pose!.bones.get(bind.boneId) : undefined;
    const res: Resolved = {
      matrix: bone && !isRestPose(bone.matrix) ? mul(bone.matrix, base) : bind ? base : parent ? mul(parent.matrix, r.local) : r.local,
      depth: numAt(a, "z", t),
      opacity: r.opacity, color: r.color, reveal: r.reveal, blur: r.blur, fx: r.fx, shadow: r.shadow, trim: r.trim, center: r.center, anchor: r.anchor,
      visible: r.visible,
    };
    out.set(id, res);
    return res;
  };
  for (const l of doc.layers) go(l.id);
  if (pose) skinRig(rig!, pose, out);
  projectCamera(doc, comp, t, out);
  return out;
}

/** Las capas en malla llevan las chinchetas que salen de la postura del instante. */
function skinRig(rig: import("./rig").Rig, pose: import("./rig").RigPose, out: Map<string, Resolved>) {
  for (const [id, bind] of Object.entries(rig.binds)) {
    const r = out.get(id);
    if (!r || bind.mode !== "mesh") continue;
    const pins = skinPins(rig, pose, bind.boneIds);
    if (pins.length) out.set(id, { ...r, skin: pins });
  }
}

/** Distancia focal de la cámara: a esta distancia una capa se ve a su tamaño. */
export const cameraFocal = (doc: StudioDocument) => Math.max(doc.width, doc.height) * 1.2;

/** Aplica la perspectiva a cada capa (los principales se componen antes, en el plano sin cámara). */
function projectCamera(doc: StudioDocument, comp: Composition, t: number, out: Map<string, Resolved>) {
  const cam = comp.anims[CAMERA_ID];
  if (!cam && ![...out.values()].some((r) => r.depth)) return;
  const f = cameraFocal(doc), cx = doc.width / 2, cy = doc.height / 2;
  const px = numAt(cam, "x", t), py = numAt(cam, "y", t), pz = numAt(cam, "z", t), roll = (-numAt(cam, "rotation", t) * Math.PI) / 180;
  const cs = Math.cos(roll), sn = Math.sin(roll);
  for (const [id, r] of out) {
    const d = f + r.depth - pz;
    if (d < f * 0.05) { out.set(id, { ...r, visible: false }); continue; }
    const s = f / d;
    const view = mul(T(cx, cy), mul([cs, sn, -sn, cs, 0, 0], mul([s, 0, 0, s, 0, 0], T(-cx - px, -cy - py))));
    out.set(id, { ...r, matrix: mul(view, r.matrix) });
  }
}

/** Trayectoria de movimiento (posición del centro de la capa) muestreada a lo largo del tiempo. */
export function motionPath(doc: StudioDocument, comp: Composition, layerId: string, box: BoxFn = boxOfLayer, steps = 60): { x: number; y: number }[] {
  const a = comp.anims[layerId]; const l = doc.layers.find((x) => x.id === layerId);
  if (!l || !a) return [];
  const times = new Set<number>();
  for (const p of ["x", "y", "pathT"] as PropId[]) a.tracks[p]?.forEach((k) => times.add(k.t));
  if (!times.size) return [];
  const t0 = Math.min(...times), t1 = Math.max(...times);
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const r = resolveFrame(doc, comp, t0 + ((t1 - t0) * i) / steps, box).get(layerId)!;
    pts.push(applyMatrix(r.matrix, r.center.x, r.center.y));
  }
  return pts;
}

// ---------- Presets de animación ----------

export type MotionPresetGroup = "in" | "out" | "emphasis";
export interface MotionPresetDef { id: string; label: string; group: MotionPresetGroup; textOnly?: boolean; dur: number; hint: string }

export const MOTION_PRESETS: MotionPresetDef[] = [
  { id: "fade-in", label: "Aparecer", group: "in", dur: 0.6, hint: "Fundido de entrada" },
  { id: "slide-in-left", label: "Entrar por la izquierda", group: "in", dur: 0.7, hint: "Desliza desde fuera del cuadro" },
  { id: "slide-in-right", label: "Entrar por la derecha", group: "in", dur: 0.7, hint: "Desliza desde fuera del cuadro" },
  { id: "slide-in-top", label: "Entrar desde arriba", group: "in", dur: 0.7, hint: "Desliza desde fuera del cuadro" },
  { id: "slide-in-bottom", label: "Entrar desde abajo", group: "in", dur: 0.7, hint: "Desliza desde fuera del cuadro" },
  { id: "pop", label: "Pop", group: "in", dur: 0.55, hint: "Crece con un pequeño rebase" },
  { id: "bounce-in", label: "Rebote", group: "in", dur: 1.1, hint: "Cae y rebota" },
  { id: "spin-in", label: "Girar al entrar", group: "in", dur: 0.8, hint: "Gira y crece" },
  { id: "typewriter", label: "Máquina de escribir", group: "in", textOnly: true, dur: 1.5, hint: "Letra por letra (solo texto)" },
  { id: "fade-out", label: "Desvanecer", group: "out", dur: 0.6, hint: "Fundido de salida" },
  { id: "slide-out-left", label: "Salir por la izquierda", group: "out", dur: 0.6, hint: "Desliza fuera del cuadro" },
  { id: "slide-out-right", label: "Salir por la derecha", group: "out", dur: 0.6, hint: "Desliza fuera del cuadro" },
  { id: "zoom-out", label: "Encoger", group: "out", dur: 0.5, hint: "Se reduce y desaparece" },
  { id: "pulse", label: "Pulso", group: "emphasis", dur: 0.8, hint: "Crece y vuelve" },
  { id: "heartbeat", label: "Latido", group: "emphasis", dur: 1, hint: "Doble pulso" },
  { id: "shake", label: "Sacudida", group: "emphasis", dur: 0.6, hint: "Vibra de lado a lado" },
  { id: "spin", label: "Giro completo", group: "emphasis", dur: 1, hint: "Una vuelta de 360°" },
  { id: "blink", label: "Parpadeo", group: "emphasis", dur: 0.8, hint: "Aparece y desaparece" },
  { id: "float", label: "Flotar", group: "emphasis", dur: 2, hint: "Sube y baja suavemente" },
];

interface Spec { prop: PropId; keys: { u: number; v: number | string; ease?: Ease }[] }

const EXPO_OUT = EASE_PRESETS[4].ease, EXPO_IN = EASE_PRESETS[5].ease, BACK_OUT = EASE_PRESETS[6].ease;
const SOFT = EASE_PRESETS[1].ease;
const GRAV_IN: Ease = [0.55, 0, 1, 0.45], GRAV_OUT: Ease = [0, 0.55, 0.45, 1];

/** Define los fotogramas relativos (u de 0 a 1) del preset. `cur(prop, t)` da el valor del destino/origen. */
function presetSpecs(id: string, at: { start: (p: PropId) => number; end: (p: PropId) => number }, box: Box, docSize: { width: number; height: number }): Spec[] {
  const s = (p: PropId) => at.start(p), e = (p: PropId) => at.end(p);
  const margin = 24;
  const offL = -(box.x + box.width + margin), offR = docSize.width - box.x + margin;
  const offT = -(box.y + box.height + margin), offB = docSize.height - box.y + margin;
  switch (id) {
    case "fade-in": return [{ prop: "opacity", keys: [{ u: 0, v: 0, ease: SOFT }, { u: 1, v: e("opacity") }] }];
    case "fade-out": return [{ prop: "opacity", keys: [{ u: 0, v: s("opacity"), ease: SOFT }, { u: 1, v: 0 }] }];
    case "slide-in-left": return [{ prop: "x", keys: [{ u: 0, v: e("x") + offL, ease: EXPO_OUT }, { u: 1, v: e("x") }] }];
    case "slide-in-right": return [{ prop: "x", keys: [{ u: 0, v: e("x") + offR, ease: EXPO_OUT }, { u: 1, v: e("x") }] }];
    case "slide-in-top": return [{ prop: "y", keys: [{ u: 0, v: e("y") + offT, ease: EXPO_OUT }, { u: 1, v: e("y") }] }];
    case "slide-in-bottom": return [{ prop: "y", keys: [{ u: 0, v: e("y") + offB, ease: EXPO_OUT }, { u: 1, v: e("y") }] }];
    case "slide-out-left": return [{ prop: "x", keys: [{ u: 0, v: s("x"), ease: EXPO_IN }, { u: 1, v: s("x") + offL }] }];
    case "slide-out-right": return [{ prop: "x", keys: [{ u: 0, v: s("x"), ease: EXPO_IN }, { u: 1, v: s("x") + offR }] }];
    case "pop": return [
      { prop: "scaleX", keys: [{ u: 0, v: 0, ease: BACK_OUT }, { u: 1, v: e("scaleX") }] },
      { prop: "scaleY", keys: [{ u: 0, v: 0, ease: BACK_OUT }, { u: 1, v: e("scaleY") }] },
      { prop: "opacity", keys: [{ u: 0, v: 0, ease: SOFT }, { u: 0.3, v: e("opacity") }] },
    ];
    case "bounce-in": {
      const y = e("y"), H = Math.max(120, -offT / 1.2);
      return [
        { prop: "y", keys: [
          { u: 0, v: y - H, ease: GRAV_IN }, { u: 0.42, v: y, ease: GRAV_OUT },
          { u: 0.60, v: y - H * 0.28, ease: GRAV_IN }, { u: 0.74, v: y, ease: GRAV_OUT },
          { u: 0.86, v: y - H * 0.09, ease: GRAV_IN }, { u: 0.94, v: y, ease: GRAV_OUT },
          { u: 0.97, v: y - H * 0.025, ease: GRAV_IN }, { u: 1, v: y },
        ] },
        { prop: "opacity", keys: [{ u: 0, v: 0, ease: SOFT }, { u: 0.12, v: e("opacity") }] },
      ];
    }
    case "spin-in": return [
      { prop: "rotation", keys: [{ u: 0, v: e("rotation") - 270, ease: EXPO_OUT }, { u: 1, v: e("rotation") }] },
      { prop: "scaleX", keys: [{ u: 0, v: 0, ease: EXPO_OUT }, { u: 1, v: e("scaleX") }] },
      { prop: "scaleY", keys: [{ u: 0, v: 0, ease: EXPO_OUT }, { u: 1, v: e("scaleY") }] },
      { prop: "opacity", keys: [{ u: 0, v: 0, ease: SOFT }, { u: 0.4, v: e("opacity") }] },
    ];
    case "typewriter": return [{ prop: "reveal", keys: [{ u: 0, v: 0, ease: LINEAR }, { u: 1, v: 100 }] }];
    case "zoom-out": return [
      { prop: "scaleX", keys: [{ u: 0, v: s("scaleX"), ease: EXPO_IN }, { u: 1, v: 0 }] },
      { prop: "scaleY", keys: [{ u: 0, v: s("scaleY"), ease: EXPO_IN }, { u: 1, v: 0 }] },
      { prop: "opacity", keys: [{ u: 0.5, v: s("opacity"), ease: SOFT }, { u: 1, v: 0 }] },
    ];
    case "pulse": { const sx = s("scaleX"), sy = s("scaleY"); return [
      { prop: "scaleX", keys: [{ u: 0, v: sx, ease: SOFT }, { u: 0.5, v: sx * 1.15, ease: SOFT }, { u: 1, v: sx }] },
      { prop: "scaleY", keys: [{ u: 0, v: sy, ease: SOFT }, { u: 0.5, v: sy * 1.15, ease: SOFT }, { u: 1, v: sy }] },
    ]; }
    case "heartbeat": { const sx = s("scaleX"), sy = s("scaleY"); const k = (v: number): Spec["keys"] => [
      { u: 0, v, ease: SOFT }, { u: 0.14, v: v * 1.22, ease: SOFT }, { u: 0.28, v: v * 1.02, ease: SOFT },
      { u: 0.42, v: v * 1.16, ease: SOFT }, { u: 0.7, v },
    ]; return [{ prop: "scaleX", keys: k(sx) }, { prop: "scaleY", keys: k(sy) }]; }
    case "shake": { const x = s("x"); const amp = 18;
      const keys: Spec["keys"] = [{ u: 0, v: x, ease: LINEAR }];
      for (let i = 1; i <= 8; i++) keys.push({ u: i / 10, v: x + (i % 2 ? 1 : -1) * amp * (1 - i / 9), ease: LINEAR });
      keys.push({ u: 1, v: x });
      return [{ prop: "x", keys }]; }
    case "spin": return [{ prop: "rotation", keys: [{ u: 0, v: s("rotation"), ease: SOFT }, { u: 1, v: s("rotation") + 360 }] }];
    case "blink": { const o = s("opacity"); return [{ prop: "opacity", keys: [
      { u: 0, v: o, ease: "hold" }, { u: 0.25, v: 0, ease: "hold" }, { u: 0.5, v: o, ease: "hold" }, { u: 0.75, v: 0, ease: "hold" }, { u: 1, v: o },
    ] }]; }
    case "float": { const y = s("y"); return [{ prop: "y", keys: [{ u: 0, v: y, ease: SOFT }, { u: 0.5, v: y - 24, ease: SOFT }, { u: 1, v: y }] }]; }
    default: return [];
  }
}

export function motionPresetById(id: string) { return MOTION_PRESETS.find((p) => p.id === id); }

/** Aplica un preset a una capa empezando en `t0` y durando `dur` segundos. Compone con la animación existente. */
export function applyMotionPreset(doc: StudioDocument, compId: string | null, layerId: string, presetId: string, t0: number, dur?: number, box: BoxFn = boxOfLayer): StudioDocument {
  const def = motionPresetById(presetId); const layer = doc.layers.find((l) => l.id === layerId);
  if (!def || !layer) return doc;
  if (def.textOnly && layer.kind !== "text") return doc;
  const c = activeOrId(doc, compId);
  const D = Math.max(1 / c.fps, dur ?? def.dur);
  const start = snapTime(Math.min(t0, c.duration), c.fps);
  const a0 = c.anims[layerId];
  const specs = presetSpecs(presetId, {
    start: (p) => numAt(a0, p, start), end: (p) => numAt(a0, p, start + D),
  }, box(layer), { width: doc.width, height: doc.height });
  return withAnim(doc, compId, layerId, (a) => {
    const tracks = { ...a.tracks }; const values = { ...a.values };
    for (const sp of specs) {
      const lastU = sp.keys[sp.keys.length - 1].u;
      const t1 = start + D * lastU;
      let tr = tracks[sp.prop] ?? [];
      const hadTrack = tr.length > 0;
      const before = hadTrack ? null : (values[sp.prop] ?? PROPS[sp.prop].def);
      // quita lo que haya dentro del tramo del preset
      tr = tr.filter((k) => k.t < start - 0.25 / c.fps || k.t > t1 + 0.25 / c.fps);
      const keys = sp.keys.map((k) => newKeyframe(snapTime(start + D * k.u, c.fps), k.v, k.ease ?? DEFAULT_EASE));
      // el último fotograma de un preset no tiene tramo propio: hereda el suavizado suave
      tracks[sp.prop] = sortKeys([...tr, ...keys]);
      if (!hadTrack && before !== null) delete values[sp.prop];
    }
    return { ...a, tracks, values };
  });
}

// ---------- Normalización al abrir archivos ----------

export function sanitizeMotion(raw: unknown): Motion | undefined {
  const r = raw as any;
  if (!r || !Array.isArray(r.comps) || !r.comps.length) return undefined;
  const num = (n: any, d: number) => (typeof n === "number" && Number.isFinite(n) ? n : d);
  const comps: Composition[] = r.comps.map((c: any) => {
    const anims: Record<string, LayerAnim> = {};
    for (const [lid, a] of Object.entries<any>(c?.anims ?? {})) {
      const tracks: LayerAnim["tracks"] = {};
      for (const p of PROP_ORDER) {
        const tr = a?.tracks?.[p];
        if (!Array.isArray(tr)) continue;
        const keys: Keyframe[] = tr.filter((k: any) => k && typeof k.t === "number").map((k: any) => ({
          id: typeof k.id === "string" ? k.id : uid("kf"), t: k.t, v: typeof k.v === "string" ? k.v : num(k.v, Number(PROPS[p].def) || 0),
          ease: k.ease === "hold" ? "hold" : Array.isArray(k.ease) && k.ease.length === 4 ? (k.ease.map((n: any) => num(n, 0)) as Ease) : DEFAULT_EASE,
        }));
        if (keys.length) tracks[p] = sortKeys(keys);
      }
      anims[lid] = {
        values: typeof a?.values === "object" && a.values ? a.values : {}, tracks,
        parentId: typeof a?.parentId === "string" ? a.parentId : null,
        pathLayerId: typeof a?.pathLayerId === "string" ? a.pathLayerId : null,
        autoOrient: !!a?.autoOrient, inT: num(a?.inT, 0), outT: a?.outT == null ? null : num(a.outT, 0),
        ...(a?.loop === "cycle" || a?.loop === "pingpong" ? { loop: a.loop as LoopMode } : {}),
        ...(sanitizeParticles(a?.particles) ? { particles: sanitizeParticles(a.particles) } : {}),
        ...(a?.matte && typeof a.matte.layerId === "string" && a.matte.layerId !== lid
          ? { matte: { layerId: a.matte.layerId, mode: (["alpha", "alphaInv", "luma", "lumaInv"].includes(a.matte.mode) ? a.matte.mode : "alpha") as MatteMode } }
          : {}),
      };
    }
    return {
      id: typeof c?.id === "string" ? c.id : uid("comp"), name: typeof c?.name === "string" ? c.name : "Composición",
      fps: normalizeFps(Math.max(1, num(c?.fps, 30)), 120), duration: clampNum(num(c?.duration, 5), 0.1, 600), anims,
      ...(sanitizeRig(c?.rig) ? { rig: sanitizeRig(c.rig) } : {}),
      ...(sanitizeStates(c?.states, clampNum(num(c?.duration, 5), 0.1, 600)) ? { states: sanitizeStates(c?.states, clampNum(num(c?.duration, 5), 0.1, 600)) } : {}),
    };
  });
  return { version: 1, activeId: comps.some((c) => c.id === r.activeId) ? r.activeId : comps[0].id, comps };
}
