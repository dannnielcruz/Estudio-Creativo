import { create } from "zustand";
import {
  addSubtitleTrack, addCue, charsPerLine, cueClips, getVideo, mergeCue, removeCue, setCues, setCueText, setCueTimes, splitCue, styleCues,
  subtitleTracks, trackStyle, updateVideo, wordsToCues, type CueStyle, type TitleStyle, type VideoProject, type VTrack, type Word,
} from "@estudio/document";
import { beginTask, withTask } from "../../busy";
import { useApp } from "../../store";
import { edit, player, useVideo } from "../videoStore";
import { audioJobs, createMixer, isSilent, jobsEnd, quietCut, RATE } from "./audio";
import { cancelSpeech, deleteModel, downloadModel, listModels, releaseSpeech, transcribeChunk, type ModelId, type ModelState } from "./engine";

const CHUNK = 60;

interface SubsState {
  trackId: string | null;
  model: ModelId; language: string; source: string;
  models: ModelState[];
  download: { id: ModelId; bytes: number } | null;
  /** 0..1 mientras se transcribe. */
  progress: number | null;
  error: string;
  set(p: Partial<SubsState>): void;
}

const PREFS = "estudio.subtitulos.v1";
const prefs = (): Partial<Pick<SubsState, "model" | "language">> => { try { return JSON.parse(localStorage.getItem(PREFS) ?? "{}"); } catch { return {}; } };

export const useSubs = create<SubsState>((set) => ({
  trackId: null, model: "small", language: "es", source: "", models: [], download: null, progress: null, error: "",
  ...prefs(),
  set: (p) => {
    set(p);
    if (p.model || p.language) { const s = useSubs.getState(); localStorage.setItem(PREFS, JSON.stringify({ model: s.model, language: s.language })); }
  },
}));

const app = () => useApp.getState();
const video = () => getVideo(app().doc!);
const size = () => ({ w: app().doc!.width, h: app().doc!.height });

/** La pista de subtítulos activa (la elegida o la primera). */
export function activeTrack(v: VideoProject, id = useSubs.getState().trackId): VTrack | undefined {
  const all = subtitleTracks(v);
  return all.find((t) => t.id === id) ?? all[0];
}
const style = (track?: VTrack): CueStyle => trackStyle(track, size().w, size().h);
const maxChars = (track?: VTrack) => charsPerLine(size().w, style(track).title.fontSize ?? 54);

export function newSubtitleTrack() {
  let id = "";
  edit("Nueva pista de subtítulos", (v) => { const r = addSubtitleTrack(v); id = r.id; return r.video; });
  useSubs.getState().set({ trackId: id });
}

/** Añade una línea en el cabezal; crea la pista si no existe. */
export function addCueAtPlayhead(text?: string, over?: Partial<TitleStyle>) {
  let trackId = "", clipId: string | null = null;
  edit("Añadir subtítulo", (v) => {
    let cur = v, t = activeTrack(cur);
    if (!t) { const r = addSubtitleTrack(cur); cur = r.video; t = cur.tracks.find((x) => x.id === r.id)!; }
    trackId = t.id;
    const st = style(t);
    const r = addCue(cur, t.id, player.time, over && !cueClips(t).length ? { ...st, title: { ...st.title, ...over } } : st, text);
    clipId = r.id;
    return r.id ? r.video : v;
  });
  if (!clipId) { app().toast("La pista de subtítulos está bloqueada.", "info"); return; }
  useSubs.getState().set({ trackId });
  useVideo.setState({ selected: [clipId] });
}

export const cueActions = {
  text: (id: string, text: string) => edit("Editar subtítulo", (v) => setCueText(v, id, text)),
  times: (id: string, start: number, end: number) => edit("Tiempos del subtítulo", (v) => setCueTimes(v, id, start, end)),
  split: (id: string, at?: number) => edit("Dividir subtítulo", (v) => splitCue(v, id, at, player.time)),
  merge: (id: string) => edit("Unir subtítulos", (v) => mergeCue(v, id, maxChars(activeTrack(v)))),
  remove: (id: string) => edit("Borrar subtítulo", (v) => removeCue(v, id)),
  /** El selector de color cambia en vivo; todo el arrastre es un solo paso de deshacer. */
  color: (trackId: string, color: string) => { app().preview((d) => updateVideo(d, (v) => styleCues(v, trackId, { color }))); player.refresh(); },
  endColor: () => { app().endPreview("Estilo de subtítulos"); setTimeout(() => player.refresh(), 0); },
  style: (trackId: string, title: Partial<Omit<TitleStyle, "text">>, y?: number) => edit("Estilo de subtítulos", (v) => styleCues(v, trackId, title, y)),
};

