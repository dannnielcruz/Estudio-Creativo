import { setFont } from "../canvasFont";
import {
  applyMotionFx, generatorFrame, numAt, puppetFunction, warpMesh, particlesAt, resolveFrame, wiggleSeed, type LayerAnim, type Composition, type MatteMode, type Layer, type Resolved, type StudioDocument, type TextLayer, isRich,
} from "@estudio/document";
import { trimSubpaths } from "@estudio/document";
import { createCanvas, fontString, layerBounds, paintSegments, renderLayers, textMetrics, textRows } from "../render";

/** Con `reveal` < 1 dibuja solo las primeras letras, conservando la posición del texto completo. */
function drawRevealText(ctx: CanvasRenderingContext2D, l: TextLayer, reveal: number) {
  const m = textMetrics(l);
  const total = m.lines.reduce((s, x) => s + x.length, 0) + Math.max(0, m.lines.length - 1);
  let left = Math.floor(reveal * total + 1e-6);
  if (isRich(l)) {
    ctx.textBaseline = "alphabetic";
    for (const row of textRows(l)) {
      paintSegments(ctx, row.segments, l.x + row.x, l.y + row.baseline, { left });
      left -= row.segments.reduce((n, s) => n + s.text.length, 0) + 1;
    }
    return;
  }
  setFont(ctx, fontString(l)); ctx.fillStyle = l.color; ctx.textBaseline = "top"; ctx.textAlign = "left";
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
  if (r.shadow) {
    const base = l.fx?.shadow ?? { enabled: true, color: "#000000", opacity: 0, dx: 0, dy: 0, blur: 0 };
    const sh = { ...base, enabled: true, ...(r.shadow.opacity !== undefined ? { opacity: r.shadow.opacity } : {}), ...(r.shadow.dx !== undefined ? { dx: r.shadow.dx } : {}), ...(r.shadow.dy !== undefined ? { dy: r.shadow.dy } : {}), ...(r.shadow.blur !== undefined ? { blur: r.shadow.blur } : {}) };
    out = { ...out, fx: { ...out.fx, shadow: sh } };
  }
  if (c) {
    if (out.kind === "text") out = { ...out, color: c };
    else if (out.kind === "shape") out = out.shape === "line" ? { ...out, stroke: c } : out.fill ? { ...out, fill: c } : { ...out, stroke: c };
    else if (out.kind === "path") out = out.fill ? { ...out, fill: c } : { ...out, stroke: c };
  }
  return out;
}

/** La capa como molde: copias que nacen, vuelan y se apagan. El molde se dibuja una sola vez. */
function drawParticles(ctx: CanvasRenderingContext2D, doc: StudioDocument, l: Layer, a: LayerAnim, t: number) {
  const b = layerBounds(l), pad = 4;
  const w = Math.max(1, Math.ceil(b.width) + pad * 2), h = Math.max(1, Math.ceil(b.height) + pad * 2);
  if (w > 8192 || h > 8192) return;
  const sprite = createCanvas(w, h), sx = sprite.getContext("2d")!;
  sx.translate(pad - b.x, pad - b.y);
  renderLayers(sx, { ...doc, layers: [{ ...l, opacity: 1, blendMode: "normal" }] }, { allLayers: doc.layers });
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  const nowX = numAt(a, "x", t), nowY = numAt(a, "y", t);
  ctx.globalCompositeOperation = l.blendMode === "normal" ? "source-over" : (l.blendMode as GlobalCompositeOperation);
  for (const p of particlesAt(a.particles!, t, wiggleSeed(l.id))) {
    if (p.scale <= 0 || p.opacity <= 0) continue;
    // Un emisor que se mueve deja estela: cada partícula salió de donde estaba la capa al nacer.
    const ex = numAt(a, "x", Math.max(0, p.birth)) - nowX, ey = numAt(a, "y", Math.max(0, p.birth)) - nowY;
    ctx.save();
    ctx.globalAlpha = l.opacity * p.opacity;
    ctx.translate(cx + ex + p.dx, cy + ey + p.dy); ctx.rotate((p.rotation * Math.PI) / 180); ctx.scale(p.scale, p.scale);
    ctx.drawImage(sprite, -w / 2, -h / 2);
    ctx.restore();
  }
}

