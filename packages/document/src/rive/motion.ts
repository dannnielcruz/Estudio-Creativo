// Composición de Motion → Rive. Misma geometría que la vista previa (`localPose`), con capas como nodos anidados.
// Lo que Rive no puede representar se dibuja como imagen (si no cambia con el tiempo) o se avisa; nada se pierde en silencio.
import { rigExportWarnings, rigMoves, rigidFollow } from "../rig";
import { fpsRational } from "../timebase";
import { CAMERA_ID, EFFECT_PROPS, cameraFocal, expandLoops, localPose, numAt, pathSampler, type Composition, type LayerAnim, type PropId } from "../motion";
import { clampNum, type Keyframe } from "../keyframes";
import { boundsOf, type Box } from "../path";
import { boxOfLayer, isGradient, paintFallbackColor } from "../vector";
import { activeOverlays } from "../layerfx";
import type { Layer, Paint, PathLayer, ShapeLayer, StudioDocument, TextLayer } from "../types";
import { KEY, f } from "./writer";
import { Scene, argb, blendProp, type Anim, type Key, type RiveImage, type State, type Track } from "./scene";

export interface TextOutline { layer: PathLayer; /** Posición de la letra en el texto (máquina de escribir); -1 = subrayado. */ index: number }
export interface RiveHooks {
  /** Contornos de las letras; `null` si la tipografía no se puede leer. */
  outlines?(layer: TextLayer, perGlyph: boolean): Promise<{ glyphs: TextOutline[]; total: number } | null>;
  /** La capa sola, tal como la pinta la app (o los bytes originales de una imagen sin retoques). */
  image?(layer: Layer): Promise<RiveImage | null>;
}
export interface RiveResult { bytes: Uint8Array; warnings: string[] }

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Fotogramas de un valor que cambia con el tiempo: conserva las curvas si sale de una sola pista; si no, muestrea. */
export function channel(fn: (t: number) => number, tracks: Keyframe[][], fps: number, last: number, o: { bake?: boolean; steps?: (frame: number) => boolean } = {}): { value: number; keys?: Key[] } {
  const value = fn(0);
  if (!tracks.length && !o.bake) return { value };
  const only = tracks.length === 1 && !o.bake ? tracks[0] : null;
  if (only && only.every((k) => Math.abs(k.t * fps - Math.round(k.t * fps)) < 0.01)) {
    return { value, keys: only.map((k, i) => ({ frame: Math.round(k.t * fps), v: fn(k.t), ease: i < only.length - 1 ? k.ease : "linear" })) };
  }
  const all: Key[] = [];
  for (let i = 0; i <= last; i++) all.push({ frame: i, v: fn(i / fps), ease: o.steps?.(i) ? "hold" : "linear" });
  // Se quitan los puntos que ya caen sobre la recta entre sus vecinos.
  const keys = all.filter((k, i) => {
    const a = all[i - 1], z = all[i + 1];
    if (!a || !z) return true;
    if (a.ease === "hold" || k.ease === "hold") return a.v !== k.v || k.v !== z.v || a.ease !== k.ease;
    return Math.abs((a.v + z.v) / 2 - k.v) > 1e-4;
  });
  return keys.every((k) => Math.abs(k.v - keys[0].v) < 1e-6) ? { value: keys[0].v } : { value, keys };
}

const tracksOf = (a: LayerAnim | undefined, ...props: PropId[]) => props.map((p) => a?.tracks[p]).filter((t): t is Keyframe[] => !!t?.length);

