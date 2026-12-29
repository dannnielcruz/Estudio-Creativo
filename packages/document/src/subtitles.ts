import { joinRuns, patchStyled, sliceRuns } from "./textruns";
import { clipEnd, cropWords, findClip, newTitleClip, newTrack, normalizeTrack, updateClip, type ClipWord, type TitleStyle, type VClip, type VideoProject, type VTrack } from "./video";
import { subtitleTracks, type SrtCue } from "./srt";

/**
 * Subtítulos: convertir palabras con tiempos en líneas legibles y editarlas.
 * Un subtítulo sigue siendo un clip de título en una pista `subtitles` (ADR 0021 y 0061).
 */

export type Word = ClipWord;

export const MAX_CUE = 6;
const MIN_CUE = 0.8;
const PAUSE = 0.6;
const MIN_LEN = 0.1;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Letras que caben en una línea para ese ancho de video y tamaño de letra. */
export const charsPerLine = (width: number, fontSize: number) => Math.max(12, Math.min(42, Math.floor((width * 0.86) / (fontSize * 0.55))));

/** Tamaño por defecto: 5 % del alto, sin pasarse en videos verticales. */
export const subtitleSize = (width: number, height: number) => Math.round(Math.min(height * 0.05, width * 0.06));

/** Parte un texto en líneas de `max` letras como mucho, repartidas de forma pareja si caben en dos. */
export function wrapCue(text: string, max: number): string {
  const words = text.trim().split(/\s+/);
  const all = words.join(" ");
  if (all.length <= max) return all;
  let best: string | null = null, bestLen = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
    const len = Math.max(a.length, b.length);
    if (len <= max && len < bestLen) { bestLen = len; best = `${a}\n${b}`; }
  }
  if (best) return best;
  const lines = [""];
  for (const w of words) {
    const cur = lines[lines.length - 1];
    if (cur && cur.length + 1 + w.length > max) lines.push(w); else lines[lines.length - 1] = cur ? `${cur} ${w}` : w;
  }
  return lines.join("\n");
}

/** Ajusta un instante al fotograma más cercano (también con 29,97 y similares). */
export const snapFrame = (t: number, fps: number) => round3(Math.round(t * fps) / fps);

