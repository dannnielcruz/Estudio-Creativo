// Exportadores puros de Motion: Lottie JSON, GIF animado y PNG animado (APNG).
// El video (MP4/WebM) se codifica en la app porque necesita WebCodecs.
import { activeWarp } from "./textwarp";
import { activeOverlays } from "./layerfx";
import { fpsRational } from "./timebase";
import { expandLoops, EFFECT_PROPS, TRIM_PROPS, WIGGLE_PROPS, numAt, pathSampler, type Composition, type LayerAnim, type PropId } from "./motion";
import { clampNum, parseHexColor, type Keyframe } from "./keyframes";
import { boundsOf } from "./path";
import { gradientGeometry, isGradient, boxOfLayer, paintFallbackColor, colorAlpha, hasStopAlpha } from "./vector";
import type { Paint, PathLayer, ShapeLayer, StudioDocument, TextLayer } from "./types";
import { rigExportWarnings, rigMoves, rigidFollow } from "./rig";

// =====================================================================
// Lottie
// =====================================================================

export interface LottieResult { json: any; warnings: string[] }

const rgb01 = (c: string): [number, number, number, number] => {
  const p = parseHexColor(colorAlpha(c).color) ?? [0, 0, 0];
  return [+(p[0] / 255).toFixed(4), +(p[1] / 255).toFixed(4), +(p[2] / 255).toFixed(4), 1];
};
const r4 = (n: number) => +n.toFixed(4);

const staticProp = (k: any) => ({ a: 0, k });

/** Fotogramas Lottie a partir de una pista propia (conserva el suavizado) o, si no, de un valor por fotograma. */
function lottieKeys(track: Keyframe[], fps: number, map: (k: Keyframe) => number[]): any[] {
  const out: any[] = [];
  track.forEach((k, i) => {
    const kf: any = { t: r4(k.t * fps), s: map(k) };
    if (i < track.length - 1) {
      if (k.ease === "hold") kf.h = 1;
      else { kf.o = { x: [r4(k.ease[0])], y: [r4(k.ease[1])] }; kf.i = { x: [r4(k.ease[2])], y: [r4(k.ease[3])] }; }
    }
    out.push(kf);
  });
  return out;
}

function bakedKeys(t0: number, t1: number, fps: number, fn: (t: number) => number[]): any[] {
  const f0 = Math.floor(t0 * fps), f1 = Math.ceil(t1 * fps);
  const out: any[] = [];
  for (let f = f0; f <= f1; f++) {
    const kf: any = { t: f, s: fn(f / fps) };
    if (f < f1) { kf.o = { x: [0], y: [0] }; kf.i = { x: [1], y: [1] }; }
    out.push(kf);
  }
  return out;
}

interface Chan { tracks: Keyframe[][]; fn: (t: number) => number }

/** Canal escalar: una sola pista → conserva suavizados; varias → se hornea por fotograma; ninguna → fijo. */
function scalarChannel(c: Chan, fps: number, scale = 1) {
  if (!c.tracks.length) return staticProp(r4(c.fn(0) * scale));
  if (c.tracks.length === 1) return { a: 1, k: lottieKeys(c.tracks[0], fps, (k) => [r4(c.fn(k.t) * scale)]) };
  const times = c.tracks.flat().map((k) => k.t);
  return { a: 1, k: bakedKeys(Math.min(...times), Math.max(...times), fps, (t) => [r4(c.fn(t) * scale)]) };
}

function sameEase(a: Keyframe[], b: Keyframe[]) {
  return a.length === b.length && a.every((k, i) => Math.abs(k.t - b[i].t) < 1e-6 && JSON.stringify(k.ease) === JSON.stringify(b[i].ease));
}

const tracksOf = (a: LayerAnim | undefined, ...props: PropId[]) =>
  props.map((p) => a?.tracks[p]).filter((t): t is Keyframe[] => !!t && t.length > 0);

const BLEND_NUM = ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"];

