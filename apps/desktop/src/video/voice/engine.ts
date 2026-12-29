import { invokeBytes } from "../../ipcBytes";
import { estimateWords, joinSpeech, normalizeLoudness, splitSentences, spokenText, timeStretch, wavBytes, type Speech } from "@estudio/document";
import { runningInTauri } from "../../platform";
import { mediaBlob } from "../mediaStore";

/** Un motor de voz. El real es Chatterbox (backend en `src-tauri/src/voice.rs`); las pruebas pueden poner uno falso en `window.__voiceEngine`. */
export interface VoiceEngine {
  id: string;
  generate(text: string, opts: { voice: string; speed: number; referenceMediaId?: string }): Promise<Speech>;
}

export interface VoiceStatus { supported: boolean; installed: boolean; enoughMemory: boolean; lowMemory?: boolean; mode?: string | null; totalMemory: number; availableMemory: number }
export interface InstallProgress { step: "herramienta" | "python" | "bibliotecas" | "modelo"; bytes: number }

/** Lo que hace la app instalada en la computadora. En desarrollo se puede sustituir con `window.__voiceBackend`. */
export interface VoiceBackend {
  status(): Promise<VoiceStatus>;
  install(onProgress: (p: InstallProgress) => void): Promise<void>;
  reference(id: string, wav: Uint8Array): Promise<void>;
  generate(text: string, reference: string): Promise<ArrayBuffer>;
  cancel(): Promise<void>;
  release(): Promise<void>;
  remove(): Promise<void>;
}

const core = () => import("@tauri-apps/api/core");
const call = async <T>(cmd: string, args?: Record<string, unknown>) => (await core()).invoke<T>(cmd, args);
const native: VoiceBackend = {
  status: () => call("voice_status"),
  install: async (onProgress) => {
    const { Channel } = await core();
    const progress = new Channel<InstallProgress>();
    progress.onmessage = onProgress;
    await call("voice_install", { progress });
  },
  reference: async (id, wav) => { await invokeBytes("voice_reference", wav, { "x-id": id }); },
  generate: (text, reference) => call("voice_generate", { text, reference }),
  cancel: () => call("voice_cancel"),
  release: () => call("voice_release"),
  remove: () => call("voice_remove"),
};

/** En la tablet (también en DeX) no corre el motor de voz. */
export const onTablet = () => /Android/i.test(navigator.userAgent);

export function voiceBackend(): VoiceBackend | null {
  if (onTablet()) return null;
  const fake = import.meta.env.DEV ? (window as any).__voiceBackend : null;
  return fake ?? (runningInTauri() ? native : null);
}

const RATE = 24000;
const decode = async (data: ArrayBuffer) => {
  const audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data);
  return Float32Array.from(audio.getChannelData(0));
};

/** La grabación de referencia como la quiere el modelo: mono, sin silencio al principio y a volumen parejo. */
async function referenceWav(mediaId: string): Promise<Uint8Array> {
  const blob = mediaBlob(mediaId);
  if (!blob) throw new Error("Falta la grabación de esa voz. Vuelve a enlazar el medio o regístrala otra vez.");
  const all = await decode(await blob.arrayBuffer());
  const first = all.findIndex((s) => Math.abs(s) > 0.006);
  const samples = all.slice(Math.max(0, first), Math.max(0, first) + RATE * 30);
  normalizeLoudness([samples], RATE, -20);
  return wavBytes(samples, RATE);
}

/** El motor queda abierto unos minutos (cargarlo tarda) y luego devuelve la memoria. */
const sent = new Set<string>();
let idle: ReturnType<typeof setTimeout> | undefined;

/** Segundos que tarda cada segundo de voz en este equipo, medido con lo generado (depende del modo elegido). */
const PACE = "estudio.voz.ritmo";
let warm = false; // la primera frase carga el modelo: no cuenta para el ritmo
export function measuredPace(mode: string | null | undefined): number | null {
  try {
    const saved = JSON.parse(localStorage.getItem(PACE) ?? "null");
    return saved && saved.mode === (mode ?? "") && saved.pace > 0 ? saved.pace : null;
  } catch { return null; }
}
function note(mode: string | null | undefined, pace: number) {
  const before = measuredPace(mode);
  localStorage.setItem(PACE, JSON.stringify({ mode: mode ?? "", pace: before ? (before + pace) / 2 : pace }));
}

function chatterbox(backend: VoiceBackend, status: VoiceStatus): VoiceEngine {
  return {
    id: "chatterbox-es-mx",
    async generate(text, { speed, referenceMediaId }) {
      if (!referenceMediaId) throw new Error("Elige una voz con permiso para generar esta frase.");
      clearTimeout(idle);
      if (!sent.has(referenceMediaId)) { await backend.reference(referenceMediaId, await referenceWav(referenceMediaId)); sent.add(referenceMediaId); }
      const parts = [];
      for (const piece of splitSentences(text)) {
        const from = performance.now();
        let samples: Float32Array = await decode(await backend.generate(spokenText(piece), referenceMediaId));
        if (warm && samples.length) note(status.mode, (performance.now() - from) / 1000 / (samples.length / RATE));
        warm = true;
        samples = timeStretch(samples, RATE, 1 / speed); // el modelo no tiene velocidad propia
        parts.push({ speech: { samples, rate: RATE, words: estimateWords(piece, samples, RATE) }, pauseAfter: 0.15 });
      }
      // En un equipo de 8 GB la memoria se devuelve enseguida; con más, se deja listo unos minutos.
      idle = setTimeout(() => { sent.clear(); warm = false; void backend.release(); }, status.totalMemory < 9e9 ? 30_000 : 5 * 60_000);
      return joinSpeech(parts);
    },
  };
}

/** El motor listo para generar, o `null` si no hay o falta instalarlo. */
export function voiceEngine(status?: VoiceStatus | null): VoiceEngine | null {
  if (onTablet()) return null;
  const fake = import.meta.env.DEV ? (window as any).__voiceEngine : null;
  if (fake) return fake;
  const backend = voiceBackend();
  return backend && status?.installed ? chatterbox(backend, status) : null;
}

export function forgetReferences() { sent.clear(); warm = false; clearTimeout(idle); }
