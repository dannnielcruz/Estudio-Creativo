import { useTextPreview } from "../textPreview";
import { create } from "zustand";
import {
  patchStyled, angleOffsets, createMulticam, switchAngle, syncLag, addLut, addMarker, removeMarker, formatSrt, importSubtitles, parseCube, parseSrt, setClipLut, subtitleCues,
  addAdjustLayer, setTrackMix, setMaster, type MasterMix, type StudioDocument, addMedia, addTrack, applyTransition, clipEnd, clipFitsTrack, createVideoProject, deleteClips, duplicateClip, findClip, nestClips, openSequence, closeSequence, unnestClip, getVideo, newMediaClip, newTitleClip,
  editClip, freezeFrame, setClipReverse, setClipCurve, type TimeCurve, formatTimecode, placeClip, rippleInsert, projectDuration, setClipValue, toggleClipAnimated, toggleClipKey, removeMedia, setClipSpeed, removeTrack, removeTransition, splitClip, updateClip, updateTrack, updateVideo,
  type ClipProp, type MediaItem, type TitleStyle, type VTransitionType, type VClip, type VideoProject,
} from "@estudio/document";
import { useApp } from "../store";
import { Player } from "./engine";
import { PEAKS_PER_SEC, ensurePeaks, importMediaFile, kindOfFile, peaksFor } from "./mediaStore";
import { withTask } from "../busy";

export type VideoTool = "select" | "razor";
export type VideoPanel = "media" | "titles" | "transitions" | "subs" | "stickers" | "voice";

interface VideoUi {
  time: number; playing: boolean;
  selected: string[];
  tool: VideoTool; snap: boolean; pps: number; panel: VideoPanel;
  missing: string[]; importing: number;
  /** El mezclador ocupa el lugar de las pistas. */
  mixerOpen: boolean;
  exportOpen: boolean;
  /** Guía de zonas seguras sobre la vista previa (id de formato social); "" = sin guía. No se exporta. */
  guides: string;
  /** Clip para el que se espera que se pulse un punto a seguir en la vista previa. */
  trackPick: string | null;
  /** Clip cuya máscara de rotoscopía se está dibujando sobre la vista previa. */
  rotoEdit: string | null;
  /** Avance del análisis de seguimiento (0..1) o null. */
  tracking: number | null;
  /** Entrada y salida marcadas para exportar solo un tramo (de la sesión, no se guarda). `null` = sin marcar. */
  range: { docId: string; in: number | null; out: number | null } | null;
  set(p: Partial<Omit<VideoUi, "set">>): void;
}

export const useVideo = create<VideoUi>((set) => ({
  time: 0, playing: false, selected: [], tool: "select", snap: true, pps: 60, panel: "media", missing: [], importing: 0, mixerOpen: false, exportOpen: false, guides: "", trackPick: null, tracking: null, rotoEdit: null, range: null,
  set: (p) => set(p),
}));

const video = (): VideoProject => { const d = useApp.getState().doc; return d ? getVideo(d) : createVideoProject(); };

export const player = new Player({
  project: video,
  size: () => { const d = useApp.getState().doc; const w = d?.width ?? 1920, h = d?.height ?? 1080; const k = Math.min(1, 1280 / w); return { w: Math.round(w * k) & ~1, h: Math.round(h * k) & ~1, projW: w }; },
  onTime: (t) => { if (useVideo.getState().time !== t) useVideo.setState({ time: t }); },
  onState: (playing) => useVideo.setState({ playing }),
});

// ---------- Transporte ----------
let rateIdx = 0; const RATES = [1, 2, 4];
export const transport = {
  toggle() { if (player.playing) player.pause(); else { rateIdx = 0; player.play(1, 1); } },
  pause() { player.pause(); },
  goto(t: number) { if (player.playing) player.pause(); void player.seek(t); },
  step(frames: number) { const fps = video().fps; transport.goto(Math.max(0, player.time + frames / fps)); },
  forward() { rateIdx = player.playing && player.direction === 1 ? Math.min(RATES.length - 1, rateIdx + 1) : 0; player.play(RATES[rateIdx], 1); },
  backward() { rateIdx = player.playing && player.direction === -1 ? Math.min(RATES.length - 1, rateIdx + 1) : 0; player.play(RATES[rateIdx], -1); },
  end() { transport.goto(projectDuration(video())); },
};