/** Agrupa palabras (en tiempos de la línea de tiempo) en subtítulos de hasta dos líneas. */
export function wordsToCues(words: Word[], opts: { maxChars: number; fps: number }): SrtCue[] {
  const { maxChars, fps } = opts;
  const groups: Word[][] = [];
  let cur: Word[] = [];
  const size = (ws: Word[]) => ws.map((w) => w.text).join(" ").length;
  for (const w of words.filter((x) => x.text.trim()).sort((a, b) => a.start - b.start)) {
    const last = cur[cur.length - 1];
    if (last) {
      const full = wrapCue([...cur, w].map((x) => x.text).join(" "), maxChars).split("\n").length > 2;
      const sentence = /[.!?…]["»”]?$/.test(last.text) && size(cur) >= 15;
      if (full || sentence || w.start - last.end > PAUSE || w.end - cur[0].start > MAX_CUE) { groups.push(cur); cur = []; }
    }
    cur.push(w);
  }
  if (cur.length) groups.push(cur);
  const frame = 1 / fps;
  const cues = groups.map((g) => ({ start: snapFrame(g[0].start, fps), end: snapFrame(g[g.length - 1].end, fps), text: wrapCue(g.map((w) => w.text).join(" "), maxChars), words: g }));
  cues.forEach((c, i) => {
    const next = cues[i + 1]?.start ?? Infinity;
    c.end = round3(Math.min(Math.max(c.end, snapFrame(c.start + MIN_CUE, fps)), next));
  });
  return cues.filter((c) => c.end - c.start >= frame - 1e-3);
}

// ---------- Pistas y líneas ----------

export interface CueStyle { title: Partial<TitleStyle>; y: number }

export const defaultCueStyle = (width: number, height: number): CueStyle => ({
  title: { fontSize: subtitleSize(width, height), bold: true, color: "#ffffff", background: "rgba(0,0,0,.6)", align: "center" },
  y: Math.round(height * 0.38),
});

/** Estilo que llevan los subtítulos de una pista (el de su primera línea), o el de por defecto. */
export function trackStyle(track: VTrack | undefined, width: number, height: number): CueStyle {
  const first = track?.clips.find((c) => c.title);
  if (!first?.title) return defaultCueStyle(width, height);
  const { text: _t, ...title } = first.title;
  return { title, y: first.y };
}

export const cueClip = (start: number, duration: number, text: string, style: CueStyle, words?: Word[]): VClip =>
  newTitleClip(start, round3(duration), { ...style.title, text }, { y: style.y, fadeIn: 0, fadeOut: 0, ...(words?.length ? { words } : {}) });

/** Pasa palabras de tiempos de la línea de tiempo a tiempos locales del clip. */
const localWords = (words: Word[] | undefined, start: number, duration: number) =>
  words?.map((w) => ({ text: w.text, start: round3(Math.max(0, w.start - start)), end: round3(Math.max(0, Math.min(duration, w.end - start))) }));

/** Líneas de una pista en orden de tiempo. */
export const cueClips = (track: VTrack): VClip[] => track.clips.filter((c) => c.kind === "title" && c.title).sort((a, b) => a.start - b.start);

/** Crea una pista de subtítulos vacía encima de las demás de video. */
export function addSubtitleTrack(v: VideoProject, name?: string): { video: VideoProject; id: string } {
  const n = subtitleTracks(v).length;
  const track: VTrack = { ...newTrack("video", 1), name: name ?? (n ? `Subtítulos ${n + 1}` : "Subtítulos"), subtitles: true };
  const last = v.tracks.reduce((a, t, i) => (t.kind === "video" ? i : a), -1);
  return { video: { ...v, tracks: [...v.tracks.slice(0, last + 1), track, ...v.tracks.slice(last + 1)] }, id: track.id };
}

const editTrack = (v: VideoProject, id: string, fn: (clips: VClip[]) => VClip[]): VideoProject => {
  const t = v.tracks.find((x) => x.id === id);
  if (!t || t.locked) return v;
  return { ...v, tracks: v.tracks.map((x) => (x.id === id ? normalizeTrack({ ...x, clips: fn(x.clips) }) : x)) };
};

/** Sustituye todas las líneas de la pista. */
export function setCues(v: VideoProject, trackId: string, cues: SrtCue[], style: CueStyle): VideoProject {
  return editTrack(v, trackId, () => cues.map((c) => { const d = Math.max(MIN_LEN, c.end - c.start); return cueClip(c.start, d, c.text, style, localWords(c.words, c.start, d)); }));
}

/** Añade una línea en `t` (o justo después de la que ocupa ese instante). Dura hasta 2 s o hasta la siguiente. */
export function addCue(v: VideoProject, trackId: string, t: number, style: CueStyle, text = "Escribe aquí"): { video: VideoProject; id: string | null } {
  const track = v.tracks.find((x) => x.id === trackId);
  if (!track || track.locked) return { video: v, id: null };
  let start = round3(Math.max(0, t));
  for (const c of cueClips(track)) if (c.start <= start + 1e-3 && clipEnd(c) > start + 1e-3) start = round3(clipEnd(c));
  for (const c of cueClips(track)) if (c.start >= start - 1e-3 && c.start - start < MIN_LEN) start = round3(clipEnd(c));
  const next = cueClips(track).find((c) => c.start >= start)?.start ?? Infinity;
  const clip = cueClip(start, Math.min(2, next - start), text, style);
  return { video: editTrack(v, trackId, (clips) => [...clips, clip]), id: clip.id };
}

export function setCueText(v: VideoProject, clipId: string, text: string): VideoProject {
  const c = findClip(v, clipId)?.clip;
  if (!c?.title) return v;
  // Si se corrigen palabras sin cambiar cuántas son, sus tiempos siguen valiendo; si no, se descartan.
  const tokens = text.trim().split(/\s+/);
  const words = c.words && tokens.length === c.words.length ? c.words.map((w, i) => ({ ...w, text: tokens[i] })) : undefined;
  return updateClip(v, clipId, { title: patchStyled(c.title, { text }), name: text.split("\n")[0].slice(0, 28) || "Subtítulo", words });
}

/** Cambia inicio y/o fin de una línea sin pisar a las vecinas. */
export function setCueTimes(v: VideoProject, clipId: string, start: number, end: number): VideoProject {
  const f = findClip(v, clipId);
  if (!f || f.track.locked || !Number.isFinite(start) || !Number.isFinite(end)) return v;
  const list = cueClips(f.track); const i = list.findIndex((c) => c.id === clipId);
  if (i < 0) return v;
  const lo = i > 0 ? clipEnd(list[i - 1]) : 0, hi = list[i + 1]?.start ?? Infinity;
  const s = round3(Math.max(lo, Math.min(start, hi - MIN_LEN)));
  const e = round3(Math.min(hi, Math.max(end, s + MIN_LEN)));
  // Las palabras se quedan en su instante del video aunque se muevan los bordes del subtítulo.
  return editTrack(v, f.track.id, (clips) => clips.map((c) => {
    if (c.id !== clipId) return c;
    const shifted = c.words?.map((w) => ({ ...w, start: w.start + c.start, end: w.end + c.start }));
    const words = cropWords(shifted, s, e);
    return { ...c, start: s, duration: round3(e - s), ...(c.words ? { words } : {}) };
  }));
}

/**
 * Divide una línea en dos. `at` = posición del cursor en el texto; sin ella (o en un extremo) se parte por la mitad.
 * Si `t` (cabezal) cae dentro de la línea, el corte de tiempo es ese; si no, es proporcional al texto.
 */
export function splitCue(v: VideoProject, clipId: string, at?: number, t?: number): VideoProject {
  const f = findClip(v, clipId);
  if (!f?.clip.title || f.track.locked || f.clip.duration < MIN_LEN * 2) return v;
  const c = f.clip, text = c.title!.text;
  let cut = at !== undefined && at > 0 && at < text.length ? at : -1;
  if (cut < 0) {
    const mid = text.length / 2;
    const spaces = [...text.matchAll(/\s+/g)].map((m) => m.index!);
    cut = spaces.length ? spaces.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) ? b : a)) : Math.round(mid);
  }
  const a = text.slice(0, cut).trim(), b = text.slice(cut).trim();
  if (!a || !b) return v;
  let mid = t !== undefined && t > c.start + MIN_LEN && t < clipEnd(c) - MIN_LEN ? t : c.start + (c.duration * a.length) / (a.length + b.length);
  mid = round3(Math.max(c.start + MIN_LEN, Math.min(mid, clipEnd(c) - MIN_LEN)));
  // Cada mitad se queda con los tramos de sus letras.
  const { runs, ...plain } = c.title!;
  const part = (s: string, from: number) => { const r = sliceRuns(runs, from, from + s.length); return r ? { runs: r } : {}; };
  const style: CueStyle = { title: { ...plain, ...part(b, text.indexOf(b, cut)) }, y: c.y };
  // Con tiempos por palabra, cada mitad se queda con las suyas (por número de palabras del texto).
  const n = a.split(/\s+/).length;
  const known = c.words && c.words.length === text.trim().split(/\s+/).length ? c.words : undefined;
  if (known && t === undefined) mid = round3(Math.max(c.start + MIN_LEN, Math.min(c.start + known[n].start, clipEnd(c) - MIN_LEN)));
  const offset = mid - c.start;
  const left = { ...c, duration: round3(offset), title: { ...plain, text: a, ...part(a, text.indexOf(a)) }, name: a.slice(0, 28), words: known?.slice(0, n).map((w) => ({ ...w, start: Math.min(w.start, round3(offset)), end: Math.min(w.end, round3(offset)) })) };
  const right = cueClip(mid, clipEnd(c) - mid, b, style, known?.slice(n).map((w) => ({ ...w, start: round3(Math.max(0, w.start - offset)), end: round3(Math.max(0, w.end - offset)) })));
  return editTrack(v, f.track.id, (clips) => clips.flatMap((x) => (x.id === clipId ? [left, right] : [x])));
}