// ---------- Modelos ----------
export async function refreshModels() {
  try { useSubs.getState().set({ models: await listModels() }); }
  catch (e) { useSubs.getState().set({ error: String(e) }); }
}
export async function getModel(id: ModelId) {
  const s = useSubs.getState();
  if (s.download) return;
  s.set({ download: { id, bytes: 0 }, error: "" });
  try { await withTask("la descarga del modelo de subtítulos", () => downloadModel(id, (bytes) => useSubs.getState().set({ download: { id, bytes } }))); }
  catch (e) { if (String(e) !== "cancelado") useSubs.getState().set({ error: String(e) }); }
  useSubs.getState().set({ download: null });
  await refreshModels();
}
export async function dropModel(id: ModelId) {
  try { await deleteModel(id); } catch (e) { useSubs.getState().set({ error: String(e) }); }
  await refreshModels();
}

// ---------- Transcripción ----------
let cancelled = false;
export function cancelTranscription() { cancelled = true; void cancelSpeech(); }
export const cancelDownload = () => void cancelSpeech();

/** Escucha la línea de tiempo y escribe los subtítulos en la pista activa (o en una nueva). Se deshace de una vez. */
export async function transcribe() {
  const s = useSubs.getState();
  if (s.progress !== null || !app().doc) return;
  const docId = app().doc!.id;
  const source = s.source && video().tracks.some((t) => t.id === s.source) ? s.source : null;
  const jobs = audioJobs(video(), source);
  if (!jobs.length) { s.set({ error: "No hay audio que escuchar: pon en la línea de tiempo un video o audio con sonido (y sin silenciar)." }); return; }
  player.pause();
  cancelled = false;
  s.set({ progress: 0, error: "" });
  const done = beginTask("una transcripción de subtítulos"); // no actualizar la app a medias (ADR 0066)
  try {
    const mix = createMixer(jobs);
    const end = jobsEnd(jobs);
    const words: Word[] = [];
    let from = Math.min(...jobs.map((j) => j.clip.start));
    const begin = from;
    let language = s.language, first = true;
    while (from < end - 0.05 && !cancelled) {
      let audio = await mix(from, Math.min(end, from + CHUNK));
      if (from + CHUNK < end) audio = audio.subarray(0, quietCut(audio));
      if (!isSilent(audio)) {
        const r = await transcribeChunk(audio, s.model, language, first);
        first = false;
        if (language === "auto" && r.words.length) language = r.language;
        words.push(...r.words.map((w) => ({ text: w.text, start: from + w.start, end: Math.min(end, from + w.end) })));
      }
      from += audio.length / RATE;
      useSubs.getState().set({ progress: Math.min(1, (from - begin) / Math.max(0.1, end - begin)) });
    }
    if (cancelled) return;
    if (app().doc?.id !== docId) { app().toast("Cambiaste de proyecto: los subtítulos no se añadieron.", "info"); return; }
    const track = activeTrack(video());
    if (track?.locked) { useSubs.getState().set({ error: "La pista de subtítulos está bloqueada." }); return; }
    const cues = wordsToCues(words, { maxChars: maxChars(track), fps: video().fps });
    if (!cues.length) { useSubs.getState().set({ error: "No se oyó ninguna frase. Revisa la pista elegida y el idioma." }); return; }
    let trackId = track?.id ?? "";
    app().commit("Subtítulos automáticos", (d) => updateVideo(d, (v) => {
      let cur = v;
      if (!trackId) { const r = addSubtitleTrack(cur); cur = r.video; trackId = r.id; }
      return setCues(cur, trackId, cues, style(track));
    }));
    useSubs.getState().set({ trackId });
    setTimeout(() => player.refresh(), 0);
    app().toast(`${cues.length} subtítulos creados. Revísalos y corrige lo que haga falta.`);
  } catch (e) {
    if (!cancelled && String(e) !== "cancelado") useSubs.getState().set({ error: String((e as Error).message ?? e) });
  } finally {
    done();
    useSubs.getState().set({ progress: null });
    void releaseSpeech().catch(() => {});
  }
}
