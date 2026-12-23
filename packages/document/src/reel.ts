/**
 * Efectos de reel (ADR 0065): animación de entrada y en bucle, subtítulos palabra por palabra, punch-in,
 * rampas de velocidad y golpes de la música. Todo son funciones puras; vista previa y exportación las comparten.
 * Los efectos son propios: no copian plantillas, efectos ni música de ninguna plataforma.
 */
import { newKeyframe } from "./keyframes";
import type { ClipWord, VClip, VideoProject, VTrack, TimeCurve } from "./video";

export type EnterType = "fundido" | "subir" | "salto" | "deslizar" | "acercar" | "escribir" | "girar";
export const ENTER_TYPES: { id: EnterType; name: string }[] = [
  { id: "fundido", name: "Aparecer" }, { id: "subir", name: "Subir" }, { id: "salto", name: "Salto" }, { id: "deslizar", name: "Deslizar" },
  { id: "acercar", name: "Desde cerca" }, { id: "escribir", name: "Máquina de escribir" }, { id: "girar", name: "Girar" },
];
export interface ClipEnter { type: EnterType; duration: number }

export type LoopType = "latido" | "flotar" | "vaiven" | "giro";
export const LOOP_TYPES: { id: LoopType; name: string }[] = [
  { id: "latido", name: "Latido" }, { id: "flotar", name: "Flotar" }, { id: "vaiven", name: "Vaivén" }, { id: "giro", name: "Giro continuo" },
];

export type CaptionAnim = "resaltar" | "colorear" | "aparecer" | "rebote" | "una";
export const CAPTION_ANIMS: { id: CaptionAnim; name: string }[] = [
  { id: "resaltar", name: "Caja en la palabra" }, { id: "colorear", name: "Color progresivo" }, { id: "aparecer", name: "Palabra a palabra" },
  { id: "rebote", name: "Palabra que crece" }, { id: "una", name: "Una palabra grande" },
];
export interface CaptionStyle { anim: CaptionAnim; color: string }
export const CAPTION_COLOR = "#ffd84d";

export const MIN_ENTER = 0.1, MAX_ENTER = 2;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const easeOut = (p: number) => 1 - (1 - p) ** 3;
/** Rebasa un poco el destino y vuelve (para «Salto»). */
const easeBack = (p: number) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;

export interface ClipMotion { alpha: number; dx: number; dy: number; scale: number; rotation: number; /** fracción de caracteres visibles */ reveal: number }

/** Desvíos que la entrada y el bucle añaden al clip en el tiempo local `local`. `dx`/`dy` van en fracción del alto del proyecto. */
export function clipMotion(c: Pick<VClip, "enter" | "loop">, local: number): ClipMotion {
  const m: ClipMotion = { alpha: 1, dx: 0, dy: 0, scale: 1, rotation: 0, reveal: 1 };
  if (c.enter && local < c.enter.duration) {
    const p = clamp(local / Math.max(MIN_ENTER, c.enter.duration), 0, 1); const e = easeOut(p);
    switch (c.enter.type) {
      case "fundido": m.alpha = p; break;
      case "subir": m.alpha = e; m.dy = (1 - e) * 0.08; break;
      case "salto": m.alpha = clamp(p * 3, 0, 1); m.scale = Math.max(0.01, easeBack(p)); break;
      case "deslizar": m.alpha = e; m.dx = -(1 - e) * 0.25; break;
      case "acercar": m.alpha = e; m.scale = 1 + (1 - e) * 0.6; break;
      case "escribir": m.reveal = p; break;
      case "girar": m.alpha = e; m.rotation = -(1 - e) * 120; m.scale = 0.4 + 0.6 * e; break;
    }
  }
  switch (c.loop) {
    case "latido": m.scale *= 1 + 0.07 * Math.max(0, Math.sin(local * Math.PI * 2 * 1.6)) ** 2; break;
    case "flotar": m.dy += 0.012 * Math.sin(local * Math.PI * 2 * 0.6); break;
    case "vaiven": m.rotation += 8 * Math.sin(local * Math.PI * 2 * 0.9); break;
    case "giro": m.rotation += (local * 90) % 360; break;
  }
  return m;
}

export interface TimedWord extends ClipWord { approx: boolean }

/**
 * Tiempos por palabra de un título. Usa los de la transcripción si cuadran con el texto; si no,
 * reparte la duración según el largo de cada palabra (aproximado, se avisa en la interfaz).
 */