const firstFamily = (f: string) => f.split(",")[0].replace(/["']/g, "").trim() || "Arial";

function lottiePaint(p: Paint | null, box: { x: number; y: number; width: number; height: number }, dx: number, dy: number, rule: "nonzero" | "evenodd", warn: (s: string) => void, override: Chan | null, fps: number): any | null {
  if (override) {
    const base = { o: staticProp(100), r: rule === "evenodd" ? 2 : 1, nm: "Relleno" };
    return { ty: "fl", ...base, c: colorProp(override, fps) };
  }
  if (!p) return null;
  if (typeof p !== "string" && !isGradient(p)) { warn("Un motivo de relleno se exporta con su color sólido."); return { ty: "fl", c: staticProp(rgb01(paintFallbackColor(p))), o: staticProp(100), r: rule === "evenodd" ? 2 : 1, nm: "Relleno" }; }
  if (!isGradient(p)) return { ty: "fl", c: staticProp(rgb01(p)), o: staticProp(100), r: rule === "evenodd" ? 2 : 1, nm: "Relleno" };
  if (p.type === "conic") { warn("El degradado cónico se exporta como radial."); }
  const geo = gradientGeometry(p, box) as any;
  const stops: number[] = [];
  p.stops.forEach((s) => { const c = rgb01(s.color); stops.push(r4(s.offset), c[0], c[1], c[2]); });
  // Las paradas de opacidad van al final del mismo arreglo: pares (posición, alfa).
  if (hasStopAlpha(p)) p.stops.forEach((s) => stops.push(r4(s.offset), r4(colorAlpha(s.color).alpha)));
  const s = "r" in geo || "start" in geo ? [geo.cx + dx, geo.cy + dy] : [geo.x1 + dx, geo.y1 + dy];
  const e = "r" in geo || "start" in geo ? [geo.cx + (geo.r ?? Math.max(box.width, box.height) / 2) + dx, geo.cy + dy] : [geo.x2 + dx, geo.y2 + dy];
  void warn;
  return { ty: "gf", o: staticProp(100), r: rule === "evenodd" ? 2 : 1, t: "r" in geo || "start" in geo ? 2 : 1, s: staticProp(s), e: staticProp(e), g: { p: p.stops.length, k: staticProp(stops) }, nm: "Degradado" };
}

function colorProp(c: Chan & { colorTrack?: Keyframe[]; staticColor?: string }, fps: number) {
  const tr = c.colorTrack;
  if (tr && tr.length) return { a: 1, k: lottieKeys(tr, fps, (k) => rgb01(String(k.v))) };
  return staticProp(rgb01(c.staticColor ?? "#000000"));
}

function lottieStroke(p: Paint | null, w: number, cap: string, join: string, dash: number[], warn: (s: string) => void, name: string): any | null {
  if (!p || w <= 0) return null;
  let col = "#000000";
  if (isGradient(p)) { col = p.stops[Math.floor(p.stops.length / 2)]?.color ?? "#000000"; warn(`“${name}”: el borde con degradado se exporta con un color sólido.`); }
  else if (typeof p !== "string") { col = paintFallbackColor(p); warn(`“${name}”: el borde con motivo se exporta con un color sólido.`); }
  else col = p;
  const st: any = { ty: "st", c: staticProp(rgb01(col)), o: staticProp(Math.round(colorAlpha(col).alpha * 100)), w: staticProp(w), lc: cap === "butt" ? 1 : cap === "round" ? 2 : 3, lj: join === "miter" ? 1 : join === "round" ? 2 : 3, ml: 4, nm: "Borde" };
  if (dash.length) st.d = dash.map((v, i) => ({ n: i % 2 ? "g" : "d", nm: "dash", v: staticProp(v) }));
  return st;
}

const groupTransform = () => ({ ty: "tr", p: staticProp([0, 0]), a: staticProp([0, 0]), s: staticProp([100, 100]), r: staticProp(0), o: staticProp(100), sk: staticProp(0), sa: staticProp(0) });

/** Exporta la composición a Lottie (JSON). Devuelve también avisos sobre lo que no se pudo representar. */
export interface LottieImage { src: string; x: number; y: number; width: number; height: number }
/** `rasterText` dibuja una capa de texto sola: Lottie solo admite un estilo por texto. */
export interface LottieOptions { rasterText?(layer: TextLayer): LottieImage | null }

export function exportLottie(doc: StudioDocument, source: Composition, opts: LottieOptions = {}): LottieResult {
  const comp = expandLoops(source);
  const warnings: string[] = [];
  const warn = (s: string) => { if (!warnings.includes(s)) warnings.push(s); };
  if (comp.anims["@camera"]) warn("La cámara 2.5D no se exporta a Lottie.");
  for (const w of rigExportWarnings(comp, doc.layers, "Lottie")) warn(w);
  const fps = comp.fps, W = doc.width, H = doc.height;
  const op = Math.max(1, Math.round(comp.duration * fps));
  const layers: any[] = [];
  const assets: any[] = [];
  const fonts: any[] = [];
  const indexOf = new Map<string, number>();
  const ordered = doc.layers.slice().reverse(); // Lottie lista la capa superior primero
  ordered.forEach((l, i) => indexOf.set(l.id, i + 1));
  const bgInd = ordered.length + 1;

  for (const l of ordered) {
    const a = comp.anims[l.id];
    const box = boxOfLayer(l);
    const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // Origen del contenido de la capa (texto: línea base; el resto: coordenadas absolutas)
    let origin = { x: 0, y: 0 };
    if (l.kind === "text") {
      const tl = l as TextLayer; const w = box.width;
      origin = { x: tl.align === "center" ? tl.x + w / 2 : tl.align === "right" ? tl.x + w : tl.x, y: tl.y + tl.fontSize * 0.86 };
    }
    if (activeOverlays(l).length) warn(`“${l.name}”: las superposiciones de color y degradado no se exportan a Lottie.`);
    if (l.kind === "path" && l.generator?.speed) warn(`“${l.name}”: la forma generativa se exporta quieta a Lottie.`);
    if (l.repeater) warn(`“${l.name}”: el repetidor no se exporta a Lottie (sale una sola copia).`);
    if (a && EFFECT_PROPS.some((p) => a.tracks[p]?.length || a.values[p] !== undefined)) warn(`“${l.name}”: los efectos animados (desenfoque, sombra, brillo, tinte, ruido, ondas y degradado) no se exportan a Lottie.`);
    if (a && [...WIGGLE_PROPS, ...TRIM_PROPS].some((p) => a.tracks[p]?.length || a.values[p] !== undefined)) warn(`“${l.name}”: la oscilación y el recorte de trazo no se exportan a Lottie.`);
    if (a?.particles) warn(`“${l.name}”: las partículas no se exportan a Lottie.`);
    if (a && (a.tracks.z?.length || a.values.z !== undefined)) warn(`“${l.name}”: la profundidad 2.5D no se exporta a Lottie.`);
    if (a?.matte) warn(`“${l.name}”: el mate de pista no se exporta a Lottie (la capa se verá sin recorte).`);
    const hasPath = !!(a?.pathLayerId && doc.layers.find((x) => x.id === a.pathLayerId)?.kind === "path");
    const sampler = hasPath ? pathSampler(doc.layers.find((x) => x.id === a!.pathLayerId) as PathLayer) : null;
    const pathOn = !!sampler;
    if (a?.pathLayerId && !pathOn) warn(`“${l.name}”: el trazado asignado ya no existe.`);

    const ax = (t: number) => center.x + numAt(a, "anchorX", t), ay = (t: number) => center.y + numAt(a, "anchorY", t);
    const pathOff = (t: number) => { if (!sampler) return { x: 0, y: 0, ang: 0 }; const p = sampler.at(numAt(a, "pathT", t) / 100); return { x: p.x - center.x, y: p.y - center.y, ang: a?.autoOrient ? p.angle : 0 }; };
    const px = (t: number) => ax(t) + numAt(a, "x", t) + pathOff(t).x, py = (t: number) => ay(t) + numAt(a, "y", t) + pathOff(t).y;
    const pathTr = pathOn ? tracksOf(a, "pathT") : [];
    const xChan: Chan = { tracks: [...tracksOf(a, "x", "anchorX"), ...pathTr], fn: px };
    const yChan: Chan = { tracks: [...tracksOf(a, "y", "anchorY"), ...pathTr], fn: py };

    const sxT = a?.tracks.scaleX, syT = a?.tracks.scaleY;
    let sProp: any;
    if (!sxT?.length && !syT?.length) sProp = staticProp([numAt(a, "scaleX", 0), numAt(a, "scaleY", 0), 100]);
    else if (sxT?.length && syT?.length && sameEase(sxT, syT)) sProp = { a: 1, k: lottieKeys(sxT, fps, (k) => [numAt(a, "scaleX", k.t), numAt(a, "scaleY", k.t), 100]) };
    else {
      const times = [...(sxT ?? []), ...(syT ?? [])].map((k) => k.t);
      sProp = { a: 1, k: bakedKeys(Math.min(...times), Math.max(...times), fps, (t) => [r4(numAt(a, "scaleX", t)), r4(numAt(a, "scaleY", t)), 100]) };
    }
    const rotChan: Chan = { tracks: [...tracksOf(a, "rotation"), ...(pathOn && a?.autoOrient ? pathTr : [])], fn: (t) => numAt(a, "rotation", t) + pathOff(t).ang };
    const opChan: Chan = { tracks: tracksOf(a, "opacity"), fn: (t) => numAt(a, "opacity", t) };
    const aProp = (() => {
      const tr = tracksOf(a, "anchorX", "anchorY");
      if (!tr.length) return staticProp([r4(ax(0) - origin.x), r4(ay(0) - origin.y), 0]);
      const times = tr.flat().map((k) => k.t);
      return { a: 1, k: bakedKeys(Math.min(...times), Math.max(...times), fps, (t) => [r4(ax(t) - origin.x), r4(ay(t) - origin.y), 0]) };
    })();

    // Pegada a un hueso: posición y giro se escriben fotograma a fotograma.
    const follow = rigidFollow(comp, l.id);
    const at = (t: number) => follow!(t, px(t), py(t), rotChan.fn(t));
    const baked = (fn: (t: number) => number): any => (rigMoves(comp) ? { a: 1, k: bakedKeys(0, comp.duration, fps, (t) => [r4(fn(t))]) } : staticProp(r4(fn(0))));

    const ks: any = {
      o: scalarChannel(opChan, fps, l.opacity),
      r: scalarChannel(rotChan, fps),
      p: { s: true, x: scalarChannel(xChan, fps), y: scalarChannel(yChan, fps) },
      a: aProp, s: sProp,
    };
    if (follow) { ks.r = baked((t) => at(t).rot); ks.p = { s: true, x: baked((t) => at(t).x), y: baked((t) => at(t).y) }; }

    const lay: any = {
      ddd: 0, ind: indexOf.get(l.id), nm: l.name, sr: 1, ks,
      ao: 0, ip: r4((a?.inT ?? 0) * fps), op: r4(clampNum((a?.outT ?? comp.duration) * fps, 0, op)), st: 0,
      bm: Math.max(0, BLEND_NUM.indexOf(l.blendMode)),
    };
    if (!l.visible) lay.hd = true;
    if (a?.parentId && indexOf.has(a.parentId)) lay.parent = indexOf.get(a.parentId);

    const colorTrack = a?.tracks.color; const colorStatic = typeof a?.values.color === "string" && a.values.color ? (a.values.color as string) : undefined;
    const hasColor = !!(colorTrack?.length || colorStatic);
    const override: any = hasColor ? { tracks: [], fn: () => 0, colorTrack, staticColor: colorStatic } : null;
    let image: LottieImage | null = null;

    if (l.kind === "raster") {
      const asset = l.assetId ? doc.assets[l.assetId] : null;
      if (!asset) { lay.ty = 3; } // nulo (capa transparente)
      else {
        const id = `img_${l.assetId}_${l.id}`;
        assets.push({ id, w: Math.round(l.width), h: Math.round(l.height), u: "", p: asset.src, e: 1 });
        lay.ty = 2; lay.refId = id;
        // el contenido arranca en (l.x, l.y)
        origin = { x: l.x, y: l.y };
        lay.ks.a = a && tracksOf(a, "anchorX", "anchorY").length
          ? { a: 1, k: bakedKeys(0, comp.duration, fps, (t) => [r4(ax(t) - origin.x), r4(ay(t) - origin.y), 0]) }
          : staticProp([r4(ax(0) - origin.x), r4(ay(0) - origin.y), 0]);
        if (l.adjustments) warn(`“${l.name}”: los ajustes de Revelado no se incluyen en Lottie.`);
        if (hasColor) warn(`“${l.name}”: el color animado no aplica a imágenes.`);
      }
    } else if (l.kind === "text" && ((l as TextLayer).runs?.length || activeWarp(l as TextLayer)) && (image = opts.rasterText?.(l as TextLayer) ?? null)) {
      const id = `txt_${l.id}`;
      assets.push({ id, w: Math.round(image.width), h: Math.round(image.height), u: "", p: image.src, e: 1 });
      lay.ty = 2; lay.refId = id;
      origin = { x: image.x, y: image.y };
      lay.ks.a = tracksOf(a, "anchorX", "anchorY").length
        ? { a: 1, k: bakedKeys(0, comp.duration, fps, (t) => [r4(ax(t) - origin.x), r4(ay(t) - origin.y), 0]) }
        : staticProp([r4(ax(0) - origin.x), r4(ay(0) - origin.y), 0]);
      warn(`“${l.name}”: ${activeWarp(l as TextLayer) ? "está deformado; sale como imagen" : "tiene estilos en parte del texto; sale como imagen para conservarlos"} (no será texto editable).`);
      if (a?.tracks.reveal?.length) warn(`“${l.name}”: la animación “máquina de escribir” no se exporta a Lottie (se verá el texto completo).`);
      if (hasColor) warn(`“${l.name}”: el color animado no aplica a un texto exportado como imagen.`);
    } else if (l.kind === "text") {
      const tl = l as TextLayer;
      if (tl.runs?.length) warn(`“${l.name}”: los estilos por tramo no se exportan a Lottie (sale con el estilo de la capa).`);
      lay.ty = 5;
      const fam = firstFamily(tl.fontFamily); const style = tl.bold && tl.italic ? "Bold Italic" : tl.bold ? "Bold" : tl.italic ? "Italic" : "Regular";
      const fName = `${fam.replace(/\s+/g, "")}-${style.replace(/\s+/g, "")}`;
      if (!fonts.some((f) => f.fName === fName)) fonts.push({ fName, fFamily: fam, fStyle: style, ascent: 75 });
      lay.t = {
        d: { k: [{ s: { s: tl.fontSize, f: fName, t: tl.text.replace(/\n/g, "\r"), j: tl.align === "left" ? 0 : tl.align === "right" ? 1 : 2, tr: 0, lh: r4(tl.fontSize * 1.2), ls: 0, fc: rgb01(colorStatic ?? (colorTrack?.length ? String(colorTrack[0].v) : tl.color)).slice(0, 3) }, t: 0 }] },
        p: {}, m: { g: 1, a: staticProp([0, 0]) }, a: [],
      };
      if (a?.tracks.reveal?.length) warn(`“${l.name}”: la animación “máquina de escribir” no se exporta a Lottie (se verá el texto completo).`);
      if (colorTrack?.length) warn(`“${l.name}”: el color animado del texto se exporta con su primer color.`);
    } else {
      lay.ty = 4;
      const items: any[] = [];
      if (l.kind === "shape") {
        const s = l as ShapeLayer;
        const b = boxOfLayer(s);
        if (s.shape === "rect") items.push({ ty: "rc", d: 1, p: staticProp([b.x + b.width / 2, b.y + b.height / 2]), s: staticProp([b.width, b.height]), r: staticProp(s.radius), nm: "Rectángulo" });
        else if (s.shape === "ellipse") items.push({ ty: "el", d: 1, p: staticProp([b.x + b.width / 2, b.y + b.height / 2]), s: staticProp([b.width, b.height]), nm: "Elipse" });
        else items.push({ ty: "sh", d: 1, ks: staticProp({ i: [[0, 0], [0, 0]], o: [[0, 0], [0, 0]], v: [[s.x, s.y], [s.x + s.width, s.y + s.height]], c: false }), nm: "Línea" });
        const fillCol = s.shape === "line" ? null : s.fill;
        const strokeIsMain = s.shape === "line";
        const fl = override && !strokeIsMain ? lottiePaint(null, b, 0, 0, "nonzero", warn, override, fps) : lottiePaint(fillCol, b, 0, 0, "nonzero", warn, null, fps);
        if (fl) items.push(fl);
        const st = lottieStroke(override && strokeIsMain ? (colorStatic ?? "#000000") : s.stroke, s.strokeWidth, "round", "round", [], warn, l.name);
        if (st) { if (override && strokeIsMain && colorTrack?.length) st.c = colorProp(override, fps); items.push(st); }
      } else {
        const p = l as PathLayer;
        const lb = boundsOf(p.subpaths);
        for (const sp of p.subpaths) {
          if (!sp.nodes.length) continue;
          items.push({ ty: "sh", d: 1, nm: "Trazado", ks: staticProp({
            i: sp.nodes.map((n) => [n.inX, n.inY]), o: sp.nodes.map((n) => [n.outX, n.outY]),
            v: sp.nodes.map((n) => [r4(n.x + p.x), r4(n.y + p.y)]), c: sp.closed,
          }) });
        }
        const fl = lottiePaint(p.fill, lb, p.x, p.y, p.fillRule, warn, override && p.fill ? override : null, fps);
        if (fl) items.push(fl);
        if (p.widths?.length && p.stroke) warn(`El trazo de ancho variable de «${l.name}» no existe en Lottie: sale con el grosor uniforme.`);
        if (p.brush) warn(`El pincel de arte de «${l.name}» no existe en Lottie: sale con el trazo normal.`);
        const st = lottieStroke(p.stroke, p.strokeWidth, p.cap, p.join, p.dash, warn, l.name);
        if (st) { if (override && !p.fill) st.c = colorProp(override, fps); items.push(st); }
      }
      items.push(groupTransform());
      lay.shapes = [{ ty: "gr", it: items, nm: "Forma", np: items.length, cix: 2, bm: 0 }];
    }
    layers.push(lay);
  }

  if (doc.background) {
    layers.push({
      ddd: 0, ind: bgInd, ty: 1, nm: "Fondo", sr: 1, ks: { o: staticProp(100), r: staticProp(0), p: staticProp([W / 2, H / 2, 0]), a: staticProp([W / 2, H / 2, 0]), s: staticProp([100, 100, 100]) },
      ao: 0, sw: W, sh: H, sc: doc.background, ip: 0, op, st: 0, bm: 0,
    });
  }

  const json: any = { v: "5.9.0", fr: fps, ip: 0, op, w: W, h: H, nm: comp.name, ddd: 0, assets, layers, markers: (comp.states ?? []).map((s) => ({ tm: Math.round(s.start * fps), cm: s.name, dr: Math.round((s.end - s.start) * fps) })) };
  if (fonts.length) json.fonts = { list: fonts };
  return { json, warnings };
}

// =====================================================================
// GIF
// =====================================================================

/** Paleta (hasta 255 colores + 1 índice transparente) por corte mediano sobre píxeles muestreados. */
export function buildPalette(frames: { data: Uint8ClampedArray | Uint8Array }[], maxColors = 255): Uint8Array {
  const hist = new Uint32Array(32768);
  let total = 0;
  for (const f of frames) {
    const d = f.data; const step = Math.max(1, Math.floor(d.length / 4 / 30000));
    for (let i = 0; i < d.length; i += 4 * step) {
      if (d[i + 3] < 128) continue;
      hist[((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3)]++; total++;
    }
  }
  const cols: { r: number; g: number; b: number; n: number }[] = [];
  for (let k = 0; k < 32768; k++) if (hist[k]) cols.push({ r: k >> 10, g: (k >> 5) & 31, b: k & 31, n: hist[k] });
  type Box = { c: typeof cols; };
  let boxes: Box[] = [{ c: cols }];
  if (!cols.length) boxes = [{ c: [{ r: 0, g: 0, b: 0, n: 1 }] }];
  const range = (b: Box) => {
    let r0 = 31, r1 = 0, g0 = 31, g1 = 0, b0 = 31, b1 = 0;
    for (const c of b.c) { r0 = Math.min(r0, c.r); r1 = Math.max(r1, c.r); g0 = Math.min(g0, c.g); g1 = Math.max(g1, c.g); b0 = Math.min(b0, c.b); b1 = Math.max(b1, c.b); }
    return [r1 - r0, g1 - g0, b1 - b0];
  };
  while (boxes.length < maxColors) {
    // elige la caja con mayor rango × población
    let bi = -1, best = 0;
    boxes.forEach((b, i) => { if (b.c.length < 2) return; const m = Math.max(...range(b)) * (b.c.reduce((s, c) => s + c.n, 0)); if (m > best) { best = m; bi = i; } });
    if (bi < 0) break;
    const b = boxes[bi]; const rg = range(b); const ch = rg[0] >= rg[1] && rg[0] >= rg[2] ? "r" : rg[1] >= rg[2] ? "g" : "b";
    const sorted = b.c.slice().sort((x, y) => x[ch] - y[ch]);
    const half = sorted.reduce((s, c) => s + c.n, 0) / 2;
    let acc = 0, cut = 1;
    for (let i = 0; i < sorted.length; i++) { acc += sorted[i].n; if (acc >= half) { cut = clampNum(i + 1, 1, sorted.length - 1); break; } }
    boxes.splice(bi, 1, { c: sorted.slice(0, cut) }, { c: sorted.slice(cut) });
  }
  void total;
  const pal = new Uint8Array(256 * 3);
  boxes.forEach((b, i) => {
    let n = 0, r = 0, g = 0, bl = 0;
    for (const c of b.c) { n += c.n; r += c.r * c.n; g += c.g * c.n; bl += c.b * c.n; }
    n = n || 1;
    pal[i * 3] = clampNum(Math.round((r / n) * 8 + 4), 0, 255); pal[i * 3 + 1] = clampNum(Math.round((g / n) * 8 + 4), 0, 255); pal[i * 3 + 2] = clampNum(Math.round((bl / n) * 8 + 4), 0, 255);
  });
  return pal;
}

class ByteSink {
  buf = new Uint8Array(1 << 16); len = 0;
  private grow(n: number) { if (this.len + n > this.buf.length) { const nb = new Uint8Array(Math.max(this.buf.length * 2, this.len + n)); nb.set(this.buf); this.buf = nb; } }
  byte(b: number) { this.grow(1); this.buf[this.len++] = b & 255; }
  u16(n: number) { this.byte(n & 255); this.byte(n >> 8); }
  bytes(a: ArrayLike<number>) { this.grow(a.length); for (let i = 0; i < a.length; i++) this.buf[this.len++] = a[i]; }
  str(s: string) { for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)); }
  out() { return this.buf.slice(0, this.len); }
}

/** Compresión LZW de GIF sobre índices de color. */
export function lzwEncode(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const out: number[] = [];
  const clear = 1 << minCodeSize, eoi = clear + 1;
  let codeSize = minCodeSize + 1, next = eoi + 1;
  let cur = 0, bits = 0;
  const emit = (code: number) => {
    cur |= code << bits; bits += codeSize;
    while (bits >= 8) { out.push(cur & 255); cur >>>= 8; bits -= 8; }
  };
  let dict = new Map<number, number>();
  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const c = indices[i]; const key = (prefix << 8) | c;
    const hit = dict.get(key);
    if (hit !== undefined) { prefix = hit; continue; }
    emit(prefix);
    if (next < 4096) {
      dict.set(key, next++);
      if (next > (1 << codeSize) && codeSize < 12) codeSize++;
    } else { emit(clear); dict = new Map(); codeSize = minCodeSize + 1; next = eoi + 1; }
    prefix = c;
  }
  emit(prefix); emit(eoi);
  if (bits > 0) out.push(cur & 255);
  return Uint8Array.from(out);
}

