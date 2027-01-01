import { cpuBlur } from "../motion/motionRender";
import { setFont } from "../canvasFont";
import { rotoAt, patchStyled } from "@estudio/document";
import { useTextPreview } from "../textPreview";
import { isRich, layoutRuns, sliceRuns, type RunSegment, type TitleStyle } from "@estudio/document";
import { measureRun, paintSegments, runFont, textBox, textRows } from "../render";
import { RemapAudio, needsBuffer } from "./remapAudio";
import {
  applyChroma, applyLut, audibleAt, flatItems, stabCorrection, clipEnd, clipRemapped, clipSpeed, frameAt, isNeutral, projectDuration,
  activeWord, captionWords, clipMotion, audioTracks,
  type ClipChroma, type FrameItem, type LutItem, type VClip, type VideoProject, type VTrack,
} from "@estudio/document";
import { developInto } from "../develop";
import { buildFxChain, fxChains, type FxChain } from "./audioFx";
import { MixGraph } from "./mixGraph";
import { createCanvas } from "../render";
import { imageFor, loadImageFor, mediaUrl } from "./mediaStore";
import { previewUrl } from "./proxyStore";

/** Un elemento <video>/<audio> por clip, creado cuando hace falta y liberado cuando deja de usarse. */
interface PoolEntry { el: HTMLVideoElement | HTMLAudioElement; url: string; used: number; gain?: GainNode; fx?: FxChain; bus?: AudioNode }

export class MediaPool {
  private map = new Map<string, PoolEntry>();
  constructor(private audioCtx: () => AudioContext | null, private urlFor: (mediaId: string) => string | null = mediaUrl) {}

  get(clip: VClip, project: VideoProject): PoolEntry | null {
    const m = project.media[clip.mediaId ?? ""]; if (!m || m.kind === "image") return null;
    const url = this.urlFor(m.id); if (!url) return null;
    let e = this.map.get(clip.id);
    if (e && e.url !== url) { this.drop(clip.id); e = undefined; }
    if (!e) {
      const el = document.createElement(m.kind === "audio" ? "audio" : "video") as HTMLVideoElement;
      el.preload = "auto"; (el as HTMLVideoElement).playsInline = true; el.src = url;
      e = { el, url, used: performance.now() };
      const ctx = this.audioCtx();
      if (ctx) { try { const src = ctx.createMediaElementSource(el); e.gain = ctx.createGain(); e.fx = buildFxChain(ctx); fxChains.set(clip.id, e.fx); src.connect(e.gain).connect(e.fx.input); } catch { /* ya conectado */ } }
      this.map.set(clip.id, e);
    }
    e.used = performance.now();
    return e;
  }
  /** Manda el sonido de un clip al canal de su pista (hasta entonces no suena). */
  route(e: PoolEntry, bus: AudioNode) {
    if (!e.fx || e.bus === bus) return;
    if (e.bus) e.fx.output.disconnect(e.bus);
    e.fx.output.connect(bus); e.bus = bus;
  }
  has(id: string) { return this.map.has(id); }
  ids() { return [...this.map.keys()]; }
  entry(id: string) { return this.map.get(id); }
  drop(id: string) {
    const e = this.map.get(id); if (!e) return;
    e.el.pause(); e.el.removeAttribute("src"); e.el.load(); this.map.delete(id); fxChains.delete(id);
  }
  /** Libera elementos sin uso reciente (cada uno ocupa un decodificador). */
  gc(keep: Set<string>, maxAge = 6000) {
    const now = performance.now();
    for (const [id, e] of this.map) if (!keep.has(id) && now - e.used > maxAge) this.drop(id);
  }
  dispose() { for (const id of [...this.map.keys()]) this.drop(id); }
}

/** Espera a que el elemento llegue a `t`. Resuelve aunque falle (para no bloquear la vista previa). */
export function seekElement(el: HTMLMediaElement, t: number, timeout = 1500): Promise<void> {
  return new Promise((resolve) => {
    const target = Math.max(0, t);
    if (el.readyState >= 2 && Math.abs(el.currentTime - target) < 0.002 && !el.seeking) return resolve();
    let done = false;
    const fin = () => { if (done) return; done = true; clearTimeout(to); el.removeEventListener("seeked", fin); resolve(); };
    const to = setTimeout(fin, timeout);
    el.addEventListener("seeked", fin);
    try { el.currentTime = target; } catch { fin(); }
  });
}

// ---------- Dibujo de un fotograma ----------

