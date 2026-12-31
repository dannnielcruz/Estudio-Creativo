import { cleanTypography, type Typography } from "./typography";
import { APP_INTER } from "./interfont";
import { sanitizeRuns } from "./textruns";
import { uid } from "./ids";
import { duckGain } from "./voice/duck";
import { normalizeClipSpeech } from "./voice/project";
import { clampNum, newKeyframe, removeKeyAt, snapTime, upsertKey, valueAtTrack, type Keyframe } from "./keyframes";
import { sanitizeAudioFx, sanitizeBlend, sanitizeChroma, sanitizeCrop, sanitizeMarkers, type ClipAudioFx, type ClipChroma, type ClipCrop, type TimelineMarker } from "./videofx";
import type { BlendMode } from "./types";
import { sanitizeClipLut, type ClipLut, type LutItem } from "./lut";
import type { Adjustments, StudioDocument } from "./types";
import { sanitizeStabilize } from "./stabilize";
import { sanitizeTracker } from "./tracker";
import { sanitizeRoto } from "./roto";
import { sanitizeMulticam } from "./multicam";
import { projectBeats, sanitizeBeats, sanitizeCaption, sanitizeEnter, sanitizeLoop, type CaptionStyle, type ClipEnter, type LoopType } from "./reel";

/**
 * Modelo de Video: medios, pistas y clips sobre una línea de tiempo en segundos.
 * Todo son funciones puras e inmutables: la app las usa con `commit/preview` para tener deshacer/rehacer.
 * Los archivos de video/audio NO viven aquí (pesan demasiado): solo sus metadatos (`MediaItem`).
 */

export type MediaKind = "video" | "audio" | "image";

export interface MediaItem {
  id: string;
  kind: MediaKind;
  name: string;
  mime: string;
  /** segundos (las imágenes fijas usan la duración por defecto de un clip) */
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  size: number;
  /** miniatura (data URL JPEG pequeña) */
  thumb?: string;
}

export type VTransitionType = "dissolve" | "wipe" | "slide" | "zoom" | "flash" | "giro" | "cortina" | "iris";
export const TRANSITION_TYPES: VTransitionType[] = ["dissolve", "wipe", "slide", "zoom", "flash", "giro", "cortina", "iris"];

/** Transición de entrada: el clip se solapa con el anterior de su pista durante `duration` segundos. */
export interface VTransition { type: VTransitionType; duration: number }

export interface TitlePlate { width: number; height: number; radius?: number }

export interface TitleStyle extends Typography {
  underline?: boolean;
  /** Interlineado como múltiplo del tamaño (1.2 por defecto). */
  lineHeight?: number;
  /** Espaciado entre letras en px. */
  letterSpacing?: number;
  text: string;
  fontFamily: string;
  /** px en la resolución del proyecto */
  fontSize: number;
  bold: boolean;
  italic: boolean;
  color: string;
  align: "left" | "center" | "right";
  /** fondo detrás del texto (null = sin fondo) */
  background: string | null;
  /** Placa de tamaño fijo centrada en el clip: el fondo la llena y el texto se alinea dentro (ADR 0124). */
  plate?: TitlePlate;
  /** Letras con estilo propio (índices sobre `text`). */
  runs?: import("./types").TextRun[];
}

/** Propiedades de un clip que admiten fotogramas clave (mismo motor que Motion). */
export type ClipProp = "opacity" | "scale" | "x" | "y" | "rotation" | "volume";
export const CLIP_PROPS: ClipProp[] = ["opacity", "scale", "x", "y", "rotation", "volume"];
/** Fotogramas clave por propiedad; `t` es el tiempo local del clip (0 = su inicio). */
export type ClipKeys = Partial<Record<ClipProp, Keyframe[]>>;

export type TimeCurve = [number, number][];

/** Palabra de un subtítulo transcrito: segundos desde el inicio del clip. Sirve para animar palabra por palabra. */
export interface ClipWord { start: number; end: number; text: string }

export interface VClip {
  id: string;
  /**
   * `sequence` = otra línea de tiempo metida como un clip (edición anidada).
   * `adjust` = capa de ajuste: su color y LUT se aplican a todo lo que se ve debajo mientras dura (ADR 0127).
   */
  kind: "media" | "title" | "sequence" | "adjust";
  /** Secuencia que muestra un clip `sequence`. */
  sequenceId?: string;
  mediaId: string | null;
  name: string;
  /** posición en la línea de tiempo (s) */
  start: number;
  duration: number;
  /** punto de entrada dentro del medio fuente (s) */
  in: number;
  /** 0..2 (1 = 100 %) */
  volume: number;
  /** Velocidad de reproducción 0.25..4 (1 o ausente = normal). La duración en la línea de tiempo ya la incluye. */
  speed?: number;
  /** Reproduce el tramo al revés. */
  reverse?: boolean;
  /**
   * Remapeo de tiempo: puntos [x, y] (0..1) entre los extremos fijos (0,0) y (1,1). `x` = avance en la línea de tiempo,
   * `y` = avance en el tramo del medio. Una curva por debajo de la diagonal arranca lento (cámara lenta) y por encima, rápido.
   */
  curve?: TimeCurve;
  fadeIn: number;
  fadeOut: number;
  opacity: number;
  /** desplazamiento del centro en px del proyecto */
  x: number;
  y: number;
  scale: number;
  rotation: number;
  adjustments?: Adjustments;
  /** LUT de color del proyecto aplicada al clip. */
  lut?: ClipLut;
  /** Modo de mezcla sobre las pistas de abajo (ausente = normal). */
  blend?: BlendMode;
  /** Recorte de los lados del fotograma (fracciones). */
  crop?: ClipCrop;
  /** Croma: quita un color y deja transparencia. */
  chroma?: ClipChroma;
  /** Estabilización: recorrido medido de la cámara y cuánto suavizarlo (ADR 0052). */
  stabilize?: import("./stabilize").ClipStabilize;
  /** Punto seguido en el medio (ADR 0083). */
  tracker?: import("./tracker").PointTrack;
  /** Máscara de rotoscopía (ADR 0096). */
  roto?: import("./roto").ClipRoto;
  /** Otras cámaras que grabaron lo mismo (multicámara). */
  multicam?: import("./multicam").ClipMulticam;
  /** Frase del guion de la que salió este audio (ADR 0064). */
  speech?: import("./voice/project").ClipSpeech;
  /** Ecualizador y balance del audio del clip. */
  audioFx?: ClipAudioFx;
  transition?: VTransition;
  title?: TitleStyle;
  /** Tiempos por palabra, en segundos de línea de tiempo desde el inicio del clip (subtítulos y voz). */
  words?: ClipWord[];
  /** Cómo se animan las palabras de un título (ADR 0065). */
  caption?: CaptionStyle;
  /** Animación de entrada y movimiento en bucle. */
  enter?: ClipEnter;
  loop?: LoopType;
  /** Golpes de la música: segundos dentro del medio fuente (se mueven con el clip). */
  beats?: number[];
  /** Animación del clip. Ausente = valores fijos. */
  keys?: ClipKeys;
}

export interface VTrack {
  id: string;
  name: string;
  kind: "video" | "audio";
  muted: boolean;
  hidden: boolean;
  locked: boolean;
  /** Pista de subtítulos: sus títulos se exportan como SRT. */
  subtitles?: boolean;
  /** Pista de voz: mientras suena, las demás pistas de audio bajan (si `duckDb` está puesto). */
  voice?: boolean;
  /** Volumen de la pista en el mezclador, 0..2 (ausente = 1). */
  volume?: number;
  /** Balance de la pista, -1 (izquierda) a 1 (derecha). Ausente = centro. */
  pan?: number;
  /** Solo: mientras alguna pista lo tenga, las demás callan. */
  solo?: boolean;
  /** Solo en las pistas virtuales de secuencias (`audioTracks`): pista de arriba por la que suenan. */
  parent?: string;
  clips: VClip[];
}

