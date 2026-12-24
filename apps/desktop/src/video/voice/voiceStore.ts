import { create } from "zustand";
import { beginTask, withTask } from "../../busy";
import {
  CONSENT_STATEMENT, DEFAULT_DUCK_DB, addSubtitleTrack, arrangeVoice, charsPerLine, emptyVoiceData, getVideo, joinSpeech, lineClip, lineState, pitchShift, removeLineAudio,
  setCues, setLineAudio, splitPauses, timelineWords, trackStyle, updateTrack, updateVideo, voiceCacheKey, voiceTrack, wavBytes, wordsToCues, uid,
  type ClipSpeech, type StudioDocument, type VideoProject, type VoiceData, type VoiceLine, type VoicePerson, type Word,
} from "@estudio/document";
import { useApp } from "../../store";
import { player, useVideo } from "../videoStore";
import { importMediaFile } from "../mediaStore";
import { forgetReferences, voiceBackend, voiceEngine, type InstallProgress, type VoiceStatus } from "./engine";

interface VoiceUi { busy: string | null; progress: string; error: string; selected: string; status: VoiceStatus | null; installing: InstallProgress | null; set(p: Partial<VoiceUi>): void }
export const useVoice = create<VoiceUi>((set) => ({ busy: null, progress: "", error: "", selected: "", status: null, installing: null, set: (p) => set(p) }));

const app = () => useApp.getState();
export const voiceData = (doc: StudioDocument): VoiceData => doc.voice ?? emptyVoiceData();

/** Cambia guion y línea de tiempo en un solo paso de deshacer. */
function commit(label: string, data: (d: VoiceData) => VoiceData, video: (v: VideoProject, lines: VoiceLine[]) => VideoProject = (v) => v) {
  app().commit(label, (doc) => {
    const next = data(voiceData(doc));
    const out = updateVideo(doc, (v) => video(v, next.lines));
    return { ...out, voice: next.lines.length || next.voices.length ? next : undefined, updatedAt: Date.now() };
  });
  setTimeout(() => player.refresh(), 0);
}
const patchLines = (fn: (l: VoiceLine[]) => VoiceLine[]) => (d: VoiceData): VoiceData => ({ ...d, lines: fn(d.lines) });

export function addLine() {
  const d = voiceData(app().doc!), last = d.lines[d.lines.length - 1];
  const line: VoiceLine = { id: uid("line"), text: "", voice: last?.voice ?? d.voices[0]?.id ?? "", speed: last?.speed ?? 1, pitch: 0, pauseAfter: last?.pauseAfter ?? 0.4 };
  commit("Añadir frase", patchLines((l) => [...l, line]));
  useVoice.getState().set({ selected: line.id });
}
export function updateLine(id: string, patch: Partial<VoiceLine>) {
  commit("Editar frase", patchLines((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x))), "pauseAfter" in patch ? (v, lines) => arrangeVoice(v, lines) : undefined);
}
export function removeLine(id: string) {
  commit("Borrar frase", patchLines((l) => l.filter((x) => x.id !== id)), (v, lines) => arrangeVoice(removeLineAudio(v, id), lines));
}
export function moveLine(id: string, by: -1 | 1) {
  const lines = voiceData(app().doc!).lines, i = lines.findIndex((l) => l.id === id), j = i + by;
  if (i < 0 || j < 0 || j >= lines.length) return;
  const starts = lines.flatMap((l) => lineClip(getVideo(app().doc!), l.id)?.start ?? []);
  commit("Ordenar frases", patchLines((l) => { const out = [...l]; [out[i], out[j]] = [out[j], out[i]]; return out; }), (v, next) => arrangeVoice(v, next, starts.length ? Math.min(...starts) : undefined));
}

async function place(line: VoiceLine, file: File, speech: Omit<ClipSpeech, "lineId" | "key" | "voice">, engineId: string, words?: Word[]) {
  const item = await importMediaFile(file);
  if (!item) throw new Error("No se pudo leer el audio.");
  // Mientras se generaba, la frase pudo cambiar o borrarse: se guarda con la huella de lo que se generó.
  if (!voiceData(app().doc!).lines.some((l) => l.id === line.id)) return;
  const first = !voiceTrack(getVideo(app().doc!));
  commit("Voz de la frase", (d) => d, (v, lines) => {
    const current = lines.find((l) => l.id === line.id)!;
    const next = setLineAudio(v, lines, current, item, { ...speech, lineId: line.id, voice: line.voice, key: voiceCacheKey(line, engineId) }, words, player.time);
    return first && next !== v && !next.duckDb ? { ...next, duckDb: DEFAULT_DUCK_DB } : next;
  });
  requestAnimationFrame(showVoiceTrack);
}

/** La pista de voz suele quedar debajo de las demás: se desplaza la línea de tiempo para verla. */
function showVoiceTrack() {
  const name = voiceTrack(getVideo(app().doc!))?.name;
  const scroller = document.querySelector<HTMLElement>(".tl-scroll");
  const row = [...(scroller?.querySelectorAll<HTMLElement>(".tl-row") ?? [])].find((r) => r.dataset.track === name);
  if (!scroller || !row) return;
  const below = row.getBoundingClientRect().bottom - scroller.getBoundingClientRect().top - scroller.clientHeight;
  if (below > 0) scroller.scrollTop += below;
}