let scratchIn: HTMLCanvasElement | null = null, scratchOut: HTMLCanvasElement | null = null;

function developed(src: CanvasImageSource, sw: number, sh: number, adj: NonNullable<VClip["adjustments"]>, maxW: number): HTMLCanvasElement {
  const k = Math.min(1, maxW / Math.max(sw, sh)); const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
  scratchIn ??= createCanvas(w, h); scratchOut ??= createCanvas(w, h);
  if (scratchIn.width !== w || scratchIn.height !== h) { scratchIn.width = w; scratchIn.height = h; }
  const c = scratchIn.getContext("2d")!; c.clearRect(0, 0, w, h); c.drawImage(src, 0, 0, w, h);
  return developInto(scratchOut, scratchIn, adj, { maxSize: 4096 });
}

let scratchLut: HTMLCanvasElement | null = null;

/** Aplica la LUT de color al fotograma (en un lienzo de trabajo reducido). */
function graded(src: CanvasImageSource, sw: number, sh: number, lut: LutItem, amount: number, maxW: number): HTMLCanvasElement {
  const k = Math.min(1, maxW / Math.max(sw, sh)); const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
  scratchLut ??= createCanvas(w, h);
  if (scratchLut.width !== w || scratchLut.height !== h) { scratchLut.width = w; scratchLut.height = h; }
  const c = scratchLut.getContext("2d", { willReadFrequently: true })!; c.clearRect(0, 0, w, h); c.drawImage(src, 0, 0, w, h);
  const img = c.getImageData(0, 0, w, h); applyLut(img.data, lut, amount); c.putImageData(img, 0, 0);
  return scratchLut;
}

let scratchKey: HTMLCanvasElement | null = null;

/** Quita el color clave del fotograma (en un lienzo de trabajo reducido). */
function keyed(src: CanvasImageSource, sw: number, sh: number, chroma: ClipChroma, maxW: number): HTMLCanvasElement {
  const k = Math.min(1, maxW / Math.max(sw, sh)); const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
  scratchKey ??= createCanvas(w, h);
  if (scratchKey.width !== w || scratchKey.height !== h) { scratchKey.width = w; scratchKey.height = h; }
  const c = scratchKey.getContext("2d", { willReadFrequently: true })!; c.clearRect(0, 0, w, h); c.drawImage(src, 0, 0, w, h);
  const img = c.getImageData(0, 0, w, h); applyChroma(img.data, chroma); c.putImageData(img, 0, 0);
  return scratchKey;
}

let rotoCanvas: HTMLCanvasElement | null = null, rotoMask: HTMLCanvasElement | null = null;

/** Recorta el fotograma con la máscara de rotoscopía (borde suave sin depender de `ctx.filter`, que falta en algunos visores). */
function rotoscoped(src: CanvasImageSource, sw: number, sh: number, clip: VClip, sourceTime: number, maxW: number, ghost: boolean): HTMLCanvasElement {
  const roto = clip.roto!;
  const k = Math.min(1, maxW / Math.max(sw, sh)); const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
  const mk = Math.min(1, 640 / Math.max(w, h)); const mw = Math.max(1, Math.round(w * mk)), mh = Math.max(1, Math.round(h * mk));
  rotoCanvas ??= createCanvas(w, h); rotoMask ??= createCanvas(mw, mh);
  if (rotoCanvas.width !== w || rotoCanvas.height !== h) { rotoCanvas.width = w; rotoCanvas.height = h; }
  if (rotoMask.width !== mw || rotoMask.height !== mh) { rotoMask.width = mw; rotoMask.height = mh; }
  const m = rotoMask.getContext("2d", { willReadFrequently: true })!;
  m.clearRect(0, 0, mw, mh); m.beginPath();
  const p = rotoAt(roto, sourceTime, clip.tracker);
  for (let i = 0; i < p.length; i += 2) m[i ? "lineTo" : "moveTo"](p[i] * mw, p[i + 1] * mh);
  m.closePath(); m.fillStyle = "#000"; m.fill();
  if (roto.feather > 0) cpuBlur(rotoMask, roto.feather * mw);
  const c = rotoCanvas.getContext("2d")!;
  c.globalCompositeOperation = "source-over"; c.globalAlpha = 1; c.clearRect(0, 0, w, h); c.drawImage(src, 0, 0, w, h);
  c.globalCompositeOperation = roto.invert ? "destination-out" : "destination-in"; c.drawImage(rotoMask, 0, 0, w, h);
  if (ghost) { c.globalCompositeOperation = "destination-over"; c.globalAlpha = 0.35; c.drawImage(src, 0, 0, w, h); c.globalAlpha = 1; }
  c.globalCompositeOperation = "source-over";
  return rotoCanvas;
}