// ---------- Rango de exportación ----------

/** El tramo marcado, limitado al montaje; `null` si no hay ninguno o no recorta nada. */
export function activeRange(docId: string | undefined, range = useVideo.getState().range): { start: number; end: number } | null {
  if (!range || range.docId !== docId) return null;
  const dur = projectDuration(video());
  const start = Math.max(0, Math.min(dur, range.in ?? 0)), end = Math.max(0, Math.min(dur, range.out ?? dur));
  return end - start > 0.01 && (start > 0.001 || end < dur - 0.001) ? { start, end } : null;
}

/** Marca la entrada o la salida en el cabezal. Si queda al revés que la otra, la otra se quita. */
export function markRange(edge: "in" | "out") {
  const docId = useApp.getState().doc?.id; if (!docId) return;
  const cur = useVideo.getState().range; const r = cur?.docId === docId ? cur : { docId, in: null, out: null };
  const t = player.time;
  const next = edge === "in" ? { ...r, in: t, out: r.out !== null && r.out <= t ? null : r.out } : { ...r, out: t, in: r.in !== null && r.in >= t ? null : r.in };
  useVideo.setState({ range: next });
}
export const clearRange = () => useVideo.setState({ range: null });

// ---------- Edición (todo pasa por commit: deshacer/rehacer incluido) ----------
const app = () => useApp.getState();
const sel = () => useVideo.getState().selected;
const select = (ids: string[]) => useVideo.setState({ selected: ids });

export function edit(label: string, fn: (v: VideoProject) => VideoProject) {
  app().commit(label, (d) => updateVideo(d, fn));
  setTimeout(() => player.refresh(), 0);
}

/** Pista destino adecuada para un medio: la primera con hueco en `start`, o la primera del tipo. */
function trackFor(v: VideoProject, kind: "video" | "audio", start: number, duration: number): string {
  const tracks = v.tracks.filter((t) => t.kind === kind && !t.locked);
  const free = tracks.find((t) => !t.clips.some((c) => c.start < start + duration - 0.05 && clipEnd(c) > start + 0.05));
  return (free ?? tracks[0] ?? v.tracks.find((t) => t.kind === kind)!).id;
}

export async function importFiles(files: File[], opts: { addToTimeline?: boolean; at?: number } = {}) {
  const ui = useVideo.getState(); ui.set({ importing: ui.importing + files.length });
  const items: MediaItem[] = [];
  for (const f of files) {
    if (!kindOfFile(f)) { app().toast(`“${f.name}” no es un video, audio ni imagen compatible.`, "error"); continue; }
    const it = await importMediaFile(f);
    if (it) items.push(it); else app().toast(`No se pudo leer “${f.name}”. Prueba con MP4, MOV o WebM.`, "error");
    useVideo.setState((s) => ({ importing: Math.max(0, s.importing - 1) }));
  }
  if (!items.length) { useVideo.setState({ importing: 0 }); return; }
  edit(items.length > 1 ? "Importar medios" : "Importar medio", (v) => {
    let p = v; for (const it of items) p = addMedia(p, it);
    if (opts.addToTimeline) { let at = opts.at ?? player.time; for (const it of items) { const c = newMediaClip(it, at); p = placeClip(p, trackFor(p, it.kind === "audio" ? "audio" : "video", at, c.duration), c); at += c.duration; } }
    return p;
  });
  useVideo.setState({ importing: 0 });
  app().toast(items.length > 1 ? `${items.length} medios importados` : "Medio importado");
}

export function addToTimeline(mediaId: string, trackId?: string, at?: number) {
  const v = video(); const m = v.media[mediaId]; if (!m) return;
  const start = at ?? player.time; const c = newMediaClip(m, start);
  const want = v.tracks.find((t) => t.id === trackId);
  const tid = want && clipFitsTrack(v, c, want) ? want.id : trackFor(v, m.kind === "audio" ? "audio" : "video", start, c.duration);
  edit("Añadir clip", (p) => placeClip(p, tid, c));
  select([c.id]);
}

