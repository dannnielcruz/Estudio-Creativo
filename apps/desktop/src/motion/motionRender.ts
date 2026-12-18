import {
  resolveFrame, type Composition, type MatteMode, type Layer, type Resolved, type StudioDocument, type TextLayer,
} from "@estudio/document";
import { createCanvas, fontString, layerBounds, renderLayers, textMetrics } from "../render";

/** Con `reveal` < 1 dibuja solo las primeras letras, conservando la posición del texto completo. */
function drawRevealText(ctx: CanvasRenderingContext2D, l: TextLayer, reveal: number) {
  const m = textMetrics(l);
  const total = m.lines.reduce((s, x) => s + x.length, 0) + Math.max(0, m.lines.length - 1);
  let left = Math.floor(reveal * total + 1e-6);
  ctx.font = fontString(l); ctx.fillStyle = l.color; ctx.textBaseline = "top"; ctx.textAlign = "left";
  m.lines.forEach((t, i) => {
    const n = Math.max(0, Math.min(t.length, left)); left -= t.length + 1;
    if (n <= 0) return;
    const off = l.align === "center" ? (m.width - m.widths[i]) / 2 : l.align === "right" ? m.width - m.widths[i] : 0;
    ctx.fillText(t.slice(0, n), l.x + off, l.y + i * m.lh);
  });
}

/** Aplica color y opacidad animados a una copia de la capa. */
export function styledLayer(l: Layer, r: Resolved): Layer {
  const c = r.color;
  let out: Layer = r.opacity === 1 ? l : { ...l, opacity: l.opacity * r.opacity };
  if (c) {
    if (out.kind === "text") out = { ...out, color: c };
    else if (out.kind === "shape") out = out.shape === "line" ? { ...out, stroke: c } : out.fill ? { ...out, fill: c } : { ...out, stroke: c };
    else if (out.kind === "path") out = out.fill ? { ...out, fill: c } : { ...out, stroke: c };
  }
  return out;
}

function drawResolved(ctx: CanvasRenderingContext2D, doc: StudioDocument, l: Layer, r: Resolved) {
  ctx.save();
  ctx.transform(...r.matrix);
  const sl = styledLayer(l, r);
  if (sl.kind === "text" && r.reveal < 1) {
    ctx.globalAlpha = sl.opacity;
    ctx.globalCompositeOperation = sl.blendMode === "normal" ? "source-over" : (sl.blendMode as GlobalCompositeOperation);
    drawRevealText(ctx, sl, r.reveal);
  } else renderLayers(ctx, { ...doc, layers: [sl] }, { allLayers: doc.layers });
  ctx.restore();
}