export function captionWords(c: Pick<VClip, "title" | "words" | "duration">): TimedWord[] {
  const tokens = (c.title?.text ?? "").split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  if (c.words && c.words.length === tokens.length) return c.words.map((w, i) => ({ ...w, text: tokens[i], approx: false }));
  const total = tokens.reduce((n, w) => n + w.length + 1, 0);
  let at = 0;
  return tokens.map((text) => {
    const start = at; at += (c.duration * (text.length + 1)) / total;
    return { text, start: round3(start), end: round3(at), approx: true };
  });
}

/** Índice de la palabra que suena en `local`; -1 antes de la primera. */
export function activeWord(words: ClipWord[], local: number): number {
  let i = -1;
  for (let k = 0; k < words.length; k++) if (words[k].start <= local + 1e-4) i = k;
  return i;
}

// ---------- Punch-in ----------

export type ZoomStyle = "acercar" | "alejar" | "golpe" | "quitar";

/** Pone fotogramas clave de escala (editables después). `at` es el tiempo local; solo lo usa «golpe». */
export function applyZoom(c: VClip, style: ZoomStyle, at = 0, amount = 1.25): VClip {
  const { keys, ...rest } = c;
  const { scale: _drop, ...others } = keys ?? {}; void _drop;
  if (style === "quitar") return Object.keys(others).length ? { ...rest, keys: others } : rest;
  const base = c.scale;
  const key = (t: number, v: number) => newKeyframe(round3(clamp(t, 0, c.duration)), round3(v));
  let track;
  if (style === "acercar") track = [key(0, base), key(c.duration, base * amount)];
  else if (style === "alejar") track = [key(0, base * amount), key(c.duration, base)];
  else {
    // Golpes: se conservan los anteriores y se añade uno que sube en 0,12 s.
    const prev = (keys?.scale ?? []).filter((k) => k.t < at - 0.13 || k.t > at + 0.13);
    const t0 = clamp(at, 0, Math.max(0, c.duration - 0.12));
    const lead = prev.length ? prev : [key(0, base)];
    const before = lead.filter((k) => k.t < t0).pop();
    track = [...lead, key(t0, before ? Number(before.v) : base), key(t0 + 0.12, base * amount)].sort((a, b) => a.t - b.t)
      .filter((k, i, all) => i === 0 || k.t - all[i - 1].t > 1e-3);
  }
  return { ...rest, keys: { ...others, scale: track } };
}

// ---------- Rampas de velocidad ----------

export const RAMP_PRESETS: { id: string; label: string; curve: TimeCurve | null }[] = [
  { id: "linear", label: "Constante", curve: null },
  { id: "ramp-up", label: "Lento → rápido", curve: [[1 / 3, 0.08], [2 / 3, 0.4]] },
  { id: "ramp-down", label: "Rápido → lento", curve: [[1 / 3, 0.6], [2 / 3, 0.92]] },
  { id: "slow-mid", label: "Lento al medio", curve: [[1 / 3, 0.45], [2 / 3, 0.55]] },
  { id: "fast-mid", label: "Rápido al medio", curve: [[1 / 3, 0.1], [2 / 3, 0.9]] },
  { id: "freno", label: "Freno y arranque", curve: [[0.2, 0.42], [0.4, 0.49], [0.6, 0.51], [0.8, 0.58]] },
  { id: "pulsos", label: "Dos pulsos", curve: [[0.2, 0.08], [0.4, 0.42], [0.6, 0.5], [0.8, 0.92]] },
];

/** Añade un punto a la curva en el hueco más ancho (máx. 6 puntos editables). */
export function addRampPoint(curve: TimeCurve | undefined, value: (x: number) => number): TimeCurve {
  const pts: TimeCurve = curve?.length ? [...curve] : [];
  if (pts.length >= 6) return pts;
  const xs = [0, ...pts.map((p) => p[0]), 1];
  let at = 0.5, gap = 0;
  for (let i = 0; i < xs.length - 1; i++) if (xs[i + 1] - xs[i] > gap) { gap = xs[i + 1] - xs[i]; at = (xs[i] + xs[i + 1]) / 2; }
  return [...pts, [round3(at), round3(value(at))] as [number, number]].sort((a, b) => a[0] - b[0]);
}

/** Mueve un punto sin cruzar a sus vecinos (la curva no retrocede en el tiempo). */
export function moveRampPoint(curve: TimeCurve, index: number, x: number, y: number): TimeCurve {
  const lo = curve[index - 1] ?? [0, 0], hi = curve[index + 1] ?? [1, 1];
  const out = curve.map((p) => [...p] as [number, number]);
  out[index] = [round3(clamp(x, lo[0] + 0.03, hi[0] - 0.03)), round3(clamp(y, lo[1], hi[1]))];
  return out;
}