/** Inserta un medio en el cabezal abriendo hueco en todas las pistas (el resto se corre hacia adelante). */
export function insertAtPlayhead(mediaId: string, trackId?: string, at?: number) {
  const v = video(); const m = v.media[mediaId]; if (!m) return;
  const start = at ?? player.time; const c = newMediaClip(m, start);
  const want = v.tracks.find((t) => t.id === trackId);
  const tid = want && clipFitsTrack(v, c, want) ? want.id : trackFor(v, m.kind === "audio" ? "audio" : "video", start, c.duration);
  edit("Insertar clip", (p) => rippleInsert(p, tid, c));
  select([c.id]);
}

/** Congela el fotograma bajo el cabezal del clip seleccionado (o del de más arriba) durante `seconds`. */
export async function freezeAtPlayhead(seconds = 2) {
  const v = video(); const t = player.time;
  const under = v.tracks.filter((tr) => tr.kind === "video" && !tr.locked).flatMap((tr) => tr.clips.filter((c) => c.kind === "media" && v.media[c.mediaId ?? ""]?.kind === "video" && c.start <= t && clipEnd(c) > t));
  const clip = under.find((c) => sel().includes(c.id)) ?? under.at(-1);
  if (!clip) { app().toast("Coloca el cabezal sobre un clip de video para congelar su fotograma."); return; }
  const blob = await player.captureClip(clip.id, t);
  if (!blob) { app().toast("No se pudo leer el fotograma.", "error"); return; }
  const item = await importMediaFile(new File([blob], `Fotograma congelado ${formatTimecode(t, v.fps)}.png`, { type: "image/png" }));
  if (!item) { app().toast("No se pudo crear el fotograma congelado.", "error"); return; }
  edit("Congelar fotograma", (p) => freezeFrame(p, clip.id, t, item, seconds));
  app().toast(`Fotograma congelado ${seconds} s`);
}

export function deleteMedia(id: string) { edit("Quitar medio", (v) => removeMedia(v, id)); select(sel().filter((s) => !!findClip(video(), s))); }

export function splitAtPlayhead() {
  const v = video(); const t = player.time;
  const targets = sel().length ? sel() : v.tracks.flatMap((tr) => tr.clips.filter((c) => c.start < t && clipEnd(c) > t).map((c) => c.id));
  const ids: string[] = [];
  let did = false;
  edit("Cortar", (p) => { let cur = p; for (const id of targets) { const r = splitClip(cur, id, t); if (r.newId) { cur = r.video; ids.push(r.newId); did = true; } } return cur; });
  if (did) select(ids.length ? ids : sel()); else app().toast("Coloca el cabezal sobre un clip para cortarlo.");
}

export function splitClipAt(id: string, t: number) {
  let nid: string | null = null;
  edit("Cortar", (p) => { const r = splitClip(p, id, t); nid = r.newId; return r.video; });
  if (nid) select([nid]);
}

export function deleteSelected(ripple: boolean) {
  const ids = sel(); if (!ids.length) return;
  edit(ripple ? "Borrar y cerrar hueco" : "Borrar clip", (v) => deleteClips(v, ids, ripple)); select([]);
}

export function duplicateSelected() {
  const ids: string[] = [];
  edit("Duplicar clip", (v) => { let cur = v; for (const id of sel()) { const r = duplicateClip(cur, id); cur = r.video; if (r.newId) ids.push(r.newId); } return cur; });
  if (ids.length) select(ids);
}

