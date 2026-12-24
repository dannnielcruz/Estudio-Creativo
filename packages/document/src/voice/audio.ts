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

/** Semitonos que se pueden subir o bajar sin que la voz suene deformada. */
export const PITCH_LIMIT = 3;

/** WSOLA: hace el audio `factor` veces más largo sin cambiar el tono. */
export function timeStretch(samples: Float32Array, rate: number, factor: number): Float32Array {
  if (factor === 1 || samples.length < 2) return samples;
  const hop = Math.max(1, Math.round(rate * 0.015)), size = hop * 2, seek = Math.round(rate * 0.008);
  const long = new Float32Array(Math.ceil(samples.length * factor) + size);
  let prev = 0;
  for (let at = 0; at < long.length - size; at += hop) {
    const ideal = Math.round(at / factor);
    // Entre las posiciones cercanas, la que mejor continúa el trozo anterior (evita el sonido a lata).
    let best = ideal;
    if (at > 0) {
      let score = -Infinity;
      for (let d = -seek; d <= seek; d++) {
        const from = ideal + d;
        if (from < 0 || from >= samples.length) continue;
        let dot = 0, energy = 1e-9;
        for (let i = 0; i < hop; i += 2) { const a = samples[from + i] ?? 0; dot += a * (samples[prev + hop + i] ?? 0); energy += a * a; }
        const s = dot / Math.sqrt(energy);
        if (s > score) { score = s; best = from; }
      }
    }
    // Ventanas de Hann a medio solape: suman 1. La primera entra sin fundido.
    for (let i = 0; i < size; i++) long[at + i] += (samples[best + i] ?? 0) * (at === 0 && i < hop ? 1 : 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
    prev = best;
  }
  return long.subarray(0, Math.round(samples.length * factor));
}

/**
 * Cambia el tono sin cambiar la duración (los tiempos de las palabras siguen valiendo).
 * Estira el audio con WSOLA y lo vuelve a muestrear; el timbre se mueve un poco con el tono.
 */
export function pitchShift(samples: Float32Array, rate: number, semitones: number): Float32Array {
  const ratio = 2 ** (Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, semitones)) / 12);
  if (ratio === 1 || samples.length < 2) return samples;
  const long = timeStretch(samples, rate, ratio);
  const out = new Float32Array(samples.length);
  for (let i = 0; i < out.length; i++) {
    const x = i * ratio, a = Math.floor(x), f = x - a;
    out[i] = long[a] * (1 - f) + (long[a + 1] ?? 0) * f;
  }
  return out;
}

/**
 * Tiempos aproximados por palabra para un motor que no los da (Chatterbox): se reparte el tramo con
 * sonido según el largo de cada palabra, con un respiro tras la puntuación.
 */
export function estimateWords(text: string, samples: Float32Array, rate: number): Word[] {
  const words = text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  let a = 0, b = samples.length;
  while (a < b && Math.abs(samples[a]) < 0.01) a++;
  while (b > a && Math.abs(samples[b - 1]) < 0.01) b--;
  if (!words.length || b <= a) return [];
  const weight = words.map((w) => w.replace(/[^\p{L}\p{N}]/gu, "").length + 1);
  const rest = words.map((w, i) => (i < words.length - 1 && /[.,;:!?…]$/.test(w) ? 3 : 0));
  const unit = (b - a) / rate / weight.reduce((n, w, i) => n + w + rest[i], 0);
  let at = a / rate;
  return words.map((word, i) => {
    const out = { text: word, start: at, end: at + weight[i] * unit };
    at = out.end + rest[i] * unit;
    return out;
  });
}

/** Parte un texto largo en trozos de hasta `max` letras por frases: el motor se pierde con textos muy largos. */
export function splitSentences(text: string, max = 220): string[] {
  const out: string[] = [];
  const cut = new RegExp(`.{1,${max}}(?:\\s+|$)|\\S+\\s*`, "g");
  for (const part of text.match(/[^.!?…;]+[.!?…;]*\s*/g) ?? [text]) {
    for (const piece of part.length > max ? part.match(cut)! : [part]) {
      const last = out.length - 1;
      if (last >= 0 && out[last].length + piece.length <= max) out[last] += piece;
      else out.push(piece);
    }
  }
  return out.map((s) => s.trim()).filter(Boolean);
}