/** Salida general del mezclador (ADR 0126). */
export interface MasterMix { volume?: number; pan?: number; muted?: boolean }

/** Secuencia anidada: sus propias pistas, con los clips colocados desde 0. */
export interface VSequence { id: string; name: string; tracks: VTrack[] }
export interface VideoProject {
  sequences?: Record<string, VSequence>;
  /** Secuencias abiertas para editar, de fuera hacia dentro; `tracks` es la última. */
  seqPath?: string[];
  fps: number;
  media: Record<string, MediaItem>;
  /** LUT 3D del proyecto (`.cube` importados). */
  luts?: Record<string, LutItem>;
  /** Marcadores de la línea de tiempo. */
  markers?: TimelineMarker[];
  /** Cuántos dB baja la música bajo la voz. Ausente = no baja. */
  duckDb?: number;
  /** Salida general del mezclador. Ausente = sin cambios. */
  master?: MasterMix;
  /** Pistas de video de abajo hacia arriba (la última se dibuja encima), luego las de audio. */
  tracks: VTrack[];
}

export const MIN_CLIP = 0.1;
export const STILL_DURATION = 5;
const EPS = 1e-4;

export const clipEnd = (c: VClip) => c.start + c.duration;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

// ---------- Creación ----------

export function newTrack(kind: "video" | "audio", n: number): VTrack {
  return { id: uid("trk"), name: `${kind === "video" ? "V" : "A"}${n}`, kind, muted: false, hidden: false, locked: false, clips: [] };
}

export function createVideoProject(fps = 30, media: Record<string, MediaItem> = {}): VideoProject {
  return { fps, media, tracks: [newTrack("video", 1), newTrack("video", 2), newTrack("audio", 1), newTrack("audio", 2)] };
}

export const defaultTracks = (): VTrack[] => createVideoProject().tracks;

const viewCache = new WeakMap<VTrack[], VideoProject>();

/**
 * Vista de Video sobre `doc.timeline` (reloj, medios y pistas).
 * Estable por referencia mientras esas piezas no cambien, para que React y los motores puedan comparar.
 */
export function getVideo(doc: StudioDocument): VideoProject {
  const tl = doc.timeline;
  const hit = viewCache.get(tl.tracks);
  if (hit && hit.fps === tl.fps && hit.media === tl.media && hit.luts === tl.luts && hit.markers === tl.markers && hit.duckDb === tl.duckDb && hit.master === tl.master && hit.sequences === tl.sequences && hit.seqPath === tl.seqPath) return hit;
  const view: VideoProject = { fps: tl.fps, media: tl.media, tracks: tl.tracks, ...(tl.luts ? { luts: tl.luts } : {}), ...(tl.markers ? { markers: tl.markers } : {}), ...(tl.duckDb ? { duckDb: tl.duckDb } : {}), ...(tl.master ? { master: tl.master } : {}), ...(tl.sequences ? { sequences: tl.sequences } : {}), ...(tl.seqPath ? { seqPath: tl.seqPath } : {}) };
  viewCache.set(tl.tracks, view);
  return view;
}

/** Aplica un cambio al proyecto de video; todo se escribe en `doc.timeline`. */
export function updateVideo(doc: StudioDocument, fn: (v: VideoProject) => VideoProject): StudioDocument {
  const cur = getVideo(doc); const next = fn(cur);
  if (next === cur) return doc;
  viewCache.set(next.tracks, next);
  const { luts: _l, markers: _m, duckDb: _d, master: _x, sequences: _s, seqPath: _p, ...tl } = doc.timeline; void _x; void _l; void _m; void _d; void _s; void _p;
  return { ...doc, timeline: { ...tl, fps: next.fps, media: next.media, tracks: next.tracks, ...(next.luts && Object.keys(next.luts).length ? { luts: next.luts } : {}), ...(next.markers?.length ? { markers: next.markers } : {}), ...(next.duckDb ? { duckDb: next.duckDb } : {}), ...(next.master ? { master: next.master } : {}), ...(next.sequences && Object.keys(next.sequences).length ? { sequences: next.sequences } : {}), ...(next.seqPath?.length ? { seqPath: next.seqPath } : {}) }, updatedAt: Date.now() };
}

export function newMediaClip(item: MediaItem, start: number, over: Partial<VClip> = {}): VClip {
  return {
    id: uid("clip"), kind: "media", mediaId: item.id, name: item.name.replace(/\.[^.]+$/, ""),
    start: round3(start), duration: round3(item.kind === "image" ? STILL_DURATION : Math.max(MIN_CLIP, item.duration)), in: 0,
    volume: 1, fadeIn: 0, fadeOut: 0, opacity: 1, x: 0, y: 0, scale: 1, rotation: 0, ...over,
  };
}

export function defaultTitle(text = "Tu título"): TitleStyle {
  return { text, fontFamily: APP_INTER, fontSize: 96, bold: true, italic: false, color: "#ffffff", align: "center", background: null };
}

export function newTitleClip(start: number, duration = 4, title: Partial<TitleStyle> = {}, over: Partial<VClip> = {}): VClip {
  const t = { ...defaultTitle(), ...title };
  return {
    id: uid("clip"), kind: "title", mediaId: null, name: t.text.split("\n")[0].slice(0, 28) || "Título",
    start: round3(start), duration, in: 0, volume: 1, fadeIn: 0.3, fadeOut: 0.3, opacity: 1, x: 0, y: 0, scale: 1, rotation: 0,
    title: t, ...over,
  };
}

// ---------- Consultas ----------

export function findClip(v: VideoProject, id: string | null | undefined): { track: VTrack; clip: VClip } | null {
  if (!id) return null;
  for (const track of v.tracks) { const clip = track.clips.find((c) => c.id === id); if (clip) return { track, clip }; }
  return null;
}

export function tracksDuration(tracks: VTrack[]): number {
  let d = 0;
  for (const t of tracks) for (const c of t.clips) d = Math.max(d, clipEnd(c));
  return round3(d);
}
export const projectDuration = (v: VideoProject): number => tracksDuration(v.tracks);

/** ¿Puede este clip vivir en una pista de ese tipo? Audio puro → pistas de audio; lo demás → video. */
export function clipFitsTrack(v: VideoProject, clip: VClip, track: VTrack): boolean {
  const isAudio = clip.kind === "media" && v.media[clip.mediaId ?? ""]?.kind === "audio";
  return isAudio ? track.kind === "audio" : track.kind === "video";
}

const sorted = (clips: VClip[]) => clips.slice().sort((a, b) => a.start - b.start);
const mapTrack = (v: VideoProject, id: string, fn: (t: VTrack) => VTrack): VideoProject => ({ ...v, tracks: v.tracks.map((t) => (t.id === id ? fn(t) : t)) });

/** Posición libre más cercana a `desired` donde cabe `duration` sin pisar otros clips de la pista. */
export function findFreeStart(track: VTrack, desired: number, duration: number, ignoreId?: string): number {
  const others = sorted(track.clips.filter((c) => c.id !== ignoreId));
  const gaps: [number, number][] = []; let cursor = 0;
  for (const c of others) { if (c.start - cursor >= duration - EPS) gaps.push([cursor, c.start]); cursor = Math.max(cursor, clipEnd(c)); }
  gaps.push([cursor, Infinity]);
  let best = Infinity, bestD = Infinity;
  for (const [a, b] of gaps) {
    const cand = clamp(desired, a, b - duration);
    if (cand < a - EPS) continue;
    const d = Math.abs(cand - desired);
    if (d < bestD - EPS) { bestD = d; best = cand; }
  }
  return round3(Math.max(0, best));
}

// ---------- Transiciones ----------

/** Solapamiento (s) de un clip con el anterior de su pista; 0 si no se solapan. */
export function overlapWithPrevious(track: VTrack, clip: VClip): number {
  let o = 0;
  for (const c of track.clips) if (c.id !== clip.id && c.start < clip.start - EPS) o = Math.max(o, clipEnd(c) - clip.start);
  return Math.max(0, o);
}