/** Convierte el lienzo en una máscara de alfa según el modo (la luminosidad pondera por alfa). */
function toMatteAlpha(c: HTMLCanvasElement, mode: MatteMode) {
  const x = c.getContext("2d")!;
  const img = x.getImageData(0, 0, c.width, c.height); const d = img.data;
  const luma = mode === "luma" || mode === "lumaInv", inv = mode === "alphaInv" || mode === "lumaInv";
  for (let i = 0; i < d.length; i += 4) {
    let a = d[i + 3] / 255;
    if (luma) a *= (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    if (inv) a = 1 - a;
    d[i] = d[i + 1] = d[i + 2] = 0; d[i + 3] = Math.round(a * 255);
  }
  x.putImageData(img, 0, 0);
}

/** Dibuja `l` recortada por su mate de pista: capa y fuente en lienzos temporales con la misma transformación. */
function drawWithMatte(ctx: CanvasRenderingContext2D, doc: StudioDocument, l: Layer, r: Resolved, src: Layer | null, sr: Resolved | undefined, mode: MatteMode) {
  const w = ctx.canvas.width, h = ctx.canvas.height, tf = ctx.getTransform();
  const a = createCanvas(w, h), b = createCanvas(w, h);
  const ax = a.getContext("2d")!, bx = b.getContext("2d")!;
  ax.setTransform(tf); drawResolved(ax, doc, l, r);
  if (src && sr && sr.visible && sr.opacity > 0) { bx.setTransform(tf); drawResolved(bx, doc, src, sr); }
  toMatteAlpha(b, mode);
  ax.setTransform(1, 0, 0, 1, 0, 0); ax.globalCompositeOperation = "destination-in"; ax.drawImage(b, 0, 0);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; ctx.drawImage(a, 0, 0); ctx.restore();
}

export interface FrameOptions { transparent?: boolean; only?: string | null }

/** Dibuja la composición en el instante `t` (coordenadas de documento; el contexto puede venir escalado). */
export function renderMotionFrame(ctx: CanvasRenderingContext2D, doc: StudioDocument, comp: Composition, t: number, opts: FrameOptions = {}) {
  ctx.save();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, doc.width, doc.height);
  if (doc.background && !opts.transparent) { ctx.fillStyle = doc.background; ctx.fillRect(0, 0, doc.width, doc.height); }
  ctx.beginPath(); ctx.rect(0, 0, doc.width, doc.height); ctx.clip();
  const res = resolveFrame(doc, comp, t, layerBounds);
  const hidden = new Set<string>();
  for (const l of doc.layers) { const m = comp.anims[l.id]?.matte; if (m && doc.layers.some((x) => x.id === m.layerId)) hidden.add(m.layerId); }
  for (const l of doc.layers) {
    if (opts.only && l.id !== opts.only) continue;
    if (hidden.has(l.id) && !opts.only) continue;
    const r = res.get(l.id);
    if (!r || !r.visible || r.opacity <= 0) continue;
    const m = comp.anims[l.id]?.matte;
    const src = m ? doc.layers.find((x) => x.id === m.layerId) ?? null : null;
    if (m && src && !opts.only) drawWithMatte(ctx, doc, l, r, src, res.get(src.id), m.mode);
    else drawResolved(ctx, doc, l, r);
  }
  ctx.restore();
}

let scratch: HTMLCanvasElement | null = null;

/** Fotogramas fantasma (papel cebolla): anteriores en rojo, siguientes en verde. */
export function renderOnion(
  ctx: CanvasRenderingContext2D, doc: StudioDocument, comp: Composition, t: number,
  o: { before: number; after: number; stepFrames: number; solo: boolean }, selected: string | null,
) {
  const step = o.stepFrames / comp.fps;
  const jobs: { tt: number; tint: string; alpha: number }[] = [];
  for (let k = o.before; k >= 1; k--) jobs.push({ tt: t - k * step, tint: "#ff4d6d", alpha: 0.42 / k });
  for (let k = o.after; k >= 1; k--) jobs.push({ tt: t + k * step, tint: "#2dd4bf", alpha: 0.42 / k });
  const wpx = ctx.canvas.width, hpx = ctx.canvas.height;
  if (!scratch) scratch = createCanvas(wpx, hpx);
  if (scratch.width !== wpx || scratch.height !== hpx) { scratch.width = wpx; scratch.height = hpx; }
  const sx = scratch.getContext("2d")!;
  const scale = wpx / doc.width;
  for (const j of jobs) {
    if (j.tt < 0 || j.tt > comp.duration + 1e-9) continue;
    sx.setTransform(1, 0, 0, 1, 0, 0); sx.clearRect(0, 0, wpx, hpx);
    sx.setTransform(scale, 0, 0, scale, 0, 0);
    renderMotionFrame(sx, doc, comp, j.tt, { transparent: true, only: o.solo ? selected : null });
    sx.setTransform(1, 0, 0, 1, 0, 0);
    sx.globalCompositeOperation = "source-atop"; sx.globalAlpha = 0.6; sx.fillStyle = j.tint; sx.fillRect(0, 0, wpx, hpx);
    sx.globalCompositeOperation = "source-over"; sx.globalAlpha = 1;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = Math.min(0.6, j.alpha * 1.6); ctx.drawImage(scratch, 0, 0); ctx.restore();
  }
}
