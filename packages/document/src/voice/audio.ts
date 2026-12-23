/** Utilidades de audio para los motores de voz. */
import type { Word } from "./types";

export interface Speech { samples: Float32Array; rate: number; words?: Word[] }

/** Une los trozos de una frase con sus pausas y desplaza los tiempos de las palabras. */
export function joinSpeech(parts: { speech: Speech; pauseAfter: number }[]): Speech {
  const rate = parts[0]?.speech.rate ?? 24000;
  const gaps = parts.map((p, i) => (i < parts.length - 1 ? Math.round(p.pauseAfter * rate) : 0));
  const samples = new Float32Array(parts.reduce((n, p, i) => n + p.speech.samples.length + gaps[i], 0));
  const words: Word[] = [];
  let at = 0;
  parts.forEach((p, i) => {
    samples.set(p.speech.samples, at);
    for (const w of p.speech.words ?? []) words.push({ ...w, start: w.start + at / rate, end: w.end + at / rate });
    at += p.speech.samples.length + gaps[i];
  });
  return { samples, rate, words: words.length ? words : undefined };
}

/** WAV PCM de 16 bits, mono. */
export function wavBytes(samples: Float32Array, rate: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(out.buffer);
  const tag = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i); };
  tag(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); tag(8, "WAVEfmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); tag(36, "data"); v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, s)) * 32767), true));
  return out;
}