// ---------- Golpes de la música ----------

export interface BeatResult { bpm: number; beats: number[] }

/**
 * Golpes de una pista mono: energía por ventanas, subidas de energía y el periodo que mejor se repite (60–180 ppm).
 * Devuelve segundos desde el inicio del audio. Sin pulso claro devuelve una lista vacía.
 */
export function detectBeats(samples: Float32Array, rate: number): BeatResult {
  const hop = Math.max(1, Math.round(rate / 100)); const n = Math.floor(samples.length / hop);
  if (n < 200) return { bpm: 0, beats: [] };
  const flux = new Float32Array(n); let prev = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    let e = 0; for (let j = i * hop; j < (i + 1) * hop; j++) e += samples[j] * samples[j];
    const v = Math.log1p(1000 * Math.sqrt(e / hop));
    flux[i] = Math.max(0, v - prev); prev = v; peak = Math.max(peak, flux[i]);
  }
  if (peak < 0.05) return { bpm: 0, beats: [] };
  const fps = rate / hop;
  const lo = Math.round((fps * 60) / 180), hi = Math.round((fps * 60) / 60);
  let total = 0; for (let i = 0; i < n; i++) total += flux[i] * flux[i];
  const corr = (lag: number) => { let s = 0; for (let i = lag; i < n; i++) s += flux[i] * (flux[i - lag] + 0.5 * ((flux[i - lag - 1] ?? 0) + (flux[i - lag + 1] ?? 0))); return s; };
  let best = 0, score = 0;
  for (let lag = lo; lag <= hi; lag++) {
    // Preferencia suave por el tempo medio, para no elegir el doble o la mitad.
    const s = corr(lag) * Math.exp(-0.5 * (Math.log2((fps * 60) / lag / 110) / 0.9) ** 2);
    if (s > score) { score = s; best = lag; }
  }
  if (!best || corr(best) < total * 0.12) return { bpm: 0, beats: [] };
  // Fase: el desfase cuya rejilla recoge más subidas.
  let phase = 0, ph = -1;
  for (let o = 0; o < best; o++) { let s = 0; for (let i = o; i < n; i += best) s += flux[i] + 0.5 * ((flux[i - 1] ?? 0) + (flux[i + 1] ?? 0)); if (s > ph) { ph = s; phase = o; } }
  const beats: number[] = [];
  const reach = Math.max(2, Math.round(best * 0.12));
  for (let i = phase; i < n; i += best) {
    // Cada golpe se pega a la subida real más cercana.
    let at = i, top = flux[i] ?? 0;
    for (let k = i - reach; k <= i + reach; k++) if ((flux[k] ?? 0) > top) { top = flux[k]; at = k; }
    beats.push(round3(at / fps));
    i = at;
  }
  return { bpm: Math.round((fps * 60) / best), beats };
}

/** Golpes de un clip en tiempos de la línea de tiempo (respetan recorte y velocidad; sin curva ni inversión). */
export function clipBeatTimes(c: VClip): number[] {
  if (!c.beats?.length || c.reverse || c.curve?.length) return [];
  const sp = c.speed || 1;
  return c.beats.map((b) => round3(c.start + (b - c.in) / sp)).filter((t) => t >= c.start - 1e-3 && t <= c.start + c.duration + 1e-3);
}

export const projectBeats = (v: VideoProject, exclude: string[] = []): number[] =>
  [...new Set(v.tracks.flatMap((t: VTrack) => t.clips.filter((c) => !exclude.includes(c.id)).flatMap(clipBeatTimes)))].sort((a, b) => a - b);

export const sanitizeBeats = (raw: unknown): number[] | undefined => {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.slice(0, 5000).filter((n): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0);
  return out.length ? out : undefined;
};
export const sanitizeEnter = (raw: any): ClipEnter | undefined =>
  raw && ENTER_TYPES.some((t) => t.id === raw.type) && Number.isFinite(raw.duration) ? { type: raw.type, duration: clamp(raw.duration, MIN_ENTER, MAX_ENTER) } : undefined;
export const sanitizeLoop = (raw: unknown): LoopType | undefined => (LOOP_TYPES.some((t) => t.id === raw) ? (raw as LoopType) : undefined);
export const sanitizeCaption = (raw: any): CaptionStyle | undefined =>
  raw && CAPTION_ANIMS.some((t) => t.id === raw.anim) ? { anim: raw.anim, color: typeof raw.color === "string" && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : CAPTION_COLOR } : undefined;
