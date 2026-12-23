/** Guion de voz que viaja en el proyecto (`doc.voice`), con el consentimiento de cada voz clonada. */
import type { VoiceLine } from "./script";
import type { Word } from "./types";

export interface VoicePerson {
  id: string;
  /** Nombre de la voz en la app. */
  name: string;
  /** Persona dueña de la voz. */
  person: string;
  /** Cuándo se registró el permiso (ms). */
  date: number;
  /** El texto que se aceptó, tal cual. */
  statement: string;
  /** Grabación de referencia, guardada como medio del proyecto. */
  referenceMediaId: string;
}

export interface VoiceData { lines: VoiceLine[]; voices: VoicePerson[] }

/** De qué frase del guion salió un clip y con qué se generó. */
export interface ClipSpeech {
  lineId: string;
  /** Huella de texto, voz y ajustes: si coincide, el audio sigue siendo válido. */
  key: string;
  /** Motor que lo generó, o `grabada` si es audio importado. */
  engine: string;
  voice: string;
  /** Voz clonada de una persona: al publicar hay que avisar que es generada con IA. */
  cloned?: boolean;
}

export const CONSENT_STATEMENT = "Tengo el permiso de esta persona para clonar su voz y usarla en mis videos.";
export const emptyVoiceData = (): VoiceData => ({ lines: [], voices: [] });

const rec = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown, fallback: number, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max).map(rec).filter((x): x is Record<string, unknown> => !!x && typeof x.id === "string" && !!x.id) : []);

export function normalizeVoiceData(raw: unknown): VoiceData | null {
  const d = rec(raw);
  if (!d) return null;
  const lines = list(d.lines, 2000).map((l) => ({
    id: text(l.id, 200), text: text(l.text, 2000), voice: text(l.voice, 200),
    speed: num(l.speed, 1, 0.5, 2), pitch: num(l.pitch, 0, -12, 12), pauseAfter: num(l.pauseAfter, 0, 0, 60),
  }));
  // Una voz sin permiso registrado no se conserva.
  const voices = list(d.voices, 100).filter((p) => text(p.person, 1) && text(p.statement, 1) && text(p.referenceMediaId, 1)).map((p) => ({
    id: text(p.id, 200), name: text(p.name, 200) || text(p.person, 200), person: text(p.person, 200),
    date: num(p.date, 0, 0, 1e15), statement: text(p.statement, 1000), referenceMediaId: text(p.referenceMediaId, 200),
  }));
  return lines.length || voices.length ? { lines, voices } : null;
}

export function normalizeWords(raw: unknown): Word[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.slice(0, 5000).flatMap((w) => {
    const o = rec(w);
    return o && typeof o.text === "string" && typeof o.start === "number" && typeof o.end === "number" && Number.isFinite(o.start) && o.end >= o.start
      ? [{ start: o.start, end: o.end, text: o.text.slice(0, 200) }] : [];
  });
  return out.length ? out : undefined;
}

export function normalizeClipSpeech(raw: unknown): ClipSpeech | undefined {
  const o = rec(raw);
  if (!o || typeof o.lineId !== "string" || !o.lineId) return undefined;
  return { lineId: text(o.lineId, 200), key: text(o.key, 64), engine: text(o.engine, 100), voice: text(o.voice, 200), ...(o.cloned === true ? { cloned: true } : {}) };
}
