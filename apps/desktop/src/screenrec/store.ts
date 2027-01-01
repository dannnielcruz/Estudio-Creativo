/**
 * Grabar la pantalla para tutoriales y demos (ADR 0128). La grabación sigue aunque se cambie de modo o de proyecto,
 * siempre con un aviso a la vista; al terminar entra en Medios y en la línea de tiempo del proyecto donde empezó.
 * Solo la inicia la persona: no hay comando de agente y el sistema exige su permiso.
 */
import { create } from "zustand";
import { getVideo, newMediaClip, addMedia, addTrack, placeClip, clipEnd, type MediaItem, type VideoProject } from "@estudio/document";
import { useApp } from "../store";
import { beginTask } from "../busy";
import { runningInTauri, saveFile } from "../platform";
import { importMediaFile } from "../video/mediaStore";
import { edit, player, useVideo } from "../video/videoStore";
import { micError, useRecorder } from "../video/recorder/recordStore";
import { screenError, support, type Support } from "./system";
import { native } from "./native";

export type ScreenPhase = "closed" | "ready" | "asking" | "countdown" | "recording" | "saving";
const PREFS = "estudio.pantalla.grabar.v1";

interface Prefs { mic: boolean; sound: boolean; countdown: boolean; device: string }
const DEFAULTS: Prefs = { mic: true, sound: false, countdown: true, device: "" };
const loadPrefs = (): Prefs => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(PREFS) ?? "{}") }; } catch { return DEFAULTS; } };

interface State extends Prefs {
  phase: ScreenPhase;
  count: number;
  seconds: number;
  level: number;
  error: string;
  /** Lo que de verdad se está grabando (el sistema puede no dar el sonido). */
  withMic: boolean;
  withSound: boolean;
  devices: { id: string; label: string }[];
  /** Mac: pantallas y ventanas para elegir, y la elegida. */
  sources: [string, string][];
  source: string;
  set(p: Partial<Prefs>): void;
}

export const useScreenRec = create<State>((set, get) => ({
  ...loadPrefs(), phase: "closed", count: 0, seconds: 0, level: 0, error: "", withMic: false, withSound: false, devices: [], sources: [], source: "",
  set(p) {
    set(p);
    const { mic, sound, countdown, device } = get();
    try { localStorage.setItem(PREFS, JSON.stringify({ mic, sound, countdown, device })); } catch { /* sin almacenamiento */ }
  },
}));

export const deviceSupport = (): Support =>
  support(navigator.userAgent, runningInTauri(), !!navigator.mediaDevices?.getDisplayMedia && typeof MediaRecorder !== "undefined");

const put = useScreenRec.setState;
const toast = (m: string, kind: "info" | "error" = "info") => useApp.getState().toast(m, kind);

interface Session {
  docId: string;
  startAt: number;
  timer: number;
  streams: MediaStream[];
  recorder: MediaRecorder | null;
  chunks: Blob[];
  audio: AudioContext | null;
  end: () => void;
}
let session: Session | null = null;
/** Cambia en cada intento: al cancelar, lo que quedara pendiente se ignora. */
let attempt = 0;

export async function openScreenRecorder() {
  if (useScreenRec.getState().phase !== "closed" || useRecorder.getState().phase !== "closed") return;
  player.pause();
  put({ phase: "ready", error: deviceSupport().screen ? "" : "Este equipo no permite grabar la pantalla desde la app.", seconds: 0, level: 0 });
  if (deviceSupport().system === "mac" && deviceSupport().own) await loadSources();
  const all = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []) ?? [];
  put({ devices: all.filter((d) => d.kind === "audioinput" && d.deviceId && d.label).map((d) => ({ id: d.deviceId, label: d.label })) });
}

/** En Mac la app pregunta qué hay para grabar; sin permiso o con un macOS antiguo, lo explica. */
async function loadSources() {
  try {
    const sources = await native.sources();
    const kept = sources.find(([id]) => id === useScreenRec.getState().source);
    put({ sources, source: (kept ?? sources[0])?.[0] ?? "" });
  } catch (e) {
    put({ sources: [], source: "", error: String((e as Error)?.message ?? e) });
  }
}

function release() {
  const s = session; session = null;
  if (!s) return;
  window.clearInterval(s.timer);
  for (const stream of s.streams) for (const t of stream.getTracks()) t.stop();
  void s.audio?.close().catch(() => undefined);
  s.end();
}

/** Cierra sin guardar nada. */
export function cancelScreenRecording() {
  attempt++;
  if (session?.recorder && session.recorder.state !== "inactive") { session.recorder.onstop = null; session.recorder.stop(); }
  if (deviceSupport().own) void native.discard().catch(() => undefined);
  release();
  put({ phase: "closed" });
}

const newSession = (docId: string): Session => ({ docId, startAt: player.time, timer: 0, streams: [], recorder: null, chunks: [], audio: null, end: beginTask("una grabación de pantalla") });

const VIDEO_TYPES = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/mp4", "video/webm"];

