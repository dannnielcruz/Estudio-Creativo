import type { TitleStyle } from "./video";
import { clipEnd, newTitleClip, newTrack, normalizeTrack, type VideoProject, type VTrack } from "./video";

export interface SrtCue {
  start: number; end: number; text: string;
  /** Tiempos por palabra (línea de tiempo), si vienen de la transcripción. */
  words?: { start: number; end: number; text: string }[];
}

const TIME = /(\d+):(\d{1,2}):(\d{1,2})[,.](\d{1,3})\s*-->\s*(\d+):(\d{1,2}):(\d{1,2})[,.](\d{1,3})/;
const secs = (h: string, m: string, s: string, ms: string) => +h * 3600 + +m * 60 + +s + +ms.padEnd(3, "0") / 1000;

/** Lee un archivo SRT (también acepta el punto como separador de milésimas). Ignora bloques que no se entienden. */
export function parseSrt(input: string): SrtCue[] {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const cues: SrtCue[] = [];
  for (const block of text.split(/\n{2,}/)) {
    const lines = block.split("\n").filter((l, i, a) => !(i === 0 && /^\d+$/.test(l.trim()) && a.length > 1 && !TIME.test(l)));
    const ti = lines.findIndex((l) => TIME.test(l));
    if (ti < 0) continue;
    const m = TIME.exec(lines[ti])!;
    const start = secs(m[1], m[2], m[3], m[4]), end = secs(m[5], m[6], m[7], m[8]);
    const body = lines.slice(ti + 1).join("\n").replace(/<[^>]+>/g, "").replace(/\{\\[^}]*\}/g, "").trim();
    if (!body || !(end > start)) continue;
    cues.push({ start, end, text: body });
  }
  return cues.sort((a, b) => a.start - b.start);
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
function stamp(t: number): string {
  const ms = Math.round(Math.max(0, t) * 1000);
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

export function formatSrt(cues: SrtCue[]): string {
  return cues.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join("\n");
}

/** Pistas de subtítulos (marcadas con `subtitles`). */
export const subtitleTracks = (v: VideoProject): VTrack[] => v.tracks.filter((t) => t.kind === "video" && t.subtitles);

/** Texto de un subtítulo con las etiquetas que entienden los reproductores (negrita, cursiva, subrayado y color). */
function srtText(t: TitleStyle): string {
  if (!t.runs) return t.text;
  let out = "", at = 0;
  for (const r of [...t.runs].sort((a, b) => a.start - b.start)) {
    const from = Math.max(at, r.start), to = Math.min(t.text.length, r.end);
    if (to <= from) continue;
    let s = t.text.slice(from, to);
    if (r.color && /^#[0-9a-f]{6}$/i.test(r.color)) s = `<font color="${r.color}">${s}</font>`;
    if (r.underline) s = `<u>${s}</u>`;
    if (r.italic) s = `<i>${s}</i>`;
    if (r.bold) s = `<b>${s}</b>`;
    out += t.text.slice(at, from) + s;
    at = to;
  }
  return out + t.text.slice(at);
}

/** Subtítulos del proyecto: los títulos de las pistas marcadas como subtítulos, en orden de tiempo. */
export function subtitleCues(v: VideoProject): SrtCue[] {
  return subtitleTracks(v)
    .flatMap((t) => t.clips.filter((c) => c.kind === "title" && c.title).map((c) => ({ start: c.start, end: clipEnd(c), text: srtText(c.title!) })))
    .sort((a, b) => a.start - b.start);
}

/**
 * Crea una pista nueva «Subtítulos» (encima de las demás de video) con un título por cada línea del SRT.
 * `height` es el alto del proyecto: los subtítulos se colocan cerca del borde inferior.
 */
export function importSubtitles(v: VideoProject, cues: SrtCue[], height: number, name = "Subtítulos"): VideoProject {
  if (!cues.length) return v;
  const track: VTrack = { ...newTrack("video", v.tracks.filter((t) => t.kind === "video").length + 1), name, subtitles: true };
  const fit = cues.map((c, i) => ({ ...c, end: Math.min(c.end, cues[i + 1]?.start ?? c.end) })).filter((c) => c.end - c.start >= 0.05);
  track.clips = fit.map((c) =>
    newTitleClip(c.start, Math.round((c.end - c.start) * 1000) / 1000,
      { text: c.text, fontSize: Math.round(height * 0.05), bold: true, background: "rgba(0,0,0,.6)" },
      { y: Math.round(height * 0.38), fadeIn: 0, fadeOut: 0 }),
  );
  const lastVideo = v.tracks.reduce((a, t, i) => (t.kind === "video" ? i : a), -1);
  const tracks = [...v.tracks.slice(0, lastVideo + 1), normalizeTrack(track), ...v.tracks.slice(lastVideo + 1)];
  return { ...v, tracks };
}