/** Deja la pista coherente: una transición solo existe si hay solape, y su duración es ese solape. */
export function normalizeTrack(track: VTrack): VTrack {
  let changed = false;
  const clips = track.clips.map((c) => {
    if (!c.transition) return c;
    const o = round3(Math.min(overlapWithPrevious(track, c), c.duration * 0.9));
    if (o < MIN_CLIP - EPS) { changed = true; const { transition: _t, ...rest } = c; return rest as VClip; }
    if (Math.abs(o - c.transition.duration) > EPS) { changed = true; return { ...c, transition: { ...c.transition, duration: o } }; }
    return c;
  });
  return changed ? { ...track, clips } : track;
}

const normalizeAll = (v: VideoProject): VideoProject => {
  let ch = false;
  const tracks = v.tracks.map((t) => { const n = normalizeTrack(t); if (n !== t) ch = true; return n; });
  return ch ? { ...v, tracks } : v;
};

/** Aplica (o cambia) una transición de entrada. Necesita un clip anterior pegado o ya solapado en la pista. */
export function applyTransition(v: VideoProject, clipId: string, type: VTransitionType, duration = 1): VideoProject | null {
  const f = findClip(v, clipId); if (!f) return null;
  const { track, clip } = f;
  const prev = sorted(track.clips).filter((c) => c.id !== clip.id && c.start < clip.start - EPS).at(-1);
  if (!prev) return null;
  const ov = overlapWithPrevious(track, clip);
  if (ov <= 0 && clip.start - clipEnd(prev) > 0.05) return null; // hay un hueco: no están pegados
  const d = round3(clamp(duration, MIN_CLIP, Math.min(prev.duration, clip.duration) * 0.9));
  const newStart = round3(clipEnd(prev) - d);
  const delta = newStart - clip.start;
  const clips = track.clips.map((c) => {
    if (c.id === clip.id) return { ...c, start: newStart, transition: { type, duration: d } };
    return c.start >= clip.start - EPS ? { ...c, start: round3(c.start + delta) } : c;
  });
  return normalizeAll(mapTrack(v, track.id, (t) => ({ ...t, clips })));
}

export function removeTransition(v: VideoProject, clipId: string): VideoProject {
  const f = findClip(v, clipId); if (!f?.clip.transition) return v;
  const { track, clip } = f;
  const shift = overlapWithPrevious(track, clip);
  const clips = track.clips.map((c) => {
    if (c.id === clip.id) { const { transition: _t, ...rest } = c; return { ...rest, start: round3(c.start + shift) } as VClip; }
    return c.start >= clip.start - EPS ? { ...c, start: round3(c.start + shift) } : c;
  });
  return mapTrack(v, track.id, (t) => ({ ...t, clips }));
}

// ---------- Edición ----------

export function addMedia(v: VideoProject, item: MediaItem): VideoProject {
  return { ...v, media: { ...v.media, [item.id]: item } };
}

/** Añade una LUT al proyecto (id nuevo). */
export function addLut(v: VideoProject, lut: LutItem): { video: VideoProject; id: string } {
  const id = uid("lut");
  return { video: { ...v, luts: { ...v.luts, [id]: lut } }, id };
}

/** Pone o quita (`null`) la LUT de un clip. */
export function setClipLut(v: VideoProject, clipId: string, lut: ClipLut | null): VideoProject {
  return editClip(v, clipId, (c) => {
    const { lut: _o, ...rest } = c; void _o;
    return lut ? { ...rest, lut: { id: lut.id, amount: Math.min(1, Math.max(0, lut.amount)) } } : rest;
  });
}

export function removeMedia(v: VideoProject, id: string): VideoProject {
  const media = { ...v.media }; delete media[id];
  const without = (c: VClip): VClip => {
    if (!c.multicam?.angles.some((a) => a.mediaId === id)) return c;
    const angles = c.multicam.angles.filter((a) => a.mediaId !== id);
    const { multicam: _m, ...rest } = c;
    return angles.length < 2 ? rest : { ...c, multicam: { angles, active: Math.max(0, angles.findIndex((a) => a.mediaId === c.mediaId)) } };
  };
  return { ...v, media, tracks: v.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.mediaId !== id).map(without) })) };
}

/** Coloca un clip en una pista (en el hueco libre más cercano a su `start`). */
export function placeClip(v: VideoProject, trackId: string, clip: VClip): VideoProject {
  const track = v.tracks.find((t) => t.id === trackId);
  if (!track || track.locked || !clipFitsTrack(v, clip, track)) return v;
  const start = findFreeStart(track, Math.max(0, clip.start), clip.duration);
  return normalizeAll(mapTrack(v, trackId, (t) => ({ ...t, clips: [...t.clips, { ...clip, start }] })));
}

/**
 * Inserta un clip abriendo hueco en todas las pistas desbloqueadas: lo que cruza el punto de inserción se parte y
 * todo lo posterior se corre `clip.duration` (edición con ondulación, como «Insertar» en Premiere/Final Cut).
 */
export function rippleInsert(v: VideoProject, trackId: string, clip: VClip): VideoProject {
  const target = v.tracks.find((t) => t.id === trackId);
  if (!target || target.locked || !clipFitsTrack(v, clip, target)) return v;
  const t = round3(Math.max(0, clip.start)), d = clip.duration;
  let cur = v;
  for (const tr of v.tracks) if (!tr.locked) for (const c of tr.clips) if (c.start < t - EPS && clipEnd(c) > t + EPS) cur = splitClip(cur, c.id, t).video;
  cur = { ...cur, tracks: cur.tracks.map((tr) => (tr.locked ? tr : { ...tr, clips: tr.clips.map((c) => (c.start >= t - EPS ? { ...c, start: round3(c.start + d) } : c)) })) };
  return placeClip(cur, trackId, { ...clip, start: t });
}

/**
 * Congela el fotograma de un clip en el instante `t`: parte el clip, inserta una imagen fija (`still`, ya importada)
 * de `duration` segundos en su lugar y corre el resto.
 */
export function freezeFrame(v: VideoProject, clipId: string, t: number, still: MediaItem, duration: number): VideoProject {
  const f = findClip(v, clipId); if (!f || f.track.locked) return v;
  const w = addMedia(v, still);
  const c = newMediaClip(still, round3(t), { duration: round3(Math.max(MIN_CLIP, duration)) });
  return rippleInsert(w, f.track.id, c);
}

export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;
/** Velocidad efectiva del clip (1 si no tiene). */
export function clipSpeed(c: VClip): number {
  return c.kind !== "title" && c.kind !== "adjust" && c.speed && Number.isFinite(c.speed) ? clamp(c.speed, MIN_SPEED, MAX_SPEED) : 1;
}

/** Curva de tiempo interpolada (cúbica monótona): avance en el medio (0..1) para un avance `x` en la línea de tiempo (0..1). */
export function curveValue(points: TimeCurve | undefined, x: number): number {
  x = clamp(x, 0, 1);
  if (!points?.length) return x;
  const p: TimeCurve = [[0, 0], ...points, [1, 1]];
  const n = p.length;
  const d: number[] = []; for (let i = 0; i < n - 1; i++) d.push((p[i + 1][1] - p[i][1]) / Math.max(1e-9, p[i + 1][0] - p[i][0]));
  const m: number[] = [d[0]];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(d[i]) < 1e-12) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  let i = 0; while (i < n - 2 && x > p[i + 1][0]) i++;
  const h = p[i + 1][0] - p[i][0]; const t = (x - p[i][0]) / h; const t2 = t * t, t3 = t2 * t;
  const y = (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
  return clamp(y, 0, 1);
}

/** ¿El clip tiene remapeo de tiempo (al revés o con curva)? Su video se busca cuadro a cuadro. */
export const clipRemapped = (c: VClip): boolean => c.kind === "media" && (!!c.reverse || !!c.curve?.length);