export function patchClip(id: string, patch: Partial<VClip>, live = false, label = "Editar clip") {
  const fn = (d: any) => updateVideo(d, (v) => updateClip(v, id, patch));
  if (live) { app().preview(fn); player.refresh(); } else { app().commit(label, fn); setTimeout(() => player.refresh(), 0); }
}
/** Cambia una propiedad animable del clip en el cabezal (crea/actualiza fotograma si está animada). */
export function setClipProp(id: string, prop: ClipProp, value: number, live = false, label = "Editar clip") {
  const fps = video().fps; const t = player.time;
  const fn = (d: any) => updateVideo(d, (v) => editClip(v, id, (c) => setClipValue(c, prop, value, t, fps)));
  if (live) { app().preview(fn); player.refresh(); } else { app().commit(label, fn); setTimeout(() => player.refresh(), 0); }
}
export function toggleClipAnim(id: string, prop: ClipProp, key: boolean) {
  const fps = video().fps; const t = player.time;
  app().commit(key ? "Fotograma clave" : "Animar propiedad", (d: any) => updateVideo(d, (v) => editClip(v, id, (c) => (key ? toggleClipKey(c, prop, t, fps) : toggleClipAnimated(c, prop, t, fps)))));
  setTimeout(() => player.refresh(), 0);
}
/** Mezclador: cambios de una pista o de la salida general. `live` mientras se arrastra un control. */
function mix(fn: (v: VideoProject) => VideoProject, live: boolean, label: string) {
  const change = (d: StudioDocument) => updateVideo(d, fn);
  if (live) app().preview(change); else app().commit(label, change);
  setTimeout(() => player.refresh(), 0);
}
export const mixActions = {
  track: (id: string, patch: Parameters<typeof setTrackMix>[2], live = false, label = "Mezclador") => mix((v) => setTrackMix(v, id, patch), live, label),
  master: (patch: MasterMix, live = false, label = "Mezclador") => mix((v) => setMaster(v, patch), live, label),
};

/** Capa de ajuste sobre los clips elegidos (o 5 s desde el cabezal), lista para moverle el color. */
export function addAdjustment() {
  if (!app().doc) return;
  let id = "";
  edit("Capa de ajuste", (v) => { const r = addAdjustLayer(v, sel(), { start: player.time, duration: 5 }); id = r.id; return r.video; });
  if (id) { select([id]); useVideo.setState({ mixerOpen: false }); }
}

export const endPatch = (label: string) => { app().endPreview(label); setTimeout(() => player.refresh(), 0); };

export function patchTitle(id: string, patch: Partial<TitleStyle>, live = false) {
  const f = findClip(video(), id); if (!f?.clip.title) return;
  const title = patchStyled<TitleStyle>(f.clip.title, patch);
  // El nombre sigue al texto solo mientras nadie lo haya cambiado a mano.
  const auto = (text: string) => text.split("\n")[0].slice(0, 28) || "Título";
  const follows = patch.text !== undefined && (f.clip.name === auto(f.clip.title.text) || f.clip.name === "Título");
  patchClip(id, { title, name: follows ? auto(title.text) : f.clip.name }, live, "Editar título");
}

export function addTitle(style: Partial<TitleStyle> = {}, over: Partial<VClip> = {}, text = "Tu título") {
  const v = video(); const t = player.time;
  const c = newTitleClip(t, 4, { text, ...style }, over);
  const topVideo = [...v.tracks].reverse().find((tr) => tr.kind === "video" && !tr.locked);
  const tid = (topVideo && !topVideo.clips.some((x) => x.start < t + 3.95 && clipEnd(x) > t + 0.05)) ? topVideo.id : trackFor(v, "video", t, 4);
  edit("Añadir título", (p) => placeClip(p, tid, c)); select([c.id]);
}

export function setTransition(clipId: string, type: VTransitionType | null, duration = 1) {
  const v = video();
  if (type === null) { edit("Quitar transición", (p) => removeTransition(p, clipId)); return; }
  if (!applyTransition(v, clipId, type, duration)) { app().toast("La transición necesita otro clip pegado justo antes, en la misma pista."); return; }
  edit("Transición", (p) => applyTransition(p, clipId, type, duration) ?? p);
}

export const trackActions = {
  add: (kind: "video" | "audio") => edit(kind === "video" ? "Nueva pista de video" : "Nueva pista de audio", (v) => addTrack(v, kind)),
  remove: (id: string) => edit("Quitar pista", (v) => removeTrack(v, id)),
  patch: (id: string, p: Partial<{ muted: boolean; hidden: boolean; locked: boolean; name: string }>) => edit("Pista", (v) => updateTrack(v, id, p)),
};

/** Importa un archivo SRT como pista de subtítulos (títulos temporizados). */
export async function importSrt(file: File) {
  const cues = parseSrt(await file.text());
  if (!cues.length) { app().toast("No se encontraron subtítulos en ese archivo."); return; }
  const h = app().doc?.height ?? 1080;
  edit("Importar subtítulos", (v) => importSubtitles(v, cues, h, file.name.replace(/\.[^.]+$/, "") || "Subtítulos"));
  app().toast(`${cues.length} subtítulos importados en una pista nueva.`);
}