const titleFont = (t: NonNullable<VClip["title"]>) => `${t.italic ? "italic " : ""}${t.bold ? "bold " : ""}${t.fontSize}px ${t.fontFamily}`;

/** Caja del título: con placa, el texto se alinea dentro de ella (con un margen) y la caja es la de la placa. */
export function titleSize(ctx: CanvasRenderingContext2D, clip: VClip) {
  const m = textSize(ctx, clip); const p = clip.title!.plate;
  return p ? { ...m, width: p.width, height: Math.max(p.height, m.height) } : m;
}

function textSize(ctx: CanvasRenderingContext2D, clip: VClip) {
  const t = clip.title!; setFont(ctx, titleFont(t));
  if (isRich(t)) {
    const box = textBox(t);
    return { lines: box.rows.map((r) => r.segments.map((s) => s.text).join("")), lh: t.fontSize * (t.lineHeight ?? 1.2), widths: box.rows.map((r) => r.width), width: box.width, height: Math.max(t.fontSize * 1.2, box.height), rows: box.rows };
  }
  const lines = t.text.split("\n"); const lh = t.fontSize * 1.2;
  const widths = lines.map((l) => ctx.measureText(l).width);
  return { lines, lh, widths, width: Math.max(1, ...widths), height: Math.max(lh, lines.length * lh), rows: undefined };
}

/** Dibuja trozos de distinto estilo desde `x0`; `left` limita las letras (escritura progresiva). */
function drawSegments(ctx: CanvasRenderingContext2D, segments: RunSegment[], x0: number, y: number, left = Infinity, paint?: string, border = false) {
  const outline = border ? (size: number) => { ctx.lineJoin = "round"; ctx.strokeStyle = "rgba(10,8,14,.75)"; ctx.lineWidth = size * 0.12; } : undefined;
  paintSegments(ctx, segments, x0, y, { left, color: paint, outline });
}

/** Trozos con estilo de una palabra (`a`–`b` sobre el texto del título). */
function wordPieces(t: TitleStyle, a: number, b: number) {
  const row = layoutRuns({ ...t, text: t.text.slice(a, b), runs: sliceRuns(t.runs, a, b), indentLeft: 0, indentRight: 0, indentFirst: 0, spaceBefore: 0, spaceAfter: 0 }, measureRun)[0];
  return { segments: row.segments, width: row.width };
}

/** Palabra por palabra: coloca cada palabra por separado para poder animarla (ADR 0065). */
function drawCaption(ctx: CanvasRenderingContext2D, clip: VClip, local: number) {
  const t = clip.title!; const cap = clip.caption!; const m = textSize(ctx, clip);
  const words = captionWords(clip); const on = activeWord(words, local);
  ctx.textBaseline = "middle"; ctx.textAlign = "center";
  if (cap.anim === "una") {
    const w = words[Math.max(0, on)]; if (!w || on < 0) return;
    const p = Math.min(1, (local - w.start) / 0.12);
    ctx.scale(1.35 + 0.25 * p, 1.35 + 0.25 * p); ctx.fillStyle = cap.color;
    const hit = isRich(t) && [...t.text.matchAll(/\S+/g)][on];
    if (hit) { const piece = wordPieces(t, hit.index, hit.index + hit[0].length); drawSegments(ctx, piece.segments, -piece.width / 2, 0, Infinity, cap.color, true); return; }
    outlined(ctx, w.text, 0, 0, t.fontSize);
    return;
  }
  const space = ctx.measureText(" ").width; let i = 0;
  const spans = isRich(t) ? [...t.text.matchAll(/\S+/g)].map((w) => wordPieces(t, w.index, w.index + w[0].length)) : null;
  m.lines.forEach((line, n) => {
    const parts = line.split(/\s+/).filter(Boolean); const widths = parts.map((p, k) => spans?.[i + k]?.width ?? ctx.measureText(p).width);
    const full = widths.reduce((a, b) => a + b, 0) + space * Math.max(0, parts.length - 1);
    let x = t.align === "left" ? -m.width / 2 : t.align === "right" ? m.width / 2 - full : -full / 2;
    const y = -m.height / 2 + m.lh * (n + 0.5);
    parts.forEach((word, k) => {
      const idx = i++; const cx = x + widths[k] / 2; x += widths[k] + space;
      const w = words[idx]; if (!w) return;
      const active = idx === on;
      ctx.save(); ctx.translate(cx, y);
      if (cap.anim === "aparecer") {
        if (idx > on) { ctx.restore(); return; }
        const p = Math.min(1, (local - w.start) / 0.12); ctx.globalAlpha *= p; ctx.translate(0, (1 - p) * t.fontSize * 0.3);
      }
      if (cap.anim === "rebote" && active) { const s = 1 + 0.25 * Math.min(1, (local - w.start) / 0.1); ctx.scale(s, s); }
      if (cap.anim === "resaltar" && active) {
        const pad = t.fontSize * 0.18; ctx.fillStyle = cap.color; ctx.beginPath();
        ctx.roundRect(-widths[k] / 2 - pad, -t.fontSize * 0.62, widths[k] + pad * 2, t.fontSize * 1.2, t.fontSize * 0.3); ctx.fill();
        ctx.fillStyle = "#14121a";
        if (spans?.[idx]) drawSegments(ctx, spans[idx].segments, -widths[k] / 2, 0, Infinity, "#14121a");
        else ctx.fillText(word, 0, 0);
      } else {
        const lit = (cap.anim === "colorear" && idx <= on) || (cap.anim === "rebote" && active);
        ctx.fillStyle = lit ? cap.color : t.color;
        if (spans?.[idx]) drawSegments(ctx, spans[idx].segments, -widths[k] / 2, 0, Infinity, lit ? cap.color : undefined, true);
        else outlined(ctx, word, 0, 0, t.fontSize);
      }
      ctx.restore();
    });
  });
}