/** Tiempo dentro del medio fuente que corresponde al instante `t` de la línea de tiempo, con velocidad, curva e inversión. */
export function clipSourceTime(c: VClip, t: number): number {
  const sp = clipSpeed(c);
  if (!clipRemapped(c)) return c.in + (t - c.start) * sp;
  const x = clamp((t - c.start) / Math.max(EPS, c.duration), 0, 1);
  let g = curveValue(c.curve, x); if (c.reverse) g = 1 - g;
  return c.in + g * c.duration * sp;
}

/** Campos (`in`, `speed`, `curve`) de la parte [la, lb] (fracciones 0..1 del clip) de un clip con remapeo. */
function remapPart(c: VClip, la: number, lb: number): Pick<VClip, "in" | "speed" | "curve"> {
  const span = c.duration * clipSpeed(c);
  const ga = curveValue(c.curve, la), gb = curveValue(c.curve, lb);
  const dg = gb - ga; const w = lb - la;
  const base = c.reverse ? c.in + span * (1 - gb) : c.in + span * ga;
  const out: Pick<VClip, "in" | "speed" | "curve"> = { in: round3(base), speed: undefined, curve: undefined };
  if (dg < 1e-4 || w < 1e-6) return out; // tramo casi detenido: queda lineal
  const sp = (span * dg) / (w * c.duration);
  if (Math.abs(sp - 1) > 1e-6) out.speed = clamp(round3(sp), MIN_SPEED, MAX_SPEED);
  if (c.curve?.length) out.curve = Array.from({ length: 7 }, (_, k): [number, number] => { const x = (k + 1) / 8; return [x, round3((curveValue(c.curve, la + x * w) - ga) / dg)]; });
  return out;
}

function applyPart(c: VClip, part: Pick<VClip, "in" | "speed" | "curve">): VClip {
  const { speed: _s, curve: _c, ...rest } = c;
  return { ...rest, in: part.in, ...(part.speed !== undefined ? { speed: part.speed } : {}), ...(part.curve ? { curve: part.curve } : {}) };
}

/** Pone o quita la inversión del clip (el tramo del medio es el mismo). */
export function setClipReverse(v: VideoProject, id: string, reverse: boolean): VideoProject {
  return editClip(v, id, (c) => { if (c.kind !== "media" || !!c.reverse === reverse) return c; const { reverse: _r, ...rest } = c; return reverse ? { ...rest, reverse: true } : rest; });
}

/** Normaliza y valida una curva de tiempo: x creciente dentro de (0,1), y no decreciente dentro de 0..1, hasta 16 puntos. */
export function sanitizeCurve(raw: any): TimeCurve | undefined {
  if (!Array.isArray(raw)) return undefined;
  const pts = raw.filter((p: any) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[0] > 0.001 && p[0] < 0.999)
    .map((p: any): [number, number] => [round3(p[0]), clamp(p[1], 0, 1)]).sort((a, b) => a[0] - b[0]).slice(0, 16);
  const out: TimeCurve = [];
  for (const p of pts) { if (out.length && p[0] - out[out.length - 1][0] < 0.01) continue; out.push([p[0], Math.max(p[1], out.length ? out[out.length - 1][1] : 0)]); }
  return out.length ? out : undefined;
}

/** Fija (o quita, con `null`) la curva de tiempo del clip. */
export function setClipCurve(v: VideoProject, id: string, curve: TimeCurve | null): VideoProject {
  return editClip(v, id, (c) => { if (c.kind !== "media") return c; const { curve: _c, ...rest } = c; const k = curve && sanitizeCurve(curve); return k ? { ...rest, curve: k } : rest; });
}

/**
 * Cambia la velocidad del clip conservando el tramo de medio que usa: más rápido = dura menos, más lento = dura más.
 * Si el vecino o el final del medio no dejan crecer, el clip se recorta en ese límite.
 */
export function setClipSpeed(v: VideoProject, id: string, speed: number): VideoProject {
  const f = findClip(v, id);
  if (!f || f.track.locked || f.clip.kind === "title" || f.clip.kind === "adjust") return v;
  const { track, clip: c } = f;
  const sp = round3(clamp(speed, MIN_SPEED, MAX_SPEED));
  const old = clipSpeed(c);
  if (Math.abs(sp - old) < 1e-6) return v;
  const media = c.mediaId ? v.media[c.mediaId] : undefined;
  const finite = !!media && media.kind !== "image";
  const seq = c.sequenceId ? v.sequences?.[c.sequenceId] : undefined;
  let dur = round3(Math.max(MIN_CLIP, (c.duration * old) / sp));
  let hi = Infinity; for (const o of track.clips) if (o.id !== id && o.start >= clipEnd(c) - EPS) hi = Math.min(hi, o.start);
  if (finite) hi = Math.min(hi, c.start + (media!.duration - c.in) / sp);
  if (seq) hi = Math.min(hi, c.start + (tracksDuration(seq.tracks) - c.in) / sp);
  dur = round3(Math.min(dur, Math.max(MIN_CLIP, hi - c.start)));
  const next: VClip = { ...c, duration: dur, fadeIn: Math.min(c.fadeIn, dur), fadeOut: Math.min(c.fadeOut, dur) };
  if (Math.abs(sp - 1) < 1e-6) delete next.speed; else next.speed = sp;
  if (c.words) next.words = cropWords(c.words.map((w) => ({ ...w, start: (w.start * old) / sp, end: (w.end * old) / sp })), 0, dur);
  return normalizeAll(mapTrack(v, track.id, (tr) => ({ ...tr, clips: tr.clips.map((x) => (x.id === id ? next : x)) })));
}

export function updateClip(v: VideoProject, id: string, patch: Partial<VClip>): VideoProject {
  const f = findClip(v, id); if (!f) return v;
  const next = { ...f.clip, ...patch };
  next.duration = Math.max(MIN_CLIP, next.duration);
  next.opacity = clamp(next.opacity, 0, 1);
  next.volume = clamp(next.volume, 0, 2);
  next.fadeIn = clamp(next.fadeIn, 0, next.duration); next.fadeOut = clamp(next.fadeOut, 0, next.duration);
  return mapTrack(v, f.track.id, (t) => ({ ...t, clips: t.clips.map((c) => (c.id === id ? next : c)) }));
}

/** Mueve un clip a otra posición/pista. Si no cabe, usa el hueco libre más cercano. */
export function moveClip(v: VideoProject, id: string, toTrackId: string, start: number): VideoProject {
  const f = findClip(v, id); if (!f) return v;
  const dest = v.tracks.find((t) => t.id === toTrackId);
  if (!dest || dest.locked || f.track.locked || !clipFitsTrack(v, f.clip, dest)) return v;
  const free = findFreeStart(dest, Math.max(0, start), f.clip.duration, id);
  if (dest.id === f.track.id && Math.abs(free - f.clip.start) < EPS) return v;
  const { transition: _t, ...bare } = f.clip;
  const moved = { ...bare, start: free } as VClip;
  const tracks = v.tracks.map((t) => {
    if (t.id === f.track.id && t.id === dest.id) return { ...t, clips: t.clips.map((c) => (c.id === id ? moved : c)) };
    if (t.id === f.track.id) return { ...t, clips: t.clips.filter((c) => c.id !== id) };
    if (t.id === dest.id) return { ...t, clips: [...t.clips, moved] };
    return t;
  });
  return normalizeAll({ ...v, tracks });
}