/** La capa doblada por los huesos: se pinta sola en reposo y se deforma como con la marioneta. */
function drawSkinned(ctx: CanvasRenderingContext2D, doc: StudioDocument, l: Layer, r: Resolved, anim: LayerAnim | undefined, t: number) {
  const b = layerBounds(l), pad = 8;
  const tf = ctx.getTransform();
  // Resolución del destino, sin pasar de un tamaño razonable.
  const scale = Math.min(Math.max(1e-3, Math.hypot(tf.a, tf.b)), 4096 / Math.max(1, b.width + pad * 2, b.height + pad * 2));
  const ox = Math.floor(b.x) - pad, oy = Math.floor(b.y) - pad;
  const w = Math.max(1, Math.ceil((b.width + pad * 2 + 1) * scale)), h = Math.max(1, Math.ceil((b.height + pad * 2 + 1) * scale));
  const sprite = createCanvas(w, h), sx = sprite.getContext("2d", { willReadFrequently: true })!;
  sx.setTransform(scale, 0, 0, scale, -ox * scale, -oy * scale);
  drawResolved(sx, doc, { ...l, opacity: 1, blendMode: "normal" }, { ...r, matrix: [1, 0, 0, 1, 0, 0], opacity: 1, skin: undefined }, anim, t);
  const f = puppetFunction(r.skin!.map((p) => ({ x: (p.x - ox) * scale, y: (p.y - oy) * scale, tx: (p.tx - ox) * scale, ty: (p.ty - oy) * scale })));
  const warped = warpMesh(sx.getImageData(0, 0, w, h).data, w, h, f, 48);
  if (!warped) return;
  const out = createCanvas(warped.width, warped.height);
  out.getContext("2d")!.putImageData(new ImageData(warped.data as Uint8ClampedArray<ArrayBuffer>, warped.width, warped.height), 0, 0);
  ctx.save();
  ctx.transform(...r.matrix);
  ctx.globalAlpha = l.opacity * r.opacity;
  ctx.globalCompositeOperation = l.blendMode === "normal" ? "source-over" : (l.blendMode as GlobalCompositeOperation);
  ctx.drawImage(out, ox + warped.offsetX / scale, oy + warped.offsetY / scale, warped.width / scale, warped.height / scale);
  ctx.restore();
}

function drawResolved(ctx: CanvasRenderingContext2D, doc: StudioDocument, l: Layer, r: Resolved, anim?: LayerAnim, t = 0) {
  if (r.skin) { drawSkinned(ctx, doc, l, r, anim, t); return; }
  ctx.save();
  ctx.transform(...r.matrix);
  let sl = styledLayer(l, r);
  if (sl.kind === "path" && sl.generator) sl = { ...sl, subpaths: generatorFrame(sl, t) };
  if (anim?.particles) { drawParticles(ctx, doc, sl, anim, t); ctx.restore(); return; }
  if (sl.kind === "path" && r.trim && (r.trim.start > 0 || r.trim.end < 1)) {
    // el recorte afecta al trazo: el relleno se dibuja entero y el trazo recortado va encima
    const layers: Layer[] = [];
    if (sl.fill) layers.push({ ...sl, stroke: null, strokeWidth: 0 });
    if (sl.stroke) layers.push({ ...sl, id: sl.id + "-trim", fill: null, subpaths: trimSubpaths(sl.subpaths, r.trim.start, r.trim.end) });
    renderLayers(ctx, { ...doc, layers }, { allLayers: doc.layers });
  } else if (sl.kind === "text" && r.reveal < 1) {
    ctx.globalAlpha = sl.opacity;
    ctx.globalCompositeOperation = sl.blendMode === "normal" ? "source-over" : (sl.blendMode as GlobalCompositeOperation);
    drawRevealText(ctx, sl, r.reveal);
  } else renderLayers(ctx, { ...doc, layers: [sl] }, { allLayers: doc.layers });
  ctx.restore();
}

