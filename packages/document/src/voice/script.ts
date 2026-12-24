import { G2P_VERSION } from "./g2p";

/** Guion de voz: una frase por fila. El audio generado se guarda aparte, como medio del proyecto. */
export interface VoiceLine {
  id: string;
  text: string;
  voice: string;
  /** 1 = velocidad normal de la voz. */
  speed: number;
  /** Semitonos respecto a la voz original. */
  pitch: number;
  /** Silencio después de la frase, en segundos. */
  pauseAfter: number;
}

export interface Segment { text: string; pauseAfter: number }

export const DEFAULT_PAUSE = 0.5;

/** Parte una frase por las marcas `[pausa]` o `[pausa 1.5]`; cada trozo se genera por separado. */
export function splitPauses(text: string): Segment[] {
  const out: Segment[] = [];
  const parts = text.split(/\[\s*pausa(?:\s+(\d+(?:[.,]\d+)?)\s*s?)?\s*\]/i);
  for (let i = 0; i < parts.length; i += 2) {
    const t = parts[i].trim();
    const pause = i + 1 < parts.length ? (parts[i + 1] ? Number(parts[i + 1].replace(",", ".")) : DEFAULT_PAUSE) : 0;
    if (t) out.push({ text: t, pauseAfter: pause });
    else if (out.length) out[out.length - 1].pauseAfter += pause;
  }
  return out;
}

/**
 * Identifica el audio de una frase: si no cambia, no se vuelve a generar. La pausa posterior queda
 * fuera porque es un hueco en la línea de tiempo, no parte del audio.
 */
export function voiceCacheKey(line: Pick<VoiceLine, "text" | "voice" | "speed" | "pitch">, engine: string): string {
  const s = JSON.stringify([engine, G2P_VERSION, line.voice, line.speed, line.pitch, line.text.normalize("NFC").trim().replace(/\s+/g, " ")]);
  let a = 0x811c9dc5, b = 0x1000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b);
  }
  return [a, b].map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
}

/** Posición de cada frase en la pista de voz, una tras otra con su pausa. */
export function layoutLines(lines: { duration: number; pauseAfter: number }[], from = 0): { start: number; duration: number }[] {
  let t = from;
  return lines.map((l) => {
    const at = { start: Math.round(t * 1000) / 1000, duration: l.duration };
    t += l.duration + Math.max(0, l.pauseAfter);
    return at;
  });
}