export async function exportRiveMotion(doc: StudioDocument, source: Composition, hooks: RiveHooks = {}): Promise<RiveResult> {
  const warnings: string[] = [];
  const warn = (m: string) => { if (!warnings.includes(m)) warnings.push(m); };
  // Las repeticiones se escriben como fotogramas de verdad.
  const comp = expandLoops(source);
  const looped = new Set(Object.entries(source.anims).filter(([, a]) => a.loop).map(([id]) => id));
  for (const w of rigExportWarnings(comp, doc.layers, "Rive")) warn(w);
  const rate = fpsRational(comp.fps), fps = Math.round(rate.num / rate.den);
  if (Math.abs(rate.num / rate.den - fps) > 0.001) warn(`Rive solo admite fotogramas por segundo enteros: ${comp.fps} sale como ${fps}.`);
  const last = Math.max(1, Math.round(comp.duration * fps));
  const scene = new Scene(comp.name, doc.width, doc.height);
  const tracks: Track[] = [];

  /** Propiedad de un objeto: fija en él o con fotogramas en la animación. */
  const prop = (key: number, ch: { value: number; keys?: Key[] }, target: () => number) => {
    if (ch.keys) tracks.push({ target: target(), prop: key, keys: ch.keys });
  };

  const byId = new Map(doc.layers.map((l) => [l.id, l]));
  const depthUsed = !!comp.anims[CAMERA_ID] || doc.layers.some((l) => tracksOf(comp.anims[l.id], "z").length || numAt(comp.anims[l.id], "z", 0));

  /** Nodo giratorio + nodo interior para una capa; dentro del interior las coordenadas son las del documento. */
  const chain = (l: Layer, root: number, seen: Set<string>, cache: Map<string, number>): number => {
    const hit = cache.get(l.id);
    if (hit !== undefined) return hit;
    const a = comp.anims[l.id];
    const parent = a?.parentId && !seen.has(a.parentId) ? byId.get(a.parentId) : undefined;
    const under = parent ? chain(parent, root, new Set([...seen, l.id]), cache) : root;

    const path = a?.pathLayerId ? byId.get(a.pathLayerId) : undefined;
    if (a?.pathLayerId && !(path?.kind === "path" && pathSampler(path))) warn(`“${l.name}”: el trazado asignado ya no existe.`);
    const wiggles = !!a && (["wiggleX", "wiggleY", "wiggleRot"] as PropId[]).some((p) => a.tracks[p]?.length || a.values[p]);
    const follows = path?.kind === "path";
    const follow = rigidFollow(comp, l.id);
    const pose = (t: number) => {
      const p = localPose(doc, l, a, t, boxOfLayer);
      if (!follow) return p;
      const q = follow(t, p.anchor.x + p.dx, p.anchor.y + p.dy, p.rot);
      return { ...p, dx: q.x - p.anchor.x, dy: q.y - p.anchor.y, rot: q.rot };
    };
    const bake = wiggles || looped.has(l.id) || (!!follow && rigMoves(comp));
    const along = follows ? tracksOf(a, "pathT") : [];
    const x = channel((t) => pose(t).anchor.x + pose(t).dx, [...tracksOf(a, "x", "anchorX"), ...along], fps, last, { bake: bake || (follows && along.length > 0) });
    const yy = channel((t) => pose(t).anchor.y + pose(t).dy, [...tracksOf(a, "y", "anchorY"), ...along], fps, last, { bake: bake || (follows && along.length > 0) });
    const rot = channel((t) => rad(pose(t).rot), [...tracksOf(a, "rotation"), ...(a?.autoOrient ? along : [])], fps, last, { bake: bake || (!!a?.autoOrient && along.length > 0) });
    const sx = channel((t) => pose(t).sx, tracksOf(a, "scaleX"), fps, last, { bake });
    const sy = channel((t) => pose(t).sy, tracksOf(a, "scaleY"), fps, last, { bake });
    const pivot = scene.node(under, [f(KEY.x, x.value), f(KEY.y, yy.value), f(KEY.rotation, rot.value), f(KEY.scaleX, sx.value), f(KEY.scaleY, sy.value)]);
    prop(KEY.x, x, () => pivot); prop(KEY.y, yy, () => pivot); prop(KEY.rotation, rot, () => pivot); prop(KEY.scaleX, sx, () => pivot); prop(KEY.scaleY, sy, () => pivot);
    const ix = channel((t) => -pose(t).anchor.x, tracksOf(a, "anchorX"), fps, last, { bake }), iy = channel((t) => -pose(t).anchor.y, tracksOf(a, "anchorY"), fps, last, { bake });
    const inner = scene.node(pivot, [f(KEY.x, ix.value), f(KEY.y, iy.value)]);
    prop(KEY.x, ix, () => inner); prop(KEY.y, iy, () => inner);
    cache.set(l.id, inner);
    return inner;
  };

  /** Con cámara 2.5D cada capa va dentro de su propia proyección (paneo, avance y giro, según su profundidad). */
  const camera = (l: Layer): number => {
    const cam = comp.anims[CAMERA_ID], a = comp.anims[l.id];
    const f0 = cameraFocal(doc), cx = doc.width / 2, cy = doc.height / 2;
    const view = (t: number) => {
      const d = f0 + numAt(a, "z", t) - numAt(cam, "z", t);
      const k = d < f0 * 0.05 ? 0 : f0 / d, roll = rad(-numAt(cam, "rotation", t));
      const vx = -cx - numAt(cam, "x", t), vy = -cy - numAt(cam, "y", t);
      return { x: cx + k * (Math.cos(roll) * vx - Math.sin(roll) * vy), y: cy + k * (Math.sin(roll) * vx + Math.cos(roll) * vy), k, roll };
    };
    const moving = [...Object.values(cam?.tracks ?? {}), ...tracksOf(a, "z")].some((tr) => tr?.length);
    const ch = (pick: (v: ReturnType<typeof view>) => number) => channel((t) => pick(view(t)), [], fps, last, { bake: moving });
    const x = ch((v) => v.x), yy = ch((v) => v.y), rot = ch((v) => v.roll), k = ch((v) => v.k);
    const node = scene.node(0, [f(KEY.x, x.value), f(KEY.y, yy.value), f(KEY.rotation, rot.value), f(KEY.scaleX, k.value), f(KEY.scaleY, k.value)]);
    prop(KEY.x, x, () => node); prop(KEY.y, yy, () => node); prop(KEY.rotation, rot, () => node); prop(KEY.scaleX, k, () => node); prop(KEY.scaleY, k, () => node);
    return node;
  };

  const shared = new Map<string, number>();
  const inner = new Map<string, number>();
  for (const l of doc.layers) inner.set(l.id, depthUsed ? chain(l, camera(l), new Set(), new Map()) : chain(l, 0, new Set(), shared));

  const mattes = new Set<string>();
  for (const l of doc.layers) { const m = comp.anims[l.id]?.matte; if (m && byId.has(m.layerId)) mattes.add(m.layerId); }
  /** Figuras de cada capa que ya se declararon, para usarlas de recorte. */
  const clipSources = new Map<string, number>();
  const pendingClips: { node: number; source: string }[] = [];

  // Lo declarado primero queda arriba: de la capa superior a la inferior, y lo cercano antes que lo lejano.
  const order = [...doc.layers].reverse().sort((p, q) => numAt(comp.anims[p.id], "z", 0) - numAt(comp.anims[q.id], "z", 0));
  if (depthUsed && doc.layers.some((l) => tracksOf(comp.anims[l.id], "z").length)) warn("Si una capa cambia de profundidad y pasa por delante de otra, en Rive conserva el orden del primer fotograma.");

  for (const l of order) {
    const a = comp.anims[l.id];
    if (!l.visible) continue;
    if (l.kind === "raster" && l.adjustsBelow) { warn(`“${l.name}”: las capas de ajuste no existen en Rive; no se exporta.`); continue; }
    if (a?.particles) warn(`“${l.name}”: las partículas no se exportan a Rive (sale la capa sola).`);
    if (l.repeater) warn(`“${l.name}”: el repetidor no se exporta a Rive (sale una sola copia).`);
    if (a && EFFECT_PROPS.some((p) => a.tracks[p]?.length || a.values[p] !== undefined)) warn(`“${l.name}”: los efectos animados (desenfoque, sombra, brillo, tinte, ruido, ondas y degradado) no se exportan a Rive.`);
    if (l.clip) warn(`“${l.name}”: “recortar a la capa de abajo” no se exporta a Rive (se ve completa).`);

    const inT = a?.inT ?? 0, outT = a?.outT ?? comp.duration;
    const shown = (t: number) => t >= inT - 1e-9 && t <= outT + 1e-9;
    const timed = inT > 0 || outT < comp.duration;
    const source = mattes.has(l.id);
    const matte = a?.matte && byId.has(a.matte.layerId) ? a.matte : undefined;
    const alpha = (t: number) => (source ? 0 : clampNum(numAt(a, "opacity", t) / 100, 0, 1) * l.opacity * (shown(t) ? 1 : 0));
    const opacity = channel(alpha, tracksOf(a, "opacity"), fps, last, { bake: timed || looped.has(l.id), steps: (i) => shown(i / fps) !== shown((i + 1) / fps) });

    const colorTrack = a?.tracks.color;
    const colorStatic = typeof a?.values.color === "string" && a.values.color ? (a.values.color as string) : null;
    const animated = colorTrack?.length ? String(colorTrack[0].v) : colorStatic;
    /** El color animado entra donde lo pone la app: el relleno si lo hay; si no, el borde. */
    const colorize = (target: number | null) => {
      if (target === null || !colorTrack?.length) return;
      tracks.push({ target, prop: KEY.color, color: true, keys: colorTrack.map((k) => ({ frame: Math.round(k.t * fps), v: argb(String(k.v)), ease: k.ease })) });
    };
    const group = inner.get(l.id)!;
    if (matte) {
      const src = byId.get(matte.layerId)!;
      if (matte.mode !== "alpha") warn(`“${l.name}”: en Rive solo existe el recorte por forma; el mate “${matte.mode === "alphaInv" ? "alfa invertido" : "de luminosidad"}” no se aplica.`);
      else if (src.kind !== "shape" && src.kind !== "path") warn(`“${l.name}”: solo una forma o un trazado puede recortar en Rive; el mate con “${src.name}” no se aplica.`);
      else pendingClips.push({ node: group, source: src.id });
    }
    const addShape = (): number => {
      const sh = scene.shape(group, [f(KEY.opacity, opacity.value), blendProp(l.blendMode)]);
      prop(KEY.opacity, opacity, () => sh);
      if (source && !clipSources.has(l.id)) clipSources.set(l.id, sh);
      return sh;
    };
    const asImage = async (why?: string): Promise<boolean> => {
      const img = await hooks.image?.(l);
      if (!img) return false;
      const node = scene.image(group, img, [f(KEY.opacity, opacity.value), blendProp(l.blendMode)]);
      prop(KEY.opacity, opacity, () => node);
      if (why) warn(`“${l.name}”: ${why}; sale como imagen para que se vea igual.`);
      if (colorTrack?.length || colorStatic) warn(`“${l.name}”: el color animado no aplica a una imagen.`);
      return true;
    };
    const paints = l.kind === "path" ? [l.fill, l.stroke] : [];
    const odd = l.mask ? "tiene máscara de capa"
      : l.fx?.shadow?.enabled || l.fx?.glow?.enabled || l.fx?.stroke?.enabled || activeOverlays(l).length ? "tiene estilos de capa"
      : l.kind === "path" && l.brush ? "usa un pincel de arte"
      : l.kind === "path" && l.stroke && l.widths?.length ? "tiene un trazo de ancho variable"
      : paints.some((p) => p && typeof p !== "string" && !isGradient(p)) ? "usa un motivo o una malla de relleno"
      : null;

    if (l.kind === "raster") {
      if (!l.assetId || !doc.assets[l.assetId]) continue;
      if (!(await asImage())) warn(`“${l.name}”: no se pudo preparar la imagen.`);
      continue;
    }
    if (odd && (await asImage(odd))) continue;
    if (odd) warn(`“${l.name}”: ${odd} y eso no se exporta a Rive.`);

    if (l.kind === "text") {
      const reveal = a?.tracks.reveal?.length || (a?.values.reveal !== undefined && Number(a.values.reveal) < 100);
      const out = await hooks.outlines?.(l, !!reveal);
      if (!out) {
        if (!(await asImage("su tipografía no se puede convertir en trazos"))) warn(`“${l.name}”: el texto no se pudo exportar (falta el archivo de su tipografía).`);
        continue;
      }
      for (const g of out.glyphs) {
        const sh = addShape();
        const p = g.layer;
        for (const sp of p.subpaths) scene.path(sh, sp, p.x, p.y);
        const own = (animated ?? p.fill ?? l.color) as string;
        colorize(scene.fill(sh, own, shifted(boundsOf(p.subpaths), p.x, p.y)));
        if (reveal && g.index >= 0) {
          const visible = (t: number) => Math.floor(clampNum(numAt(a, "reveal", t) / 100, 0, 1) * out.total + 1e-6) > g.index;
          const ch = channel((t) => (visible(t) ? alpha(t) : 0), [], fps, last, { bake: true, steps: (i) => visible(i / fps) !== visible((i + 1) / fps) || shown(i / fps) !== shown((i + 1) / fps) });
          const previous = tracks.findIndex((tr) => tr.target === sh && tr.prop === KEY.opacity);
          if (previous >= 0) tracks.splice(previous, 1);
          tracks.push({ target: sh, prop: KEY.opacity, keys: ch.keys ?? [{ frame: 0, v: ch.value, ease: "hold" }] });
        }
      }
      continue;
    }

    if (l.kind === "shape") {
      const sh = addShape();
      const sl = l as ShapeLayer, box = boxOfLayer(sl), line = sl.shape === "line";
      if (sl.shape === "rect") scene.rect(sh, box.x, box.y, box.width, box.height, sl.radius);
      else if (sl.shape === "ellipse") scene.ellipse(sh, box.x, box.y, box.width, box.height);
      else scene.path(sh, { closed: false, nodes: [anchorAt(sl.x, sl.y), anchorAt(sl.x + sl.width, sl.y + sl.height)] });
      // Borde encima del relleno: se declara después.
      const onFill = !line && !!sl.fill;
      if (onFill) colorize(scene.fill(sh, (animated ?? sl.fill)!, box));
      const strokeColor = !onFill && animated ? animated : sl.stroke;
      if (strokeColor && sl.strokeWidth > 0) {
        const st = scene.stroke(sh, strokeColor, sl.strokeWidth, box, { cap: "round", join: "round" });
        if (!onFill) colorize(st.color);
      }
    } else {
      const p = l as PathLayer, local = boundsOf(p.subpaths);
      if (p.generator?.speed) warn(`“${l.name}”: la forma generativa se exporta quieta a Rive.`);
      const onFill = !!p.fill;
      const trimmed = !!a && (["trimStart", "trimEnd"] as PropId[]).some((k) => a.tracks[k]?.length || a.values[k] !== undefined);
      const strokePaint: Paint | null = p.strokeWidth <= 0 ? null : !onFill && animated ? animated : p.stroke ? solidOrGradient(p.stroke) : null;
      const outline = () => { const sh = addShape(); for (const sp of p.subpaths) scene.path(sh, sp, p.x, p.y); return sh; };
      const addStroke = (sh: number) => {
        const st = scene.stroke(sh, strokePaint!, p.strokeWidth, local, { cap: p.cap, join: p.join, dash: p.dash, dx: p.x, dy: p.y });
        if (!onFill) colorize(st.color);
        if (!trimmed) return;
        const start = channel((t) => clampNum(numAt(a, "trimStart", t) / 100, 0, 1), tracksOf(a, "trimStart"), fps, last);
        const end = channel((t) => clampNum(numAt(a, "trimEnd", t) / 100, 0, 1), tracksOf(a, "trimEnd"), fps, last);
        const tp = scene.trim(st.stroke, start.value, end.value);
        prop(KEY.trimStart, start, () => tp); prop(KEY.trimEnd, end, () => tp);
      };
      // El recorte solo afecta al borde: va en su propia figura (declarada antes, para quedar encima del relleno).
      const apart = trimmed && onFill && !!strokePaint;
      if (apart) addStroke(outline());
      const sh = outline();
      if (p.fill) colorize(scene.fill(sh, animated ?? solidOrGradient(p.fill), local, p.fillRule, p.x, p.y));
      if (strokePaint && !apart) addStroke(sh);
    }
  }

  for (const clip of pendingClips) {
    const src = clipSources.get(clip.source);
    if (src !== undefined) scene.clip(clip.node, src);
  }
  if (doc.background) {
    const bg = scene.shape(0);
    scene.rect(bg, 0, 0, doc.width, doc.height);
    scene.fill(bg, doc.background, { x: 0, y: 0, width: doc.width, height: doc.height });
  }

  stateMachine(scene, comp, tracks, fps, last, doc);
  return { bytes: scene.build(), warnings };
}