/** Borde oscuro suave para que se lea sobre cualquier video. */
function outlined(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number) {
  ctx.lineJoin = "round"; ctx.strokeStyle = "rgba(10,8,14,.75)"; ctx.lineWidth = size * 0.12; ctx.strokeText(text, x, y); ctx.fillText(text, x, y);
}

function drawPlate(ctx: CanvasRenderingContext2D, t: TitleStyle) {
  if (!t.plate || !t.background) return;
  const { width: w, height: h, radius = 0 } = t.plate;
  ctx.fillStyle = t.background; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(radius, w / 2, h / 2)); ctx.fill();
}

function drawTitle(ctx: CanvasRenderingContext2D, clip: VClip, local: number, reveal: number) {
  drawPlate(ctx, clip.title!);
  if (clip.caption) { setFont(ctx, titleFont(clip.title!)); drawCaption(ctx, clip, local); return; }
  const t = clip.title!; const m = textSize(ctx, clip);
  if (t.plate) m.width = Math.max(1, t.plate.width - Math.min(t.fontSize, t.plate.width * 0.1) * 2);
  if (t.background && !t.plate) { const pad = t.fontSize * 0.3; ctx.fillStyle = t.background; ctx.fillRect(-m.width / 2 - pad, -m.height / 2 - pad * 0.6, m.width + pad * 2, m.height + pad * 1.2); }
  ctx.fillStyle = t.color; ctx.textBaseline = "middle"; ctx.textAlign = t.align;
  const x = t.align === "left" ? -m.width / 2 : t.align === "right" ? m.width / 2 : 0;
  let left = reveal >= 1 ? Infinity : Math.ceil(t.text.replace(/\n/g, "").length * reveal);
  if (m.rows) {
    ctx.textBaseline = "alphabetic";
    for (const row of m.rows) {
      const start = -m.width / 2 + row.x;
      // La línea base queda donde la pondría un texto de un solo estilo del tamaño mayor de la línea.
      drawSegments(ctx, row.segments, start, -m.height / 2 + row.top + row.height / 2 + row.size * 0.33, left);
      left -= row.segments.reduce((n, s) => n + s.text.length, 0);
    }
    return;
  }
  m.lines.forEach((l, i) => {
    const part = l.slice(0, Math.max(0, left)); left -= l.length;
    // Al escribirse, la línea parte siempre del mismo borde para que no baile.
    const anchor = reveal < 1 ? (t.align === "right" ? "right" : "left") : t.align;
    ctx.textAlign = anchor;
    const at = reveal < 1 && t.align === "center" ? -ctx.measureText(l).width / 2 : x;
    ctx.fillText(part, at, -m.height / 2 + m.lh * (i + 0.5));
  });
}

const nestedCanvases: HTMLCanvasElement[] = [];
function nestedCanvas(w: number, h: number, depth: number): HTMLCanvasElement {
  const c = (nestedCanvases[depth] ??= createCanvas(w, h));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return c;
}