/** Desenfoque gaussiano aproximado (3 pasadas de caja) sobre un lienzo, con alfa premultiplicado. */
export function cpuBlur(c: HTMLCanvasElement, radius: number) {
  const x = c.getContext("2d")!, w = c.width, h = c.height;
  const img = x.getImageData(0, 0, w, h), d = img.data;
  const buf = new Float32Array(w * h * 4);
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; buf[i] = d[i] * a; buf[i + 1] = d[i + 1] * a; buf[i + 2] = d[i + 2] * a; buf[i + 3] = d[i + 3]; }
  const r = Math.max(1, Math.round(radius / 1.7));
  const tmp = new Float32Array(buf.length);
  const pass = (src: Float32Array, dst: Float32Array, horizontal: boolean) => {
    const len = horizontal ? w : h, lines = horizontal ? h : w, step = horizontal ? 4 : w * 4, lineStep = horizontal ? w * 4 : 4;
    for (let ln = 0; ln < lines; ln++) {
      const base = ln * lineStep;
      for (let ch = 0; ch < 4; ch++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += src[base + Math.min(len - 1, Math.max(0, k)) * step + ch];
        for (let i = 0; i < len; i++) {
          dst[base + i * step + ch] = sum / (2 * r + 1);
          sum += src[base + Math.min(len - 1, i + r + 1) * step + ch] - src[base + Math.max(0, i - r) * step + ch];
        }
      }
    }
  };
  for (let n = 0; n < 3; n++) { pass(buf, tmp, true); pass(tmp, buf, false); }
  for (let i = 0; i < d.length; i += 4) {
    const a = buf[i + 3] / 255;
    d[i + 3] = Math.round(buf[i + 3]);
    d[i] = a > 0 ? Math.round(buf[i] / a) : 0; d[i + 1] = a > 0 ? Math.round(buf[i + 1] / a) : 0; d[i + 2] = a > 0 ? Math.round(buf[i + 2] / a) : 0;
  }
  x.putImageData(img, 0, 0);
}

/** Dibuja la capa; con efectos animados la pasa antes por un lienzo temporal. */
function drawLayerFx(ctx: CanvasRenderingContext2D, doc: StudioDocument, l: Layer, r: Resolved, anim?: LayerAnim, t = 0) {
  const fx = r.fx;
  if (r.blur <= 0.05 && !fx) { drawResolved(ctx, doc, l, r, anim, t); return; }
  const w = ctx.canvas.width, h = ctx.canvas.height, tf = ctx.getTransform(), scale = Math.hypot(tf.a, tf.b);
  const buf = createCanvas(w, h), tx = buf.getContext("2d", { willReadFrequently: !!fx })!;
  tx.setTransform(tf); drawResolved(tx, doc, l, r, anim, t);
  if (fx && (fx.waveAmp || fx.tint || fx.noise || fx.grad)) {
    const img = tx.getImageData(0, 0, w, h);
    applyMotionFx(img.data, w, h, fx, scale);
    tx.putImageData(img, 0, 0);
  }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawBlurred(ctx, buf, r.blur * scale);
  if (fx?.glow) {
    // el brillo es una copia desenfocada sumada encima
    ctx.globalCompositeOperation = "lighter";
    const copy = createCanvas(w, h); copy.getContext("2d")!.drawImage(buf, 0, 0);
    drawBlurred(ctx, copy, fx.glow * scale);
  }
  ctx.restore();
}

function drawBlurred(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, px: number) {
  if (px <= 0.05) ctx.drawImage(src, 0, 0);
  else if (typeof (ctx as unknown as { filter?: unknown }).filter === "string") { ctx.filter = `blur(${px.toFixed(2)}px)`; ctx.drawImage(src, 0, 0); ctx.filter = "none"; }
  else {
    const c = createCanvas(src.width, src.height); c.getContext("2d")!.drawImage(src, 0, 0);
    cpuBlur(c, px); ctx.drawImage(c, 0, 0);
  }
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
function drawWithMatte(ctx: CanvasRenderingContext2D, doc: StudioDocument, l: Layer, r: Resolved, src: Layer | null, sr: Resolved | undefined, mode: MatteMode, anim?: LayerAnim, t = 0) {
  const w = ctx.canvas.width, h = ctx.canvas.height, tf = ctx.getTransform();
  const a = createCanvas(w, h), b = createCanvas(w, h);
  const ax = a.getContext("2d")!, bx = b.getContext("2d")!;
  ax.setTransform(tf); drawLayerFx(ax, doc, l, r, anim, t);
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
  // Lo lejano se dibuja primero; a igual profundidad manda el orden de las capas.
  const ordered = [...doc.layers].sort((a, b) => (res.get(b.id)?.depth ?? 0) - (res.get(a.id)?.depth ?? 0));
  for (const l of ordered) {
    if (opts.only && l.id !== opts.only) continue;
    if (hidden.has(l.id) && !opts.only) continue;
    const r = res.get(l.id);
    if (!r || !r.visible || r.opacity <= 0) continue;
    const m = comp.anims[l.id]?.matte;
    const src = m ? doc.layers.find((x) => x.id === m.layerId) ?? null : null;
    if (m && src && !opts.only) drawWithMatte(ctx, doc, l, r, src, res.get(src.id), m.mode, comp.anims[l.id], t);
    else drawLayerFx(ctx, doc, l, r, comp.anims[l.id], t);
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