/** Corta el clip en `t` (tiempo de la línea de tiempo). Devuelve el proyecto y el id del clip nuevo (la parte derecha). */
export function splitClip(v: VideoProject, id: string, t: number): { video: VideoProject; newId: string | null } {
  const f = findClip(v, id);
  if (!f || f.track.locked) return { video: v, newId: null };
  const c = f.clip;
  if (t <= c.start + MIN_CLIP / 2 || t >= clipEnd(c) - MIN_CLIP / 2) return { video: v, newId: null };
  const cut = round3(t);
  const left: VClip = { ...c, duration: round3(cut - c.start), fadeOut: 0 };
  const lk = cropKeys(c, 0, cut - c.start); if (lk) left.keys = lk; else delete left.keys;
  left.fadeIn = Math.min(left.fadeIn, left.duration);
  if (c.words) left.words = cropWords(c.words, 0, cut - c.start);
  let right: VClip = { ...c, id: uid("clip"), start: cut, in: round3(c.in + (cut - c.start) * clipSpeed(c)), duration: round3(clipEnd(c) - cut), fadeIn: 0 };
  if (clipRemapped(c)) {
    const fc = (cut - c.start) / c.duration;
    const lp = applyPart(left, remapPart(c, 0, fc)); Object.assign(left, lp); if (!lp.curve) delete left.curve; if (lp.speed === undefined) delete left.speed;
    right = { ...applyPart(right, remapPart(c, fc, 1)), duration: right.duration };
  }
  right.fadeOut = Math.min(right.fadeOut, right.duration);
  if (c.words) right.words = cropWords(c.words, cut - c.start, c.duration);
  const rk = cropKeys(c, cut - c.start, c.duration); if (rk) right.keys = rk; else delete right.keys;
  delete right.transition;
  delete right.enter;
  const clips = f.track.clips.flatMap((x) => (x.id === id ? [left, right] : [x]));
  return { video: normalizeAll(mapTrack(v, f.track.id, (tr) => ({ ...tr, clips }))), newId: right.id };
}

/** Corta los clips de video en los golpes de la música, uno de cada `every`. Sin `ids`, todos los clips de video desbloqueados. */
export function cutAtBeats(v: VideoProject, every = 1, ids: string[] = []): { video: VideoProject; cuts: number } {
  const beats = projectBeats(v).filter((_, i) => i % Math.max(1, Math.round(every)) === 0);
  const targets = v.tracks.filter((t) => t.kind === "video" && !t.locked && !t.subtitles)
    .flatMap((t) => t.clips.filter((c) => c.kind === "media" && (!ids.length || ids.includes(c.id))));
  let video = v, cuts = 0;
  for (const c of targets) {
    let id = c.id;
    for (const t of beats) {
      const r = splitClip(video, id, t);
      if (r.newId) { video = r.video; id = r.newId; cuts++; }
    }
  }
  return { video, cuts };
}

/** Recorta un borde del clip hasta `t`, respetando vecinos y el largo del medio. */
export function trimClip(v: VideoProject, id: string, edge: "start" | "end", t: number): VideoProject {
  const f = findClip(v, id);
  if (!f || f.track.locked) return v;
  const { track, clip: c } = f; const media = c.mediaId ? v.media[c.mediaId] : undefined;
  const finite = !!media && media.kind !== "image";
  const others = track.clips.filter((x) => x.id !== id);
  if (edge === "start") {
    let lo = 0; for (const o of others) if (o.start < c.start - EPS) lo = Math.max(lo, clipEnd(o));
    lo = Math.min(lo, c.start);
    lo = Math.max(lo, c.start - c.in / clipSpeed(c)); // sin material antes del punto 0
    if (clipRemapped(c)) lo = Math.max(lo, c.start); // con remapeo solo se acorta
    const ns = round3(clamp(t, lo, clipEnd(c) - MIN_CLIP));
    const delta = ns - c.start; if (Math.abs(delta) < EPS) return v;
    let next: VClip = { ...c, start: ns, in: round3(c.in + delta * clipSpeed(c)), duration: round3(c.duration - delta) };
    if (clipRemapped(c)) next = { ...applyPart(next, remapPart(c, delta / c.duration, 1)), duration: next.duration };
    delete next.transition;
    if (c.words) next.words = cropWords(c.words, delta, c.duration);
    const nk = cropKeys(c, delta, c.duration); if (nk) next.keys = nk; else delete next.keys;
    next.fadeIn = Math.min(next.fadeIn, next.duration); next.fadeOut = Math.min(next.fadeOut, next.duration);
    return normalizeAll(mapTrack(v, track.id, (tr) => ({ ...tr, clips: tr.clips.map((x) => (x.id === id ? next : x)) })));
  }
  let hi = Infinity; for (const o of others) if (o.start >= clipEnd(c) - EPS) hi = Math.min(hi, o.start);
  if (finite) hi = Math.min(hi, c.start + (media!.duration - c.in) / clipSpeed(c));
  if (clipRemapped(c)) hi = Math.min(hi, clipEnd(c)); // con remapeo solo se acorta
  const ne = round3(clamp(t, c.start + MIN_CLIP, Math.max(hi, c.start + MIN_CLIP)));
  const dur = round3(ne - c.start); if (Math.abs(dur - c.duration) < EPS) return v;
  let next: VClip = { ...c, duration: dur, fadeIn: Math.min(c.fadeIn, dur), fadeOut: Math.min(c.fadeOut, dur) };
  if (c.words) next.words = cropWords(c.words, 0, dur);
  if (clipRemapped(c)) next = { ...applyPart(next, remapPart(c, 0, dur / c.duration)), duration: dur };
  return normalizeAll(mapTrack(v, track.id, (tr) => ({ ...tr, clips: tr.clips.map((x) => (x.id === id ? next : x)) })));
}

/** Borra clips. Con `ripple`, lo que viene después en la misma pista se corre para cerrar el hueco. */
export function deleteClips(v: VideoProject, ids: string[], ripple = false): VideoProject {
  const set = new Set(ids);
  const tracks = v.tracks.map((t) => {
    if (t.locked || !t.clips.some((c) => set.has(c.id))) return t;
    const removed = sorted(t.clips.filter((c) => set.has(c.id)));
    let rest = t.clips.filter((c) => !set.has(c.id));
    if (ripple) {
      for (const r of removed.slice().reverse()) {
        rest = rest.map((c) => (c.start >= clipEnd(r) - EPS ? { ...c, start: round3(c.start - r.duration) } : c));
      }
    }
    return { ...t, clips: rest };
  });
  return normalizeAll({ ...v, tracks });
}

export function duplicateClip(v: VideoProject, id: string): { video: VideoProject; newId: string | null } {
  const f = findClip(v, id); if (!f) return { video: v, newId: null };
  const copy: VClip = { ...f.clip, id: uid("clip"), start: clipEnd(f.clip) };
  delete copy.transition;
  const placed = placeClip(v, f.track.id, copy);
  return placed === v ? { video: v, newId: null } : { video: placed, newId: copy.id };
}

// ---------- Pistas ----------

export function addTrack(v: VideoProject, kind: "video" | "audio"): VideoProject {
  const n = v.tracks.filter((t) => t.kind === kind).length + 1;
  const track = newTrack(kind, n);
  if (kind === "video") {
    const lastVideo = v.tracks.map((t) => t.kind).lastIndexOf("video");
    const tracks = v.tracks.slice(); tracks.splice(lastVideo + 1, 0, track);
    return { ...v, tracks };
  }
  return { ...v, tracks: [...v.tracks, track] };
}

export function removeTrack(v: VideoProject, id: string): VideoProject {
  const t = v.tracks.find((x) => x.id === id);
  if (!t || v.tracks.filter((x) => x.kind === t.kind).length <= 1) return v;
  return { ...v, tracks: v.tracks.filter((x) => x.id !== id) };
}

export function updateTrack(v: VideoProject, id: string, patch: Partial<VTrack>): VideoProject {
  return mapTrack(v, id, (t) => ({ ...t, ...patch }));
}

// ---------- Imán (snapping) ----------

