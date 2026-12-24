import { phonemize } from "./g2p";
import { tokenize, type Token } from "./normalize";
import type { Word } from "./types";

/** Lo que se necesita de la ficha `.onnx.json` de una voz Piper. */
export interface PiperConfig {
  audio: { sample_rate: number };
  inference: { noise_scale: number; length_scale: number; noise_w: number };
  phoneme_id_map: Record<string, number[]>;
  vowel_clusters?: string[][];
  hop_length?: number;
}

export interface PiperInput {
  ids: number[];
  /** A qué palabra escrita pertenece cada id (-1 = inicio, puntuación, espacios). */
  owner: number[];
  tokens: Token[];
}

/** Texto → ids del modelo: `^ _ f _ f _ … $`, con los dobles vocálicos unidos si la voz los usa. */
export function encodeText(text: string, cfg: PiperConfig): PiperInput {
  const tokens = tokenize(text);
  const words = tokens.flatMap((t, ti) => t.say.map((w, i) => ({ w, ti, punct: i === t.say.length - 1 ? t.punct : "" })));
  const phones = phonemize(words.map((x) => x.w), words.map((x) => !!x.punct));
  const map = cfg.phoneme_id_map;
  const ids: number[] = [], owner: number[] = [];
  const add = (symbol: string, o: number) => {
    const id = map[symbol];
    if (!id) return;
    for (const v of [...id, ...map["_"]]) { ids.push(v); owner.push(o); }
  };
  add("^", -1);
  words.forEach(({ ti, punct }, wi) => {
    const p = [...phones[wi]];
    // La marca de acento va antes del primer elemento del diptongo, así que solo se unen vocales contiguas.
    for (let i = 0; i < p.length; i++) {
      const pair = cfg.vowel_clusters?.find(([a, b]) => p[i] === a && p[i + 1] === b);
      if (pair && map[pair.join("")]) { add(pair.join(""), ti); i++; } else add(p[i], ti);
    }
    for (const c of punct === "…" ? "..." : punct) add(c, -1);
    if (wi < words.length - 1) add(" ", -1);
  });
  if (words.length && !words[words.length - 1].punct) add(".", -1);
  for (const v of map["$"]) { ids.push(v); owner.push(-1); }
  return { ids, owner, tokens };
}

/** Tiempos de cada palabra escrita, a partir de las duraciones (en cuadros) que predice el modelo para cada id. */
export function wordTimes(input: PiperInput, frames: ArrayLike<number>, cfg: PiperConfig): Word[] {
  const sec = (cfg.hop_length ?? 256) / cfg.audio.sample_rate;
  const spans = input.tokens.map(() => [Infinity, -Infinity]);
  let t = 0;
  for (let i = 0; i < input.ids.length; i++) {
    const d = (frames[i] ?? 0) * sec, o = input.owner[i];
    if (o >= 0) { spans[o][0] = Math.min(spans[o][0], t); spans[o][1] = Math.max(spans[o][1], t + d); }
    t += d;
  }
  return input.tokens.flatMap((tk, i) => spans[i][0] < Infinity ? [{ start: round3(spans[i][0]), end: round3(spans[i][1]), text: tk.text }] : []);
}
const round3 = (n: number) => Math.round(n * 1000) / 1000;

const varint = (n: number) => { const out: number[] = []; do { out.push(n > 127 ? (n & 127) | 128 : n); n = Math.floor(n / 128); } while (n); return out; };
const field = (num: number, body: number[]) => [...varint(num * 8 + 2), ...varint(body.length), ...body];
const scalar = (num: number, v: number) => [...varint(num * 8), ...varint(v)];

/**
 * Las voces Piper calculan cuánto dura cada fonema pero no lo entregan. Protobuf permite declarar
 * otra salida añadiendo bytes al final del archivo, sin tocar pesos: ModelProto.graph.output += nombre.
 */
export function exposeDurations(model: Uint8Array, nodeOutput: string): Uint8Array {
  const tensorFloat = field(1, [...scalar(1, 1), ...field(2, [])]);
  const valueInfo = [...field(1, [...new TextEncoder().encode(nodeOutput)]), ...field(2, tensorFloat)];
  const patch = field(7, field(12, valueInfo));
  const out = new Uint8Array(model.length + patch.length);
  out.set(model);
  out.set(patch, model.length);
  return out;
}
