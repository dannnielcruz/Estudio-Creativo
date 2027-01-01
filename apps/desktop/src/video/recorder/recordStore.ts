/**
 * Grabar la voz con el micrófono sobre el video. La toma se convierte a WAV (se oye igual en Mac, Windows y
 * tablet), entra en Medios y queda como clip en una pista de voz, donde empezó el cabezal.
 */
import { create } from "zustand";
import { addMedia, addTrack, clipEnd, getVideo, newMediaClip, placeClip, updateTrack, type MediaItem, type VideoProject } from "@estudio/document";
import { useApp } from "../../store";
import { beginTask } from "../../busy";
import { saveFile } from "../../platform";
import { encodeWav } from "../export";
import { decodeBlob, importMediaFile } from "../mediaStore";
import { edit, player, useVideo } from "../videoStore";

export type RecordPhase = "closed" | "ready" | "asking" | "countdown" | "recording" | "saving";
export const MAX_SECONDS = 30 * 60;
const PREFS = "estudio.voz.grabar.v1";

interface Prefs { device: string; countdown: boolean; follow: boolean; silence: boolean }
const DEFAULTS: Prefs = { device: "", countdown: true, follow: true, silence: true };
const loadPrefs = (): Prefs => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS) ?? "{}") }; } catch { return DEFAULTS; } };

interface RecordState extends Prefs {
  phase: RecordPhase;
  count: number;
  seconds: number;
  level: number;
  error: string;
  devices: { id: string; label: string }[];
  set(p: Partial<Prefs>): void;
}

export const useRecorder = create<RecordState>((set, get) => ({
  ...loadPrefs(), phase: "closed", count: 0, seconds: 0, level: 0, error: "", devices: [],
  set(p) {
    set(p);
    const { device, countdown, follow, silence } = get();
    try { localStorage.setItem(PREFS, JSON.stringify({ device, countdown, follow, silence })); } catch { /* sin almacenamiento */ }
  },
}));

/** Lo que hay abierto mientras se graba. */
interface Session {
  stream: MediaStream;
  recorder: MediaRecorder;
  chunks: Blob[];
  meter: AudioContext | null;
  timer: number;
  startAt: number;
  docId: string;
  end: () => void;
}
let session: Session | null = null;
/** Cambia en cada intento: al cancelar, lo que quedara pendiente se ignora. */
let attempt = 0;

const put = useRecorder.setState;
const toast = (m: string, kind: "info" | "error" = "info") => useApp.getState().toast(m, kind);

/** Qué hacer si el equipo no deja usar el micrófono, según dónde se esté. */
export function micError(e: unknown, ua = navigator.userAgent): string {
  const name = (e as { name?: string })?.name;
  if (name === "NotAllowedError" || name === "SecurityError") {
    const where = /Android/i.test(ua) ? "Ajustes → Apps → Estudio Creativo → Permisos → Micrófono"
      : /Mac/i.test(ua) ? "Ajustes del Sistema → Privacidad y seguridad → Micrófono"
      : /Windows/i.test(ua) ? "Configuración → Privacidad y seguridad → Micrófono"
      : "los permisos del sistema o del navegador";
    return `No hay permiso para usar el micrófono. Actívalo en ${where} y vuelve a intentarlo.`;
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No se encontró ningún micrófono. Conecta uno y vuelve a intentarlo.";
  if (name === "NotReadableError") return "Otra app está usando el micrófono. Ciérrala y vuelve a intentarlo.";
  return "No se pudo usar el micrófono.";
}

async function listDevices() {
  const all = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []) ?? [];
  put({ devices: all.filter((d) => d.kind === "audioinput" && d.deviceId && d.label).map((d) => ({ id: d.deviceId, label: d.label })) });
}

export function openRecorder() {
  if (useRecorder.getState().phase !== "closed") return;
  player.pause();
  put({ phase: "ready", error: "", seconds: 0, level: 0 });
  void listDevices();
}

function release() {
  const s = session; session = null;
  if (!s) return;
  window.clearInterval(s.timer);
  s.stream.getTracks().forEach((t) => t.stop());
  void s.meter?.close().catch(() => undefined);
  s.end();
}

function stopPlayback() { player.muted = false; player.pause(); }

/** Cierra sin guardar nada. */
export function cancelRecording() {
  attempt++;
  if (session && session.recorder.state !== "inactive") { session.recorder.onstop = null; session.recorder.stop(); }
  release();
  stopPlayback();
  put({ phase: "closed" });
}

const mimeType = () => ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((m) => MediaRecorder.isTypeSupported?.(m));