/** SRT con los títulos de las pistas de subtítulos; null si no hay. */
export function srtBlob(): Blob | null {
  const cues = subtitleCues(video());
  return cues.length ? new Blob([formatSrt(cues)], { type: "text/plain;charset=utf-8" }) : null;
}

/** Importa un `.cube` al proyecto y lo aplica al clip. */
export async function importLut(clipId: string, file: File) {
  let item;
  try { item = parseCube(await file.text(), file.name.replace(/\.[^.]+$/, "")); }
  catch (e) { app().toast((e as Error).message); return; }
  edit("Importar LUT", (v) => { const r = addLut(v, item); return setClipLut(r.video, clipId, { id: r.id, amount: 1 }); });
}
export function applyClipLut(clipId: string, lut: { id: string; amount: number } | null, live = false) {
  const fn = (d: any) => updateVideo(d, (v) => setClipLut(v, clipId, lut));
  if (live) { app().preview(fn); player.refresh(); } else { app().commit("LUT de color", fn); setTimeout(() => player.refresh(), 0); }
}

/** Marcador en el cabezal: lo crea o, si ya hay uno ahí, lo quita. */
export function toggleMarker() {
  const t = player.time, v = video();
  const here = (v.markers ?? []).find((m) => Math.abs(m.t - t) < 0.5 / v.fps + 0.02);
  edit(here ? "Quitar marcador" : "Marcador", (p) => ({ ...p, markers: here ? removeMarker(p.markers, here.id) : addMarker(p.markers, t, `Marcador ${(p.markers?.length ?? 0) + 1}`) }));
}
export function renameMarker(id: string, name: string) { edit("Renombrar marcador", (p) => ({ ...p, markers: (p.markers ?? []).map((m) => (m.id === id ? { ...m, name } : m)) })); }

/** Invierte (o endereza) los clips seleccionados; sin selección, el clip bajo el cabezal. */
export function reverseSelected(id?: string) {
  const v = video(); const t = player.time;
  const ids = id ? [id] : sel().length ? sel() : v.tracks.flatMap((tr) => tr.clips.filter((c) => c.kind === "media" && c.start <= t && clipEnd(c) > t).map((c) => c.id)).slice(-1);
  const clips = ids.map((i) => findClip(v, i)?.clip).filter((c): c is VClip => !!c && c.kind === "media" && v.media[c.mediaId ?? ""]?.kind !== "image");
  if (!clips.length) { app().toast("Selecciona un clip de video o audio para invertirlo."); return; }
  const on = !clips.every((c) => c.reverse);
  edit(on ? "Invertir clip" : "Quitar inversión", (p) => clips.reduce((acc, c) => setClipReverse(acc, c.id, on), p));
  setTimeout(() => player.refresh(), 0);
}
/** Fija la curva de remapeo de tiempo del clip (null = velocidad constante). */
export function setSpeedCurve(id: string, curve: TimeCurve | null, live = false) {
  const fn = (d: any) => updateVideo(d, (v) => setClipCurve(v, id, curve));
  if (live) { app().preview(fn); player.refresh(); } else { app().commit("Remapeo de tiempo", fn); setTimeout(() => player.refresh(), 0); }
}
export function setSpeed(id: string, speed: number) { edit("Velocidad del clip", (v) => setClipSpeed(v, id, speed)); }
export function setFps(fps: number) { edit("Cambiar fotogramas por segundo", (v) => ({ ...v, fps })); }

// Al probar una tipografía se repinta el fotograma.
useTextPreview.subscribe(() => { if (!player.playing) player.refresh(); });
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__video = { useVideo, player, edit };

// ---------- Estabilización ----------
// ---------- Secuencias anidadas ----------

export function nestSelected() {
  const r = nestClips(video(), sel());
  if (!r.clipId) return void app().toast("Selecciona al menos un clip de video o un título para agruparlo en una secuencia.", "info");
  edit("Agrupar en secuencia", () => r.video);
  select([r.clipId]);
}
export function openClipSequence(clipId: string) {
  const id = findClip(video(), clipId)?.clip.sequenceId; if (!id) return;
  player.pause(); select([]);
  edit("Abrir secuencia", (v) => openSequence(v, id));
  setTimeout(() => void player.seek(0), 0);
}
export function leaveSequence() {
  player.pause(); select([]);
  edit("Cerrar secuencia", closeSequence);
  setTimeout(() => void player.seek(0), 0);
}
export function unnestSelected() {
  const id = sel()[0]; if (!id) return;
  const r = unnestClip(video(), id);
  if (!r.ids.length) return;
  edit("Deshacer secuencia", () => r.video);
  select(r.ids);
}