export interface DrawSource {
  video(clip: VClip): HTMLVideoElement | null; image(mediaId: string, t?: number): HTMLImageElement | HTMLCanvasElement | null;
  /** Clip cuya máscara se está editando: fuera de ella se ve atenuado en vez de desaparecer. */
  ghostRoto?: string | null;
}

/** Dibuja el fotograma del proyecto en `t`. `projW` es el ancho del proyecto: los px de los clips se escalan a la salida. */
export function drawFrame(ctx: CanvasRenderingContext2D, project: VideoProject, projW: number, t: number, src: DrawSource, items = frameAt(project, t)) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  const k = W / projW;
  for (const it of items) drawItem(ctx, W, H, k, project, it, src, t - it.clip.start);
}

function drawItem(ctx: CanvasRenderingContext2D, W: number, H: number, k: number, project: VideoProject, it: FrameItem, src: DrawSource, local: number, depth = 0) {
  const c = it.clip; if (it.alpha <= 0.001 && it.transition?.type !== "flash") return;
  let source: CanvasImageSource | null = null, sw = 0, sh = 0;
  if (c.kind === "adjust") { drawAdjust(ctx, W, H, project, it); return; }
  if (c.kind !== "title") {
    if (c.kind === "sequence") {
      // La secuencia se compone aparte, con fondo transparente, y luego se trata como una imagen.
      if (!it.nested?.length) return;
      const cv = nestedCanvas(W, H, depth), inner = cv.getContext("2d")!;
      inner.setTransform(1, 0, 0, 1, 0, 0); inner.clearRect(0, 0, W, H);
      for (const n of it.nested) drawItem(inner, W, H, k, project, n, src, it.sourceTime - n.clip.start, depth + 1);
      source = cv; sw = W; sh = H;
    } else {
      const m = project.media[c.mediaId ?? ""]; if (!m) return;
      if (m.kind === "video") { const v = src.video(c); if (!v || v.readyState < 2 || !v.videoWidth) return; source = v; sw = v.videoWidth; sh = v.videoHeight; }
      else if (m.kind === "image") { const i = src.image(m.id, local); if (!i) return; source = i; sw = "naturalWidth" in i ? i.naturalWidth : i.width; sh = "naturalHeight" in i ? i.naturalHeight : i.height; }
      else return;
    }
    if (c.adjustments && !isNeutral(c.adjustments)) {
      const d = developed(source, sw, sh, c.adjustments, Math.max(W, H) * 1.25);
      source = d; sw = d.width; sh = d.height;
    }
    const lut = c.lut ? project.luts?.[c.lut.id] : undefined;
    if (lut && c.lut && c.lut.amount > 0) {
      const d = graded(source, sw, sh, lut, c.lut.amount, Math.max(W, H) * 1.25);
      source = d; sw = d.width; sh = d.height;
    }
  }
  if (c.kind !== "title" && source && c.chroma) { const d = keyed(source, sw, sh, c.chroma, Math.max(W, H) * 1.25); source = d; sw = d.width; sh = d.height; }
  if (c.kind !== "title" && source && c.roto) { const d = rotoscoped(source, sw, sh, c, it.sourceTime, Math.max(W, H) * 1.25, src.ghostRoto === c.id); source = d; sw = d.width; sh = d.height; }
  ctx.save();
  if (c.blend) ctx.globalCompositeOperation = c.blend as GlobalCompositeOperation;
  const tr = it.transition; const p = tr?.progress ?? 1;
  if (tr?.type === "wipe") { ctx.beginPath(); ctx.rect(0, 0, W * p, H); ctx.clip(); }
  if (tr?.type === "cortina") { ctx.beginPath(); ctx.rect((W * (1 - p)) / 2, 0, W * p, H); ctx.clip(); }
  if (tr?.type === "iris") { ctx.beginPath(); ctx.arc(W / 2, H / 2, (Math.hypot(W, H) / 2) * p, 0, Math.PI * 2); ctx.clip(); }
  const slide = tr?.type === "slide" ? (1 - p) * W : 0;
  const mo = clipMotion(c, local);
  ctx.globalAlpha = Math.max(0, Math.min(1, it.alpha * mo.alpha));
  ctx.translate(W / 2 + it.xform.x * k + slide + mo.dx * H, H / 2 + it.xform.y * k + mo.dy * H);
  const spin = tr?.type === "giro" ? (1 - p) * -90 : 0;
  const push = tr?.type === "zoom" ? 1 + (1 - p) * 0.45 : tr?.type === "giro" ? 0.55 + 0.45 * p : 1;
  ctx.rotate(((it.xform.rotation + mo.rotation + spin) * Math.PI) / 180);
  ctx.scale(it.xform.scale * k * mo.scale * push, it.xform.scale * k * mo.scale * push);
  if (c.kind === "title") {
    const { ids, patch } = useTextPreview.getState(); // fuente que se está probando en la lista
    drawTitle(ctx, patch && ids.includes(c.id) && c.title ? { ...c, title: patchStyled(c.title, patch as Partial<TitleStyle>) } : c, local, mo.reveal);
  }
  else if (source) {
    // Ajuste "contener" dentro del cuadro del proyecto (en unidades de proyecto)
    const cr = c.crop ?? { l: 0, t: 0, r: 0, b: 0 };
    const cw = sw * (1 - cr.l - cr.r), ch = sh * (1 - cr.t - cr.b);
    const pw = W / k, ph = H / k; const fit = Math.min(pw / cw, ph / ch);
    if (c.stabilize) { const s = stabCorrection(c.stabilize, it.sourceTime); ctx.translate(s.x * cw * fit, s.y * ch * fit); ctx.scale(s.zoom, s.zoom); }
    ctx.drawImage(source, cr.l * sw, cr.t * sh, cw, ch, (-cw * fit) / 2, (-ch * fit) / 2, cw * fit, ch * fit);
  }
  ctx.restore();
  // Destello: un golpe de luz que cubre el cambio de un clip al otro.
  if (tr?.type === "flash") {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = Math.sin(Math.PI * p); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H); ctx.restore();
  }
}