/** Tiempos a los que conviene "pegarse": inicio, cabezal y bordes de todos los clips (menos los excluidos). */
export function snapPoints(v: VideoProject, playhead: number, exclude: string[] = []): number[] {
  const pts = new Set<number>([0, round3(playhead), ...projectBeats(v, exclude), ...(v.markers ?? []).map((m) => round3(m.t))]);
  for (const t of v.tracks) for (const c of t.clips) { if (exclude.includes(c.id)) continue; pts.add(round3(c.start)); pts.add(round3(clipEnd(c))); }
  return [...pts].sort((a, b) => a - b);
}

/** Devuelve el punto más cercano dentro del umbral, o null. */
export function snapTo(t: number, points: number[], threshold: number): number | null {
  let best: number | null = null, bd = threshold;
  for (const p of points) { const d = Math.abs(p - t); if (d <= bd) { bd = d; best = p; } }
  return best;
}

/** Imán para arrastrar un clip: prueba pegar su inicio o su final. Devuelve el nuevo inicio. */
export function snapMove(start: number, duration: number, points: number[], threshold: number): { start: number; snapped: number | null } {
  const a = snapTo(start, points, threshold), b = snapTo(start + duration, points, threshold);
  const da = a === null ? Infinity : Math.abs(a - start), db = b === null ? Infinity : Math.abs(b - (start + duration));
  if (a === null && b === null) return { start, snapped: null };
  return da <= db ? { start: a!, snapped: a } : { start: b! - duration, snapped: b };
}

// ---------- Evaluación de un instante (vista previa y exportación comparten esto) ----------

/** Envolvente de fundidos del propio clip (0..1) en el tiempo `t` de la línea de tiempo. */
export function fadeEnvelope(c: VClip, t: number): number {
  const local = t - c.start; let g = 1;
  if (c.fadeIn > EPS && local < c.fadeIn) g = Math.min(g, clamp(local / c.fadeIn, 0, 1));
  const rem = clipEnd(c) - t;
  if (c.fadeOut > EPS && rem < c.fadeOut) g = Math.min(g, clamp(rem / c.fadeOut, 0, 1));
  return g;
}

/** Progreso (0..1) de la transición de entrada del clip en `t`; null si no está en transición. */
export function transitionProgress(c: VClip, t: number): number | null {
  if (!c.transition) return null;
  const p = (t - c.start) / c.transition.duration;
  return p >= 0 && p < 1 ? p : null;
}

/** Ganancia de audio del clip en `t`: volumen × fundidos × cruce de transiciones (potencia constante). */
export function audioGain(track: VTrack, c: VClip, t: number): number {
  if (track.muted) return 0;
  let g = clipValue(c, "volume", t) * fadeEnvelope(c, t);
  const p = transitionProgress(c, t);
  if (p !== null) g *= Math.sin((p * Math.PI) / 2);
  const next = track.clips.find((x) => x.transition && x.id !== c.id && x.start > c.start - EPS && x.start < clipEnd(c) - EPS && t >= x.start && t < clipEnd(c) + EPS);
  if (next) { const q = transitionProgress(next, t); if (q !== null) g *= Math.cos((q * Math.PI) / 2); }
  return g;
}

export interface FrameItem {
  track: VTrack;
  clip: VClip;
  /** tiempo dentro del medio fuente (s) */
  sourceTime: number;
  /** opacidad final (clip × fundidos × disolvencia × animación) */
  alpha: number;
  /** transformación del clip en este instante (con fotogramas clave aplicados) */
  xform: { x: number; y: number; scale: number; rotation: number };
  transition: { type: VTransitionType; progress: number } | null;
  /** Fotograma de la secuencia anidada (se compone aparte y se dibuja como una imagen). */
  nested?: FrameItem[];
}

/** Profundidad máxima de secuencias dentro de secuencias. */
export const MAX_NESTING = 4;

// ---------- Fotogramas clave de clips ----------

const CLIP_RANGE: Record<ClipProp, [number, number]> = { opacity: [0, 1], scale: [0.01, 8], x: [-20000, 20000], y: [-20000, 20000], rotation: [-3600, 3600], volume: [0, 2] };

/** Valor de la propiedad en el instante `t` del proyecto (animada o fija). */
export function clipValue(clip: VClip, prop: ClipProp, t: number): number {
  const tr = clip.keys?.[prop];
  return tr && tr.length ? Number(valueAtTrack(tr, t - clip.start)) : clip[prop];
}
export const isClipAnimated = (clip: VClip, prop: ClipProp) => !!clip.keys?.[prop]?.length;

function withKeys(clip: VClip, prop: ClipProp, tr: Keyframe[] | null): VClip {
  const { [prop]: _d, ...rest } = clip.keys ?? {};
  const keys: ClipKeys = tr && tr.length ? { ...rest, [prop]: tr } : rest;
  const { keys: _k, ...base } = clip;
  return Object.keys(keys).length ? { ...base, keys } : base;
}

/** Cambia un valor: si está animada crea/actualiza el fotograma en `t`; si no, cambia el valor fijo. */
export function setClipValue(c: VClip, prop: ClipProp, value: number, t: number, fps: number): VClip {
  const [lo, hi] = CLIP_RANGE[prop]; const val = clampNum(value, lo, hi);
  const tr = c.keys?.[prop];
  if (tr && tr.length) return withKeys(c, prop, upsertKey(tr, snapTime(clampNum(t - c.start, 0, c.duration), fps), val, fps));
  return { ...c, [prop]: val };
}

/** Aplica `fn` a un clip (ignora pistas bloqueadas). */
export function editClip(v: VideoProject, id: string, fn: (c: VClip) => VClip): VideoProject {
  const f = findClip(v, id);
  if (!f || f.track.locked) return v;
  return mapTrack(v, f.track.id, (tr) => ({ ...tr, clips: tr.clips.map((x) => (x.id === id ? fn(x) : x)) }));
}

/** Cronómetro: activa la animación (fotograma con el valor actual) o la desactiva (conserva el valor de `t`). */
export function toggleClipAnimated(c: VClip, prop: ClipProp, t: number, fps: number): VClip {
  const tr = c.keys?.[prop];
  if (tr && tr.length) return { ...withKeys(c, prop, null), [prop]: clipValue(c, prop, t) };
  return withKeys(c, prop, [newKeyframe(snapTime(clampNum(t - c.start, 0, c.duration), fps), c[prop])]);
}

/** Agrega o quita el fotograma del instante `t` con el valor actual. */
export function toggleClipKey(c: VClip, prop: ClipProp, t: number, fps: number): VClip {
  const tr = c.keys?.[prop] ?? []; const local = snapTime(clampNum(t - c.start, 0, c.duration), fps);
  const [left, hit] = removeKeyAt(tr, local, fps);
  if (hit) return left.length ? withKeys(c, prop, left) : { ...withKeys(c, prop, null), [prop]: Number(hit.v) };
  return withKeys(c, prop, upsertKey(tr, local, tr.length ? Number(valueAtTrack(tr, local)) : c[prop], fps));
}

/** Recorta la animación a la ventana local [from, to] y la re-basa a 0, conservando el valor en los bordes. */
function cropKeys(c: VClip, from: number, to: number): ClipKeys | undefined {
  if (!c.keys) return undefined;
  const out: ClipKeys = {};
  for (const p of CLIP_PROPS) {
    const tr = c.keys[p]; if (!tr?.length) continue;
    const at = (x: number) => Number(valueAtTrack(tr, x));
    const inner = tr.filter((k) => k.t > from + EPS && k.t <= to + EPS).map((k) => ({ ...k, t: round3(k.t - from) }));
    const ease = (tr.filter((k) => k.t <= from + EPS).pop() ?? tr[0]).ease;
    const lead: Keyframe = { id: uid("kf"), t: 0, v: at(from), ease };
    const tail: Keyframe[] = to - from > EPS && to < tr[tr.length - 1].t - EPS && !tr.some((k) => Math.abs(k.t - to) < EPS) ? [{ id: uid("kf"), t: round3(to - from), v: at(to), ease }] : [];
    out[p] = [lead, ...inner, ...tail];
  }
  return Object.keys(out).length ? out : undefined;
}