export interface GifOptions { width: number; height: number; palette: Uint8Array; fps: number; loop?: number; transparent?: boolean }

/** Escritor de GIF por fotogramas (no retiene los fotogramas anteriores en memoria). */
export class GifEncoder {
  private sink = new ByteSink();
  private cache = new Int16Array(32768).fill(-1);
  private frames = 0;
  private transparentIndex: number;
  constructor(private o: GifOptions) {
    const s = this.sink;
    this.transparentIndex = o.transparent ? 255 : -1;
    s.str("GIF89a"); s.u16(o.width); s.u16(o.height);
    s.byte(0xf7); s.byte(0); s.byte(0); // tabla global de 256 colores
    s.bytes(o.palette.subarray(0, 768));
    s.bytes([0x21, 0xff, 0x0b]); s.str("NETSCAPE2.0"); s.bytes([3, 1]); s.u16(o.loop ?? 0); s.byte(0);
  }
  private nearest(r: number, g: number, b: number): number {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const v = this.cache[key];
    if (v >= 0) return v;
    const p = this.o.palette; let best = 0, bd = Infinity;
    const lim = this.transparentIndex >= 0 ? 255 : 256;
    for (let i = 0; i < lim; i++) {
      const dr = p[i * 3] - r, dg = p[i * 3 + 1] - g, db = p[i * 3 + 2] - b;
      const d = dr * dr * 2 + dg * dg * 4 + db * db * 3; // pondera la percepción
      if (d < bd) { bd = d; best = i; }
    }
    this.cache[key] = best; return best;
  }
  addFrame(rgba: Uint8ClampedArray | Uint8Array) {
    const { width, height } = this.o; const s = this.sink;
    // retardo acumulado para que 30 fps no se redondee a 33 fps
    const f = this.frames++;
    const delay = Math.max(2, Math.round(((f + 1) * 100) / this.o.fps) - Math.round((f * 100) / this.o.fps));
    s.bytes([0x21, 0xf9, 4, this.transparentIndex >= 0 ? 0x09 : 0x04]); s.u16(delay); s.byte(Math.max(0, this.transparentIndex)); s.byte(0);
    s.byte(0x2c); s.u16(0); s.u16(0); s.u16(width); s.u16(height); s.byte(0);
    const idx = new Uint8Array(width * height);
    for (let i = 0, j = 0; i < idx.length; i++, j += 4) {
      idx[i] = this.transparentIndex >= 0 && rgba[j + 3] < 128 ? this.transparentIndex : this.nearest(rgba[j], rgba[j + 1], rgba[j + 2]);
    }
    s.byte(8);
    const data = lzwEncode(idx, 8);
    for (let p = 0; p < data.length; p += 255) { const n = Math.min(255, data.length - p); s.byte(n); s.bytes(data.subarray(p, p + n)); }
    s.byte(0);
  }
  finish(): Uint8Array { this.sink.byte(0x3b); return this.sink.out(); }
}