/** Capa de ajuste: toma lo que ya se dibujó debajo, le aplica color y LUT, y lo devuelve con su opacidad. */
function drawAdjust(ctx: CanvasRenderingContext2D, W: number, H: number, project: VideoProject, it: FrameItem) {
  const c = it.clip;
  const adj = c.adjustments && !isNeutral(c.adjustments) ? c.adjustments : null;
  const lut = c.lut && c.lut.amount > 0 ? project.luts?.[c.lut.id] : undefined;
  if (!adj && !lut) return;
  let source: CanvasImageSource = ctx.canvas;
  if (adj) source = developed(source, W, H, adj, Math.max(W, H));
  if (lut) source = graded(source, W, H, lut, c.lut!.amount, Math.max(W, H));
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = Math.max(0, Math.min(1, it.alpha));
  // Dentro de una secuencia el fondo es transparente: la capa no pinta donde no había nada.
  ctx.globalCompositeOperation = "source-atop";
  ctx.drawImage(source, 0, 0, W, H);
  ctx.restore();
}

// ---------- Reproductor (vista previa) ----------

export interface PlayerHost { project(): VideoProject; size(): { w: number; h: number; projW: number }; onTime(t: number): void; onState(playing: boolean): void }

/**
 * Reproduce el proyecto: reloj propio, un elemento multimedia por clip activo sincronizado a ese reloj,
 * audio mezclado con WebAudio (volumen hasta 200 %, fundidos, cruces) y dibujo en un canvas.
 */
export class Player {
  private canvas: HTMLCanvasElement | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private audio: AudioContext | null = null;
  readonly pool = new MediaPool(() => this.audio, previewUrl);
  private graph: MixGraph | null = null;
  private remap = new RemapAudio(() => this.audio, (track) => this.mixer()?.input(this.host.project(), track) ?? null);
  time = 0; playing = false; rate = 1; direction: 1 | -1 = 1;
  /** Reproducir sin sonido (mientras se graba la voz, para que no se cuele en el micrófono). */
  muted = false;
  private raf = 0; private wallStart = 0; private tStart = 0; private token = 0; private busy = false;
  private drawSrc: DrawSource;

  constructor(private host: PlayerHost) {
    try { this.audio = new AudioContext(); } catch { /* sin audio */ }
    this.drawSrc = {
      video: (c) => (this.pool.entry(c.id)?.el as HTMLVideoElement) ?? null,
      image: (id, t) => imageFor(id, t),
    };
  }

  /** Canales del mezclador, creados con el primer sonido. */
  private mixer(): MixGraph | null {
    if (!this.audio) return null;
    return (this.graph ??= new MixGraph(this.audio, true));
  }