async function countdown(mine: number): Promise<boolean> {
  for (let n = useScreenRec.getState().countdown ? 3 : 0; n > 0; n--) {
    put({ phase: "countdown", count: n });
    await new Promise((r) => setTimeout(r, 1000));
    if (mine !== attempt) return false;
  }
  return true;
}

/** Se llama directamente desde el botón: el sistema solo abre su selector tras un gesto de la persona. */
export async function startScreenRecording() {
  if (useScreenRec.getState().phase !== "ready") return;
  const doc = useApp.getState().doc; if (!doc) return;
  const can = deviceSupport(); if (!can.screen) return;
  const mine = ++attempt;
  const { mic, device } = useScreenRec.getState();
  const sound = useScreenRec.getState().sound && can.computerSound;
  if (can.own) return startNative(doc.id, mine, mic, sound, can.maxSeconds);

  put({ phase: "asking", error: "" });
  const s = (session = newSession(doc.id));
  // El contexto de audio se crea con el gesto todavía vigente.
  try { s.audio = new AudioContext(); } catch { /* sin mezcla */ }
  let screen: MediaStream;
  try {
    screen = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30 },
      audio: sound ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false,
    });
  } catch (e) {
    if (mine === attempt) { release(); put({ phase: "ready", error: screenError(e, can.system) }); }
    return;
  }
  if (mine !== attempt) { screen.getTracks().forEach((t) => t.stop()); return; }
  s.streams.push(screen);
  let voice: MediaStream | null = null;
  if (mic) {
    try {
      voice = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(device ? { deviceId: { ideal: device } } : {}) } });
    } catch (e) {
      if (mine === attempt) { release(); put({ phase: "ready", error: micError(e) + " También puedes grabar sin micrófono." }); }
      return;
    }
    if (mine !== attempt) { voice.getTracks().forEach((t) => t.stop()); return; }
    s.streams.push(voice);
  }
  // «Dejar de compartir» del sistema termina la toma.
  const video = screen.getVideoTracks()[0];
  video.addEventListener("ended", () => { if (mine !== attempt) return; if (useScreenRec.getState().phase === "recording") void stopScreenRecording(); else cancelScreenRecording(); });

  const hasSound = screen.getAudioTracks().length > 0;
  let audio: MediaStreamTrack[] = [];
  let analyser: AnalyserNode | null = null;
  const sources = [voice, hasSound ? screen : null].filter((x): x is MediaStream => !!x);
  if (sources.length && s.audio) {
    // Micrófono y sonido del equipo en una sola pista.
    void s.audio.resume();
    const out = s.audio.createMediaStreamDestination();
    analyser = s.audio.createAnalyser(); analyser.fftSize = 512;
    for (const src of sources) { const node = s.audio.createMediaStreamSource(src); node.connect(out); node.connect(analyser); }
    audio = out.stream.getAudioTracks();
  } else audio = sources.flatMap((x) => x.getAudioTracks()).slice(0, 1);

  if (!(await countdown(mine))) return;
  const type = VIDEO_TYPES.find((t) => MediaRecorder.isTypeSupported?.(t));
  const recorder = new MediaRecorder(new MediaStream([video, ...audio]), { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 4_000_000 });
  recorder.ondataavailable = (e) => { if (e.data.size) s.chunks.push(e.data); };
  s.recorder = recorder; s.startAt = player.time;
  recorder.start(1000);
  put({ phase: "recording", seconds: 0, level: 0, withMic: !!voice, withSound: hasSound });
  if (sound && !hasSound) toast("El sistema no entregó el sonido del equipo: la toma se graba sin él.", "error");
  const t0 = performance.now();
  const samples = new Uint8Array(analyser?.fftSize ?? 0);
  s.timer = window.setInterval(() => {
    let peak = 0;
    if (analyser) { analyser.getByteTimeDomainData(samples); for (const v of samples) peak = Math.max(peak, Math.abs(v - 128) / 128); }
    const seconds = (performance.now() - t0) / 1000;
    put({ seconds, level: peak });
    if (seconds >= can.maxSeconds) { toast(`La grabación llegó al máximo de ${can.maxSeconds / 60} minutos y se guardó.`); void stopScreenRecording(); }
  }, 200);
}

// ---------- Tablet y Mac ----------

async function startNative(docId: string, mine: number, mic: boolean, sound: boolean, maxSeconds: number) {
  put({ phase: "asking", error: "" });
  try {
    if (!(await countdown(mine))) return;
    put({ phase: "asking" });
    await native.start(useScreenRec.getState().source, mic, sound, maxSeconds);
  } catch (e) {
    if (mine === attempt) put({ phase: "ready", error: String((e as Error)?.message ?? e) });
    return;
  }
  if (mine !== attempt) return;
  session = newSession(docId);
  watchNative(mine);
}