// =====================================================================
// APNG (reempaqueta PNG ya codificados como PNG animado)
// =====================================================================

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(buf: Uint8Array): number { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

const u16 = (n: number) => [(n >>> 8) & 255, n & 255];
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

function chunk(type: string, data: Uint8Array | number[]): Uint8Array {
  const d = data instanceof Uint8Array ? data : Uint8Array.from(data);
  const out = new Uint8Array(12 + d.length);
  out.set(u32(d.length), 0);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(d, 8);
  out.set(u32(crc32(out.subarray(4, 8 + d.length))), 8 + d.length);
  return out;
}

export interface PngParts { ihdr: Uint8Array; idat: Uint8Array; width: number; height: number }

export function parsePng(png: Uint8Array): PngParts {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (png.length < 33 || sig.some((b, i) => png[i] !== b)) throw new Error("PNG no válido");
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let pos = 8; let ihdr: Uint8Array | null = null; const idats: Uint8Array[] = [];
  while (pos + 8 <= png.length) {
    const len = dv.getUint32(pos); const type = String.fromCharCode(png[pos + 4], png[pos + 5], png[pos + 6], png[pos + 7]);
    const data = png.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") ihdr = data; else if (type === "IDAT") idats.push(data); else if (type === "IEND") break;
    pos += 12 + len;
  }
  if (!ihdr) throw new Error("PNG sin cabecera");
  const total = idats.reduce((s, d) => s + d.length, 0); const idat = new Uint8Array(total); let o = 0;
  for (const d of idats) { idat.set(d, o); o += d.length; }
  const hv = new DataView(ihdr.buffer, ihdr.byteOffset, ihdr.byteLength);
  return { ihdr, idat, width: hv.getUint32(0), height: hv.getUint32(4) };
}

/** Une PNGs del mismo tamaño en un PNG animado (se ve en navegadores, Figma, Keynote…). */
export function encodeApng(pngs: Uint8Array[], fps: number, loops = 0): Uint8Array {
  if (!pngs.length) throw new Error("Sin fotogramas");
  const parts = pngs.map(parsePng);
  const { width, height, ihdr } = parts[0];
  const out: Uint8Array[] = [Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("acTL", [...u32(parts.length), ...u32(loops)])];
  let seq = 0;
  parts.forEach((p, i) => {
    out.push(chunk("fcTL", [...u32(seq++), ...u32(width), ...u32(height), ...u32(0), ...u32(0), ...u16(fpsRational(fps).den), ...u16(fpsRational(fps).num), 0, 0]));
    if (i === 0) out.push(chunk("IDAT", p.idat));
    else out.push(chunk("fdAT", Uint8Array.from([...u32(seq++), ...p.idat])));
  });
  out.push(chunk("IEND", []));
  const total = out.reduce((s, c) => s + c.length, 0); const res = new Uint8Array(total); let o = 0;
  for (const c of out) { res.set(c, o); o += c.length; }
  return res;
}