  /** Aplica al sonido que ya suena el volumen, balance, silencio y solo del proyecto. */
  private syncMix() {
    const p = this.host.project(); this.graph?.update(p, audioTracks(p));
  }

  /** Pico reciente (izquierda, derecha) de una pista o, sin id, de la salida general. Solo mientras se reproduce. */
  level(trackId?: string): [number, number] {
    if (!this.playing || this.direction !== 1 || !this.graph) return [0, 0];
    const children = trackId ? audioTracks(this.host.project()).filter((t) => t.parent === trackId).map((t) => t.id) : [];
    return this.graph.level(trackId, children);
  }

  attach(canvas: HTMLCanvasElement | null) { this.canvas = canvas; this.ctx2d = canvas?.getContext("2d") ?? null; }
  duration() { return projectDuration(this.host.project()); }

  /** Muestra atenuado lo que la máscara del clip dejaría fuera, mientras se edita. */
  ghostRoto(id: string | null) { this.drawSrc.ghostRoto = id; this.refresh(); }

  /** Dibuja el estado actual sin mover el cabezal (p. ej. tras editar). */
  refresh() { this.syncMix(); void this.seek(this.time); }

  private draw(t: number) {
    const ctx = this.ctx2d; if (!ctx || !this.canvas) return;
    const { w, h } = this.host.size();
    const cw = this.canvas.width, ch = this.canvas.height;
    if (cw !== w || ch !== h) { this.canvas.width = w; this.canvas.height = h; }
    drawFrame(ctx, this.host.project(), this.host.size().projW, t, this.drawSrc);
  }

  /** Fotograma de un solo clip en el instante `t`, como PNG (sin las demás pistas). */
  async captureClip(clipId: string, t: number): Promise<Blob | null> {
    const p = this.host.project(); const { w, h, projW } = this.host.size();
    await this.seek(t);
    const items = frameAt(p, t).filter((i) => i.clip.id === clipId);
    if (!items.length) return null;
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    // Con proxies la vista es de baja resolución: la captura sale siempre del original.
    const full = new MediaPool(() => null); const it = items[0];
    const e = it.clip.kind === "media" ? full.get(it.clip, p) : null;
    if (e) await seekElement(e.el, it.sourceTime);
    for (const n of flatItems(it.nested ?? [])) { const ne = n.clip.kind === "media" ? full.get(n.clip, p) : null; if (ne) await seekElement(ne.el, n.sourceTime); }
    drawFrame(c.getContext("2d")!, p, projW, t, { video: (clip) => (full.entry(clip.id)?.el as HTMLVideoElement) ?? null, image: this.drawSrc.image }, items);
    full.dispose();
    return new Promise((res) => c.toBlob((b) => res(b), "image/png"));
  }

  /** Posiciona el cabezal y dibuja el fotograma exacto (espera a que los videos lleguen). */
  async seek(t: number) {
    const p = this.host.project(); const dur = projectDuration(p);
    this.time = Math.max(0, Math.min(t, Math.max(dur, 0)));
    this.host.onTime(this.time);
    const my = ++this.token; if (this.busy && this.playing) return;
    const items = flatItems(frameAt(p, this.time)); this.busy = true;
    try {
      const waits: Promise<void>[] = [];
      const keep = new Set<string>();
      for (const it of items) {
        keep.add(it.clip.id);
        if (it.clip.kind !== "media") continue;
        const e = this.pool.get(it.clip, p); if (!e) continue;
        if (!this.playing) { e.el.pause(); }
        waits.push(seekElement(e.el, it.sourceTime));
      }
      this.pool.gc(keep);
      await Promise.all(waits);
      if (my === this.token) this.draw(this.time);
    } finally { this.busy = false; }
  }

  private ensureAudio() {
    if (!this.audio) { try { this.audio = new AudioContext(); } catch { /* sin audio */ } }
    void this.audio?.resume();
  }

  play(rate = 1, direction: 1 | -1 = 1) {
    this.ensureAudio();
    const dur = this.duration();
    if (direction === 1 && this.time >= dur - 0.01) this.time = 0;
    this.rate = rate; this.direction = direction; this.tStart = this.time; this.wallStart = performance.now();
    if (!this.playing) { this.playing = true; this.host.onState(true); this.raf = requestAnimationFrame(this.tick); }
    if (direction === -1) this.silence();
  }

  pause() {
    if (!this.playing) return;
    this.playing = false; cancelAnimationFrame(this.raf); this.silence(); this.host.onState(false);
    void this.seek(this.time);
  }