/** Palabras que quedan dentro de [from, to) del clip (tiempos locales), ya desplazadas a `from`. */
export function cropWords(words: ClipWord[] | undefined, from: number, to: number): ClipWord[] | undefined {
  const out = (words ?? [])
    .filter((w) => (w.start + w.end) / 2 >= from - EPS && (w.start + w.end) / 2 < to)
    .map((w) => ({ text: w.text, start: round3(Math.max(0, w.start - from)), end: round3(Math.min(to, w.end) - from) }));
  return out.length ? out : undefined;
}

function sanitizeWords(raw: any): ClipWord[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.slice(0, 200)
    .filter((w: any) => w && typeof w.text === "string" && Number.isFinite(w.start) && Number.isFinite(w.end) && w.start >= 0 && w.end >= w.start)
    .map((w: any): ClipWord => ({ start: w.start, end: w.end, text: w.text.slice(0, 100) }));
  return out.length ? out : undefined;
}

/** Valida los fotogramas de un clip leído de un archivo. */
function sanitizeKeys(raw: any): ClipKeys | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: ClipKeys = {};
  for (const p of CLIP_PROPS) {
    const arr = raw[p]; if (!Array.isArray(arr)) continue;
    const [lo, hi] = CLIP_RANGE[p];
    const ks: Keyframe[] = arr.filter((k: any) => k && Number.isFinite(k.t) && Number.isFinite(Number(k.v)))
      .map((k: any): Keyframe => ({ id: typeof k.id === "string" ? k.id : uid("kf"), t: Math.max(0, k.t), v: clampNum(Number(k.v), lo, hi), ease: k.ease === "hold" || (Array.isArray(k.ease) && k.ease.length === 4 && k.ease.every(Number.isFinite)) ? k.ease : [0.42, 0, 0.58, 1] }))
      .sort((a: Keyframe, b: Keyframe) => a.t - b.t);
    if (ks.length) out[p] = ks;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Capas visibles en `t`, de abajo hacia arriba (lo último se dibuja encima). */
export function frameAt(v: VideoProject, t: number, depth = 0, prefix = ""): FrameItem[] {
  const out: FrameItem[] = [];
  for (const track of v.tracks) {
    if (track.kind !== "video" || track.hidden) continue;
    for (const clip of sorted(track.clips)) {
      if (t < clip.start - EPS || t >= clipEnd(clip) - EPS) continue;
      const progress = transitionProgress(clip, t);
      let alpha = clipValue(clip, "opacity", t) * fadeEnvelope(clip, t);
      const kind = progress !== null ? clip.transition!.type : null;
      if (kind === "dissolve" || kind === "zoom" || kind === "giro") alpha *= progress!;
      else if (kind === "flash" && progress! < 0.5) alpha = 0;
      const inner = clip.kind === "sequence" && depth < MAX_NESTING ? v.sequences?.[clip.sequenceId ?? ""] : undefined;
      // Cada copia de una secuencia usa ids propios para sus reproductores.
      const nested = inner ? frameAt({ ...v, tracks: inner.tracks }, clipSourceTime(clip, t), depth + 1, `${prefix}${clip.id}/`) : undefined;
      out.push({ ...(nested ? { nested } : {}), track, clip: prefix ? { ...clip, id: prefix + clip.id } : clip, sourceTime: clipSourceTime(clip, t), alpha, xform: { x: clipValue(clip, "x", t), y: clipValue(clip, "y", t), scale: clipValue(clip, "scale", t), rotation: clipValue(clip, "rotation", t) }, transition: progress !== null ? { type: clip.transition!.type, progress } : null });
    }
  }
  return out;
}

/** Todos los elementos del fotograma, incluidos los de dentro de secuencias. */
export const flatItems = (items: FrameItem[]): FrameItem[] => items.flatMap((i) => (i.nested ? flatItems(i.nested) : [i]));

const expanded = new WeakMap<VTrack[], { sequences: VideoProject["sequences"]; tracks: VTrack[] }>();

/**
 * Pistas para el sonido: las de siempre más una pista virtual por cada pista de las secuencias anidadas,
 * con sus clips llevados a la hora, velocidad y volumen del clip que las contiene.
 */
export function audioTracks(v: VideoProject, depth = 0): VTrack[] {
  if (!v.sequences) return v.tracks;
  const hit = expanded.get(v.tracks);
  if (depth === 0 && hit?.sequences === v.sequences) return hit.tracks;
  const out = [...v.tracks];
  if (depth < MAX_NESTING) for (const track of v.tracks) for (const outer of track.clips) {
    const seq = outer.kind === "sequence" ? v.sequences[outer.sequenceId ?? ""] : undefined;
    if (!seq) continue;
    const sp = clipSpeed(outer), from = outer.in, to = outer.in + outer.duration * sp;
    for (const inner of audioTracks({ ...v, tracks: seq.tracks }, depth + 1)) {
      const clips = inner.clips.flatMap((c): VClip[] => {
        if (c.kind !== "media") return [];
        const a = Math.max(c.start, from), b = Math.min(clipEnd(c), to);
        if (b - a < MIN_CLIP / 2) return [];
        const speed = clamp(clipSpeed(c) * sp, MIN_SPEED, MAX_SPEED);
        const head = a - c.start < EPS, tail = clipEnd(c) - b < EPS;
        const start = outer.start + (a - from) / sp, duration = (b - a) / sp;
        const { transition: _t, curve: _c, speed: _s, ...rest } = c; void _t; void _c; void _s;
        return [{
          ...rest, id: `${outer.id}/${c.id}`, start, duration, in: clipSourceTime(c, a), ...(speed !== 1 ? { speed } : {}),
          volume: c.volume * outer.volume,
          fadeIn: a - from < EPS && outer.fadeIn ? Math.min(outer.fadeIn, duration) : head ? c.fadeIn / sp : 0,
          fadeOut: to - b < EPS && outer.fadeOut ? Math.min(outer.fadeOut, duration) : tail ? c.fadeOut / sp : 0,
        }];
      });
      if (clips.length) out.push({ ...inner, id: `${outer.id}/${inner.id}`, parent: track.parent ?? track.id, muted: track.muted || inner.muted, solo: false, clips });
    }
  }
  if (depth === 0) expanded.set(v.tracks, { sequences: v.sequences, tracks: out });
  return out;
}

/** Clips con sonido en `t` (video con audio y clips de audio), para reproducir y mezclar. */
export function audibleAt(v: VideoProject, t: number): { track: VTrack; clip: VClip; sourceTime: number; gain: number }[] {
  const out: { track: VTrack; clip: VClip; sourceTime: number; gain: number }[] = [];
  for (const track of audioTracks(v)) {
    if (track.muted) continue;
    for (const clip of track.clips) {
      if (clip.kind !== "media" || t < clip.start - EPS || t >= clipEnd(clip) - EPS) continue;
      const m = v.media[clip.mediaId ?? ""]; if (!m || !m.hasAudio || m.kind === "image") continue;
      out.push({ track, clip, sourceTime: clipSourceTime(clip, t), gain: audioGain(track, clip, t) * duckGain(v, track, t) });
    }
  }
  return out;
}

// ---------- Utilidades ----------

export function formatDuration(t: number): string {
  const s = Math.max(0, Math.round(t)); const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

function cleanTitle(t: TitleStyle): TitleStyle {
  const { runs, underline, lineHeight, letterSpacing, plate, ...plain } = t;
  const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;
  const lh = num(lineHeight, 0.5, 10), ls = num(letterSpacing, -200, 1000);
  const pw = num(plate?.width, 1, 20000), ph = num(plate?.height, 1, 20000), pr = num(plate?.radius, 0, 10000);
  const rest: TitleStyle = { ...cleanTypography(plain), ...(pw !== undefined && ph !== undefined ? { plate: { width: pw, height: ph, ...(pr ? { radius: pr } : {}) } } : {}), ...(underline === true ? { underline } : {}), ...(lh === undefined ? {} : { lineHeight: lh }), ...(ls === undefined ? {} : { letterSpacing: ls }) };
  const ok = sanitizeRuns(runs);
  return ok ? { ...rest, runs: ok } : rest;
}

/** Volumen y balance válidos; lo neutro no se guarda. */
function cleanMix(m: { volume?: unknown; pan?: unknown }): { volume?: number; pan?: number } {
  const n = (x: unknown, lo: number, hi: number, neutral: number) => typeof x === "number" && Number.isFinite(x) && clamp(x, lo, hi) !== neutral ? clamp(x, lo, hi) : undefined;
  const volume = n(m.volume, 0, 2, 1), pan = n(m.pan, -1, 1, 0);
  return { ...(volume !== undefined ? { volume } : {}), ...(pan !== undefined ? { pan } : {}) };
}

export function cleanMaster(raw: unknown): MasterMix | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const m: MasterMix = { ...cleanMix(raw as MasterMix), ...((raw as MasterMix).muted === true ? { muted: true } : {}) };
  return Object.keys(m).length ? m : undefined;
}

/** Cambia el volumen, balance, silencio o solo de una pista. */
export function setTrackMix(v: VideoProject, id: string, patch: { volume?: number; pan?: number; muted?: boolean; solo?: boolean }): VideoProject {
  return mapTrack(v, id, (t) => {
    const { volume, pan, solo, ...rest } = { ...t, ...patch };
    return { ...rest, ...cleanMix({ volume, pan }), ...(solo ? { solo: true } : {}) };
  });
}

export function setMaster(v: VideoProject, patch: MasterMix): VideoProject {
  const { master: _m, ...rest } = v; void _m;
  const master = cleanMaster({ ...v.master, ...patch });
  return master ? { ...rest, master } : rest;
}

export const hasSolo = (v: Pick<VideoProject, "tracks">) => v.tracks.some((t) => t.solo);

/** Ganancia y balance del canal de una pista (también de las virtuales de secuencias). Vista previa y exportación usan esto. */
export function trackMix(v: Pick<VideoProject, "tracks">, track: VTrack): { gain: number; pan: number } {
  const top = track.parent ? v.tracks.find((t) => t.id === track.parent) ?? track : track;
  const silent = top.muted || track.muted || (hasSolo(v) && !top.solo);
  const gain = silent ? 0 : (top.volume ?? 1) * (top === track ? 1 : track.volume ?? 1);
  return { gain, pan: clamp((top.pan ?? 0) + (top === track ? 0 : track.pan ?? 0), -1, 1) };
}

export function masterMix(v: Pick<VideoProject, "master">): { gain: number; pan: number } {
  return { gain: v.master?.muted ? 0 : v.master?.volume ?? 1, pan: v.master?.pan ?? 0 };
}

// ---------- Capas de ajuste ----------

export function newAdjustClip(start: number, duration: number, over: Partial<VClip> = {}): VClip {
  return {
    id: uid("clip"), kind: "adjust", mediaId: null, name: "Capa de ajuste", start: round3(start), duration: round3(Math.max(MIN_CLIP, duration)), in: 0,
    volume: 1, fadeIn: 0, fadeOut: 0, opacity: 1, x: 0, y: 0, scale: 1, rotation: 0, ...over,
  };
}

/**
 * Pone una capa de ajuste que cubre los clips dados (o `fallback`), en la primera pista libre por encima de todos ellos;
 * si no la hay, crea una justo encima para no afectar lo que ya estaba más arriba.
 */
export function addAdjustLayer(v: VideoProject, ids: string[], fallback: { start: number; duration: number }, over: Partial<VClip> = {}): { video: VideoProject; id: string } {
  const hit = v.tracks.flatMap((t, i) => (t.kind === "video" ? t.clips.filter((c) => ids.includes(c.id)).map((c) => ({ c, i })) : []));
  const start = hit.length ? Math.min(...hit.map((h) => h.c.start)) : Math.max(0, fallback.start);
  const end = hit.length ? Math.max(...hit.map((h) => clipEnd(h.c))) : start + fallback.duration;
  const clip = newAdjustClip(start, end - start, over);
  const videoIdx = v.tracks.map((t, i) => (t.kind === "video" ? i : -1)).filter((i) => i >= 0);
  const busy = (t: VTrack) => t.clips.some((c) => c.start < end - EPS && clipEnd(c) > start + EPS);
  // Sin selección, la capa va por encima de todo lo que se vea en ese tramo.
  const above = hit.length ? Math.max(...hit.map((h) => h.i)) : Math.max(-1, ...videoIdx.filter((i) => busy(v.tracks[i])));
  const free = videoIdx.find((i) => i > above && !v.tracks[i].locked && !v.tracks[i].subtitles && !busy(v.tracks[i]));
  if (free !== undefined) return { video: mapTrack(v, v.tracks[free].id, (t) => ({ ...t, clips: [...t.clips, clip] })), id: clip.id };
  const track = { ...newTrack("video", videoIdx.length + 1), clips: [clip] };
  const tracks = v.tracks.slice(); tracks.splice((above >= 0 ? above : Math.max(-1, ...videoIdx)) + 1, 0, track);
  return { video: { ...v, tracks }, id: clip.id };
}

/** Valida/repara las pistas leídas de un archivo. `fps` y medios los valida el reloj compartido. */
export function normalizeTracks(raw: any, fps = 30, media: Record<string, MediaItem> = {}): VTrack[] {
  const base = createVideoProject(fps, media);
  const tracks: VTrack[] = Array.isArray(raw?.tracks) && raw.tracks.length
    ? raw.tracks.map((t: any, i: number): VTrack => ({
      id: t.id ?? uid("trk"), name: t.name ?? `P${i + 1}`, kind: t.kind === "audio" ? "audio" : "video",
      muted: !!t.muted, hidden: !!t.hidden, locked: !!t.locked, ...cleanMix(t), ...(t.solo === true ? { solo: true } : {}), ...(t.subtitles === true && t.kind !== "audio" ? { subtitles: true } : {}), ...(t.voice === true && t.kind === "audio" ? { voice: true } : {}),
      clips: (Array.isArray(t.clips) ? t.clips : []).map((c: any): VClip => ({
        kind: "media", mediaId: null, name: "Clip", start: 0, duration: 1, in: 0, volume: 1, fadeIn: 0, fadeOut: 0,
        opacity: 1, x: 0, y: 0, scale: 1, rotation: 0, ...c, id: c.id ?? uid("clip"), keys: sanitizeKeys(c.keys), reverse: c.reverse === true && c.kind !== "title" ? true : undefined, curve: c.kind !== "title" ? sanitizeCurve(c.curve) : undefined, lut: sanitizeClipLut(c.lut), blend: sanitizeBlend(c.blend), crop: sanitizeCrop(c.crop), chroma: sanitizeChroma(c.chroma), stabilize: c.kind !== "title" ? sanitizeStabilize(c.stabilize) : undefined, tracker: c.kind === "media" ? sanitizeTracker(c.tracker) : undefined, roto: c.kind !== "title" ? sanitizeRoto(c.roto) : undefined, audioFx: sanitizeAudioFx(c.audioFx), speech: normalizeClipSpeech(c.speech), words: sanitizeWords(c.words), caption: c.kind === "title" ? sanitizeCaption(c.caption) : undefined, enter: sanitizeEnter(c.enter), loop: sanitizeLoop(c.loop), beats: c.kind !== "title" ? sanitizeBeats(c.beats) : undefined, multicam: c.kind !== "title" ? sanitizeMulticam(c.multicam) : undefined,
        ...(c.title ? { title: cleanTitle(c.title) } : {}),
      })),
    }))
    : base.tracks;
  return normalizeAll({ fps, media, tracks }).tracks;
}