/** Une una línea con la siguiente de su pista. */
export function mergeCue(v: VideoProject, clipId: string, maxChars = 42): VideoProject {
  const f = findClip(v, clipId);
  if (!f?.clip.title || f.track.locked) return v;
  const list = cueClips(f.track); const next = list[list.findIndex((c) => c.id === clipId) + 1];
  if (!next) return v;
  const text = wrapCue(`${f.clip.title.text} ${next.title!.text}`, maxChars);
  const gap = next.start - f.clip.start;
  const words = f.clip.words && next.words ? [...f.clip.words, ...next.words.map((w) => ({ ...w, start: round3(w.start + gap), end: round3(w.end + gap) }))] : undefined;
  const one = f.clip.title, two = next.title!;
  const joined = { ...one, text: `${one.text} ${two.text}` };
  const runs = joinRuns(one, two, one.text.length + 1);
  if (runs) joined.runs = runs; else delete joined.runs;
  const merged = { ...f.clip, duration: round3(clipEnd(next) - f.clip.start), title: patchStyled(joined, { text }), name: text.split("\n")[0].slice(0, 28), words };
  return editTrack(v, f.track.id, (clips) => clips.filter((x) => x.id !== next.id).map((x) => (x.id === clipId ? merged : x)));
}

export function removeCue(v: VideoProject, clipId: string): VideoProject {
  const f = findClip(v, clipId);
  return f ? editTrack(v, f.track.id, (clips) => clips.filter((c) => c.id !== clipId)) : v;
}

/** Aplica un estilo (texto y altura) a todas las líneas de la pista. */
export function styleCues(v: VideoProject, trackId: string, title: Partial<Omit<TitleStyle, "text">>, y?: number): VideoProject {
  return editTrack(v, trackId, (clips) => clips.map((c) => (c.title ? { ...c, title: patchStyled<TitleStyle>(c.title, title), ...(y === undefined ? {} : { y }) } : c)));
}