/** La grabación propia vive fuera de la vista web: aquí solo se le pregunta cómo va. */
function watchNative(mine: number) {
  const s = session!;
  let busy = false;
  s.timer = window.setInterval(async () => {
    if (busy || mine !== attempt) return; busy = true;
    try {
      const st = await native.status();
      if (mine !== attempt) return;
      if (st.state === "recording" && useScreenRec.getState().phase !== "saving") put({ phase: "recording", seconds: st.seconds, level: st.level, withMic: st.mic, withSound: st.sound });
      else if (st.state === "recording") return;
      else if (st.state === "done") { window.clearInterval(s.timer); await finishNative(st.size, mine); }
      else if (st.state === "error" || st.state === "idle") {
        release(); put({ phase: "ready", error: st.error || "No se grabó nada." });
      }
    } catch { /* se vuelve a preguntar */ } finally { busy = false; }
  }, 500);
}

async function finishNative(size: number, mine: number) {
  put({ phase: "saving" });
  try {
    await deliver(await native.read(size), "mp4");
    await native.discard();
  } catch (e) {
    toast((e as Error).message || "No se pudo guardar la grabación.", "error");
  } finally {
    release();
    if (mine === attempt) put({ phase: "closed" });
  }
}

/** Al abrir la app en la tablet o el Mac: si quedó una grabación en marcha o sin recoger, se recupera. */
export async function resumeNative() {
  if (!deviceSupport().own || session) return;
  const st = await native.status().catch(() => null);
  const doc = useApp.getState().doc;
  if (!st || !doc || (st.state !== "recording" && st.state !== "done")) return;
  session = newSession(doc.id);
  put({ phase: "recording", seconds: st.seconds, level: 0, withMic: st.mic, withSound: st.sound, error: "" });
  watchNative(++attempt);
}

// ---------- Fin ----------

/** La grabación del navegador no trae duración ni índice: se reempaqueta, sin recodificar, para poder recortarla. */
async function remux(blob: Blob): Promise<{ blob: Blob; ext: "mp4" | "webm" }> {
  const ext = blob.type.includes("mp4") ? "mp4" : "webm";
  try {
    const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, WebMOutputFormat } = await import("mediabunny");
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    const target = new BufferTarget();
    const output = new Output({ format: ext === "mp4" ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
    const conversion = await Conversion.init({ input, output });
    if (!conversion.isValid) return { blob, ext };
    await conversion.execute();
    return { blob: new Blob([target.buffer!], { type: `video/${ext}` }), ext };
  } catch {
    return { blob, ext };
  }
}

/** Coloca la toma en la primera pista de video libre en ese tramo; si no hay, crea una. */
export function placeRecording(v: VideoProject, item: MediaItem, at: number): VideoProject {
  let next = addMedia(v, item);
  const clip = newMediaClip(item, at);
  let track = next.tracks.find((t) => t.kind === "video" && !t.locked && !t.subtitles && !t.clips.some((c) => c.start < at + clip.duration - 0.05 && clipEnd(c) > at + 0.05));
  if (!track) {
    next = addTrack(next, "video");
    track = next.tracks.filter((t) => t.kind === "video").at(-1)!;
  }
  return placeClip(next, track.id, clip);
}

async function deliver(blob: Blob, ext: string) {
  const s = session!;
  const when = new Date().toLocaleString("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const file = new File([blob], `Pantalla ${when.replace(/[.:,/]/g, "-")}.${ext}`, { type: `video/${ext}` });
  const asFile = () => saveFile({ blob: file, defaultName: file.name, filterName: "Video", extensions: [ext] });
  // Si ya es otro proyecto, o el archivo no se puede leer, la toma no se tira: se guarda aparte.
  if (useApp.getState().doc?.id !== s.docId) { await asFile(); return; }
  const item = await importMediaFile(file);
  if (!item) { await asFile(); return; }
  edit("Grabar pantalla", (v) => placeRecording(v, item, s.startAt));
  const added = getVideo(useApp.getState().doc!).tracks.flatMap((t) => t.clips).find((c) => c.mediaId === item.id);
  if (added) useVideo.setState({ selected: [added.id] });
  toast("La grabación de pantalla está en Medios y en la línea de tiempo de Video.");
}

export async function stopScreenRecording() {
  const s = session;
  if (!s || useScreenRec.getState().phase !== "recording") return;
  if (!s.recorder) { put({ phase: "saving" }); await native.stop().catch(() => undefined); return; }
  window.clearInterval(s.timer);
  put({ phase: "saving" });
  const mine = attempt;
  try {
    const raw = await new Promise<Blob>((resolve) => {
      const done = () => resolve(new Blob(s.chunks, { type: s.recorder!.mimeType || "video/webm" }));
      if (s.recorder!.state === "inactive") return done();
      s.recorder!.onstop = done;
      s.recorder!.stop();
    });
    for (const stream of s.streams) for (const t of stream.getTracks()) t.stop();
    if (!raw.size) throw new Error("La grabación salió vacía.");
    const { blob, ext } = await remux(raw);
    await deliver(blob, ext);
  } catch (e) {
    toast((e as Error).message || "No se pudo guardar la grabación.", "error");
  } finally {
    release();
    if (mine === attempt) put({ phase: "closed" });
  }
}