export async function startRecording() {
  if (useRecorder.getState().phase !== "ready") return;
  const doc = useApp.getState().doc; if (!doc) return;
  const mine = ++attempt;
  const { device, countdown, follow, silence } = useRecorder.getState();
  put({ phase: "asking", error: "" });
  let stream: MediaStream;
  try {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new Error("sin grabador");
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(device ? { deviceId: { ideal: device } } : {}) } });
  } catch (e) {
    if (mine === attempt) put({ phase: "ready", error: micError(e) });
    return;
  }
  if (mine !== attempt) { stream.getTracks().forEach((t) => t.stop()); return; }
  void listDevices(); // los nombres solo se conocen con el permiso dado
  const type = mimeType();
  const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  let meter: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  try {
    meter = new AudioContext();
    analyser = meter.createAnalyser(); analyser.fftSize = 512;
    meter.createMediaStreamSource(stream).connect(analyser);
  } catch { /* sin medidor */ }
  session = { stream, recorder, chunks, meter, timer: 0, startAt: 0, docId: doc.id, end: beginTask("una grabación de voz") };

  for (let n = countdown ? 3 : 0; n > 0; n--) {
    put({ phase: "countdown", count: n });
    await new Promise((r) => setTimeout(r, 1000));
    if (mine !== attempt) return;
  }
  const s = session; if (!s) return;
  s.startAt = player.time;
  recorder.start(1000);
  const t0 = performance.now();
  if (follow) { player.muted = silence; player.play(1, 1); }
  put({ phase: "recording", seconds: 0 });
  const samples = new Uint8Array(analyser?.fftSize ?? 0);
  s.timer = window.setInterval(() => {
    let peak = 0;
    if (analyser) { analyser.getByteTimeDomainData(samples); for (const v of samples) peak = Math.max(peak, Math.abs(v - 128) / 128); }
    const seconds = (performance.now() - t0) / 1000;
    put({ seconds, level: peak });
    if (seconds >= MAX_SECONDS) { toast("La grabación llegó al máximo de 30 minutos y se guardó."); void stopRecording(); }
  }, 100);
}

/** Mezcla a un canal: una voz no necesita dos y ocupa la mitad. */
function mono(buf: AudioBuffer): AudioBuffer {
  if (buf.numberOfChannels === 1) return buf;
  const out = new AudioBuffer({ length: buf.length, numberOfChannels: 1, sampleRate: buf.sampleRate });
  const d = out.getChannelData(0);
  for (let c = 0; c < buf.numberOfChannels; c++) { const src = buf.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] += src[i] / buf.numberOfChannels; }
  return out;
}

/** Coloca la toma en la primera pista de voz libre en ese tramo; si no hay, crea una. */
export function placeVoice(v: VideoProject, item: MediaItem, at: number): VideoProject {
  let next = addMedia(v, item);
  const clip = newMediaClip(item, at);
  let track = next.tracks.find((t) => t.kind === "audio" && t.voice && !t.locked && !t.clips.some((c) => c.start < at + clip.duration - 0.05 && clipEnd(c) > at + 0.05));
  if (!track) {
    next = addTrack(next, "audio");
    const added = next.tracks.filter((t) => t.kind === "audio").at(-1)!;
    next = updateTrack(next, added.id, { voice: true, name: `Voz ${next.tracks.filter((t) => t.voice).length + 1}` });
    track = next.tracks.find((t) => t.id === added.id)!;
  }
  return placeClip(next, track.id, clip);
}

export async function stopRecording() {
  const s = session;
  if (!s || useRecorder.getState().phase !== "recording") return;
  window.clearInterval(s.timer);
  put({ phase: "saving" });
  stopPlayback();
  const mine = attempt;
  try {
    const blob = await new Promise<Blob>((resolve) => {
      s.recorder.onstop = () => resolve(new Blob(s.chunks, { type: s.recorder.mimeType || "audio/webm" }));
      s.recorder.stop();
    });
    s.stream.getTracks().forEach((t) => t.stop());
    const audio = mono(await decodeBlob(blob));
    if (audio.duration < 0.2) throw new Error("La grabación salió vacía. Revisa que el micrófono no esté silenciado.");
    const when = new Date().toLocaleString("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const file = new File([encodeWav(audio) as BlobPart], `Voz ${when.replace(/[.:,/]/g, "-")}.wav`, { type: "audio/wav" });
    if (useApp.getState().doc?.id !== s.docId) {
      // Se cambió de proyecto a media grabación (menú del sistema): la toma no se tira.
      await saveFile({ blob: file, defaultName: file.name, filterName: "Audio WAV", extensions: ["wav"] });
      return;
    }
    const item = await importMediaFile(file);
    if (!item) throw new Error("No se pudo leer la grabación.");
    edit("Grabar voz", (v) => placeVoice(v, item, s.startAt));
    const added = getVideo(useApp.getState().doc!).tracks.flatMap((t) => t.clips).find((c) => c.mediaId === item.id);
    if (added) useVideo.setState({ selected: [added.id] });
    toast("Grabación añadida a la línea de tiempo.");
  } catch (e) {
    toast((e as Error).message || "No se pudo guardar la grabación.", "error");
  } finally {
    release();
    if (mine === attempt) put({ phase: "closed" });
  }
}