const shifted = (b: Box, dx: number, dy: number): Box => ({ ...b, x: b.x + dx, y: b.y + dy });
const anchorAt = (x: number, y: number) => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 });
/** Motivos y mallas que no salieron como imagen caen a un color sólido; el cónico queda como radial. */
const solidOrGradient = (p: Paint): Paint => (typeof p === "string" || isGradient(p) ? p : paintFallbackColor(p));

/**
 * Sin estados, una animación en bucle. Con estados, una animación por tramo y las mismas reglas que la app:
 * clic y pasar el cursor cambian de estado; «al terminar» gana a repetir.
 */
function stateMachine(scene: Scene, comp: Composition, tracks: Track[], fps: number, last: number, doc: StudioDocument) {
  const states = comp.states ?? [];
  const base: Omit<Anim, "name" | "loop" | "work"> = { fps, duration: last, tracks };
  if (!states.length) {
    scene.anims.push({ ...base, name: comp.name, loop: true });
    scene.layers.push({ name: "Principal", states: [{ anim: 0, on: [] }] });
    return;
  }
  const events = (["click", "hover"] as const).filter((e) => states.some((s) => s.on[e]));
  const inputs = new Map(events.map((e) => [e, scene.input(e === "click" ? "clic" : "cursor")]));
  const list: State[] = states.map((st, i) => {
    const from = Math.min(last - 1, Math.round(st.start * fps)), to = Math.max(from + 1, Math.min(last, Math.round(st.end * fps)));
    // Los nombres repetidos se numeran: el reproductor elige las animaciones por nombre.
    const name = states.findIndex((x) => x.name === st.name) === i ? st.name : `${st.name} ${i + 1}`;
    scene.anims.push({ ...base, name, loop: st.loop, work: [from, to] });
    const on: State["on"] = [];
    for (const e of events) {
      const target = states.findIndex((x) => x.id === st.on[e]);
      if (target >= 0) on.push({ to: target, trigger: inputs.get(e)! });
    }
    const end = states.findIndex((x) => x.id === st.on.end);
    if (end >= 0) on.push({ to: end, atEnd: true });
    return { anim: i, on };
  });
  scene.layers.push({ name: "Principal", states: list });
  if (events.length) {
    // Una zona invisible del tamaño de la mesa recoge el clic y el cursor.
    const zone = scene.hitArea(0, 0, 0, doc.width, doc.height);
    for (const e of events) scene.listeners.push({ target: zone, kind: e === "click" ? "click" : "enter", input: inputs.get(e)! });
  }
}