export const stabState = { running: null as null | { clipId: string; abort: AbortController } };

/** Analiza el clip y le pone estabilización (se puede deshacer). `onProgress` 0..1. */
export async function stabilizeClip(clipId: string, onProgress: (v: number) => void): Promise<"ok" | "cancelled" | "error"> {
  return withTask("una estabilización de video", () => runStabilize(clipId, onProgress));
}

async function runStabilize(clipId: string, onProgress: (v: number) => void): Promise<"ok" | "cancelled" | "error"> {
  const f = findClip(video(), clipId); if (!f || f.clip.kind !== "media") return "error";
  const m = video().media[f.clip.mediaId ?? ""]; if (!m || m.kind !== "video") { app().toast("Solo se pueden estabilizar clips de video.", "info"); return "error"; }
  const abort = new AbortController(); stabState.running = { clipId, abort };
  try {
    const { analyzeClip, AnalysisCancelled } = await import("./stabilizeAnalyze");
    const { DEFAULT_STAB_SMOOTH } = await import("@estudio/document");
    try {
      const track = await analyzeClip(f.clip, m, onProgress, abort.signal);
      patchClip(clipId, { stabilize: { track, smooth: DEFAULT_STAB_SMOOTH, crop: true } }, false, "Estabilizar clip");
      return "ok";
    } catch (e) {
      if (e instanceof AnalysisCancelled) return "cancelled";
      app().toast((e as Error).message || "No se pudo analizar el clip.", "error"); return "error";
    }
  } finally { stabState.running = null; }
}
export const cancelStabilize = () => stabState.running?.abort.abort();

// ---------- Multicámara ----------

/** El clip multicámara que se ve en `t` (el de la pista más alta). */
export function multicamAt(t: number): VClip | null {
  const v = video();
  for (let i = v.tracks.length - 1; i >= 0; i--) {
    const track = v.tracks[i]; if (track.kind !== "video" || track.hidden) continue;
    const clip = track.clips.find((c) => c.multicam && c.start <= t + 1e-4 && clipEnd(c) > t);
    if (clip) return clip;
  }
  return null;
}

export function switchCamera(angle: number) {
  const t = player.time; const clip = multicamAt(t);
  if (!clip || angle === clip.multicam!.active || !clip.multicam!.angles[angle]) return false;
  const r = switchAngle(video(), clip.id, t, angle);
  app().commit("Cambiar de cámara", (d) => updateVideo(d, () => r.video));
  select([r.clipId]);
  // En marcha no se busca de nuevo: el reproductor toma el clip nuevo en el siguiente cuadro.
  if (!player.playing) setTimeout(() => player.refresh(), 0);
  return true;
}

export async function createMulticamFrom(mediaIds: string[], bySound: boolean) {
  const v = video(); const items = mediaIds.map((id) => v.media[id]).filter(Boolean);
  if (items.length < 2) return;
  let lags = items.map(() => 0);
  if (bySound) {
    await Promise.all(items.map((m) => ensurePeaks(m)));
    const ref = peaksFor(items[0].id);
    const found = items.map((m, i) => (i && ref && peaksFor(m.id) ? syncLag(ref, peaksFor(m.id)!, PEAKS_PER_SEC * 600) / PEAKS_PER_SEC : 0));
    if (found.every((l, i) => !i || l === 0)) app().toast("No se halló sonido en común: las cámaras quedan alineadas por el inicio.", "info");
    lags = found;
  }
  const offsets = angleOffsets(lags);
  const r = createMulticam(video(), items.map((m, i) => ({ mediaId: m.id, offset: offsets[i] })), player.time);
  if (!r.clipId) { app().toast("Las cámaras no coinciden en ningún momento.", "error"); return; }
  edit("Crear multicámara", () => r.video);
  select([r.clipId]);
}