  private silence() { this.remap.stopAll(); for (const id of this.pool.ids()) this.pool.entry(id)?.el.pause(); }

  private tick = () => {
    if (!this.playing) return;
    const p = this.host.project(); const dur = projectDuration(p);
    const t = this.tStart + this.direction * this.rate * ((performance.now() - this.wallStart) / 1000);
    if ((this.direction === 1 && t >= dur) || (this.direction === -1 && t <= 0)) {
      this.time = this.direction === 1 ? dur : 0; this.host.onTime(this.time);
      this.playing = false; this.silence(); this.host.onState(false); void this.seek(this.time); return;
    }
    this.time = t;
    if (this.direction === 1) this.syncForward(p, t); else void this.stepBack(p, t);
    this.host.onTime(t);
    this.raf = requestAnimationFrame(this.tick);
  };

  private async stepBack(p: VideoProject, t: number) {
    if (this.busy) return; this.busy = true;
    try {
      const waits: Promise<void>[] = [];
      for (const it of flatItems(frameAt(p, t))) { if (it.clip.kind !== "media") continue; const e = this.pool.get(it.clip, p); if (e) waits.push(seekElement(e.el, it.sourceTime, 400)); }
      await Promise.all(waits); if (this.playing) this.draw(t);
    } finally { this.busy = false; }
  }

  private syncForward(p: VideoProject, t: number) {
    const keep = new Set<string>(); const now = audibleAt(p, t);
    const need = new Map<string, { clip: VClip; src: number; gain: number | null; track: VTrack }>();
    this.syncMix();
    for (const it of flatItems(frameAt(p, t))) if (it.clip.kind === "media") need.set(it.clip.id, { clip: it.clip, src: it.sourceTime, gain: null, track: it.track });
    for (const a of now) { const n = need.get(a.clip.id); if (n) { n.gain = a.gain; n.track = a.track; } else need.set(a.clip.id, { clip: a.clip, src: a.sourceTime, gain: a.gain, track: a.track }); }
    for (const [id, n] of need) {
      keep.add(id);
      const e = this.pool.get(n.clip, p); if (!e) continue;
      const el = e.el;
      const mix = this.mixer(); if (mix) this.pool.route(e, mix.input(p, n.track));
      if (clipRemapped(n.clip)) {
        // Al revés o con curva: el elemento no puede reproducirse así; se busca el cuadro (el sonido lo da RemapAudio).
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime - n.src) > 0.02 && !el.seeking) el.currentTime = n.src;
        if (e.gain && this.audio) e.gain.gain.setTargetAtTime(0, this.audio.currentTime, 0.015); else el.volume = 0;
        continue;
      }
      const prate = this.rate * clipSpeed(n.clip);
      if (el.paused || el.playbackRate !== prate) {
        el.playbackRate = prate;
        if (Math.abs(el.currentTime - n.src) > 0.05) el.currentTime = n.src;
        void el.play().catch(() => undefined);
      } else if (Math.abs(el.currentTime - n.src) > 0.3) el.currentTime = n.src;
      // con reducción de ruido el sonido lo da RemapAudio: el del elemento se calla
      const g = needsBuffer(n.clip) || this.muted ? 0 : n.gain ?? 0;
      if (e.fx && this.audio) { e.fx.update(n.clip.audioFx, this.audio.currentTime); if (!needsBuffer(n.clip)) fxChains.set(n.clip.id, e.fx); }
      if (e.gain && this.audio) e.gain.gain.setTargetAtTime(g, this.audio.currentTime, 0.015); else el.volume = Math.min(1, g);
    }
    this.remap.sync(t, this.muted ? [] : now, this.rate);
    // Pre-carga lo que empieza en el próximo segundo
    for (const tr of p.tracks) for (const c of tr.clips) {
      if (c.kind !== "media" || need.has(c.id) || c.start < t || c.start > t + 1.2) continue;
      keep.add(c.id); const e = this.pool.get(c, p); if (e && Math.abs(e.el.currentTime - c.in) > 0.05 && e.el.paused) e.el.currentTime = c.in;
    }
    for (const id of this.pool.ids()) if (!keep.has(id)) { const e = this.pool.entry(id)!; if (!e.el.paused) e.el.pause(); }
    this.pool.gc(keep);
    this.draw(t);
  }

  dispose() { this.remap.stopAll(); this.pause(); cancelAnimationFrame(this.raf); this.pool.dispose(); void this.audio?.close(); this.audio = null; this.graph = null; }
}

export { clipEnd, loadImageFor };