const engineNow = () => voiceEngine(useVoice.getState().status);
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function refreshStatus() {
  const backend = voiceBackend();
  if (!backend) return;
  try { useVoice.getState().set({ status: await backend.status() }); }
  catch (e) { useVoice.getState().set({ error: message(e) }); }
}

/** Descarga e instala el motor (una sola vez; varios GB). */
export async function installVoice() {
  const backend = voiceBackend();
  if (!backend || useVoice.getState().installing) return;
  useVoice.getState().set({ installing: { step: "herramienta", bytes: 0 }, error: "" });
  try { await withTask("la instalación de la voz", () => backend.install((installing) => useVoice.getState().set({ installing }))); }
  catch (e) { if (message(e) !== "cancelado") useVoice.getState().set({ error: message(e) }); }
  useVoice.getState().set({ installing: null });
  await refreshStatus();
}

export async function uninstallVoice() {
  const backend = voiceBackend();
  if (!backend) return;
  forgetReferences();
  try { await backend.remove(); }
  catch (e) { useVoice.getState().set({ error: message(e) }); }
  await refreshStatus();
}

export async function cancelVoice() { await voiceBackend()?.cancel(); }

async function generateOne(line: VoiceLine) {
  const engine = engineNow()!;
  const person = voiceData(app().doc!).voices.find((p) => p.id === line.voice);
  const parts = [];
  for (const seg of splitPauses(line.text)) {
    parts.push({ speech: await engine.generate(seg.text, { voice: line.voice, speed: line.speed, referenceMediaId: person?.referenceMediaId }), pauseAfter: seg.pauseAfter });
  }
  if (!parts.length) return;
  const out = joinSpeech(parts);
  out.samples = pitchShift(out.samples, out.rate, line.pitch);
  const name = `Voz - ${line.text.replace(/\[[^\]]*\]/g, "").trim().slice(0, 40)}.wav`;
  await place(line, new File([wavBytes(out.samples, out.rate)], name, { type: "audio/wav" }), { engine: engine.id, ...(person ? { cloned: true } : {}) }, engine.id, out.words);
}

/** Genera una frase, o (sin id) solo las que faltan o cambiaron. El audio grabado no se pisa. */
export async function generate(id?: string) {
  const engine = engineNow();
  if (!engine || useVoice.getState().busy) return;
  const v = getVideo(app().doc!), lines = voiceData(app().doc!).lines;
  const todo = lines.filter((l) => (id ? l.id === id : ["vacia", "cambio"].includes(lineState(v, l, engine.id))) && l.text.trim());
  const end = beginTask("la generación de voz"); // no actualizar la app a media generación (ADR 0066)
  try {
    for (const [i, l] of todo.entries()) {
      useVoice.getState().set({ busy: l.id, error: "", progress: `${i + 1} de ${todo.length}` });
      await generateOne(l);
    }
  } catch (e) {
    if (message(e) !== "cancelado") useVoice.getState().set({ error: message(e) });
  } finally {
    end();
    useVoice.getState().set({ busy: null, progress: "" });
    void refreshStatus(); // memoria libre y ritmo
  }
}

export async function importLineAudio(id: string, file: File) {
  const line = voiceData(app().doc!).lines.find((l) => l.id === id);
  if (!line) return;
  try { await place(line, file, { engine: "grabada" }, "grabada"); }
  catch (e) { useVoice.getState().set({ error: e instanceof Error ? e.message : String(e) }); }
}

/** Registra una voz clonada. Sin la casilla marcada no se guarda nada. */
export async function addVoice(input: { name: string; person: string; file: File; accepted: boolean }) {
  if (!input.accepted || !input.person.trim()) return false;
  const item = await importMediaFile(input.file);
  if (!item || !item.hasAudio) { app().toast("No se pudo leer esa grabación.", "error"); return false; }
  const person: VoicePerson = { id: uid("voz"), name: input.name.trim() || input.person.trim(), person: input.person.trim(), date: Date.now(), statement: CONSENT_STATEMENT, referenceMediaId: item.id };
  commit("Registrar voz", (d) => ({ ...d, voices: [...d.voices, person] }), (v) => ({ ...v, media: { ...v.media, [item.id]: item } }));
  return true;
}
export function removeVoice(id: string) {
  commit("Quitar voz", (d) => ({ voices: d.voices.filter((p) => p.id !== id), lines: d.lines.map((l) => (l.voice === id ? { ...l, voice: "" } : l)) }));
}

export function setDuck(db: number) {
  commit("Música bajo la voz", (d) => d, (v) => ({ ...v, duckDb: db || undefined }));
}
export function setVoiceFlag(trackId: string, voice: boolean) {
  commit("Pista de voz", (d) => d, (v) => updateTrack(v, trackId, { voice }));
}

/** Subtítulos con los tiempos del guion, en una pista nueva (se exportan como .srt desde Subtítulos). */
export function subtitlesFromScript() {
  const doc = app().doc!, words = timelineWords(getVideo(doc));
  if (!words.length) { app().toast("Primero genera la voz: los tiempos salen del audio."); return; }
  commit("Subtítulos del guion", (d) => d, (v) => {
    const r = addSubtitleTrack(v, "Subtítulos del guion");
    const style = trackStyle(undefined, doc.width, doc.height);
    return setCues(r.video, r.id, wordsToCues(words, { maxChars: charsPerLine(doc.width, style.title.fontSize ?? 54), fps: v.fps }), style);
  });
  useVideo.getState().set({ panel: "subs" });
}
