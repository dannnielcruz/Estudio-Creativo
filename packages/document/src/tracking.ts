/** Geometría del seguimiento: dónde cae un punto del medio en el cuadro del proyecto, y cómo pegarle otro clip. */
import { stabCorrection } from "./stabilize";
import { trackAt } from "./tracker";
import { clipEnd, clipSourceTime, clipValue, editClip, findClip, type ClipKeys, type MediaItem, type VClip, type VideoProject } from "./video";
import { newKeyframe, type Keyframe } from "./keyframes";

export interface Frame { projW: number; projH: number }

/** Lo que dibuja el motor con el clip en `t`, para convertir entre fracciones del medio y unidades del proyecto. */
function placement(clip: VClip, media: MediaItem, f: Frame, t: number) {
  const sw = media.width || f.projW, sh = media.height || f.projH;
  const cr = clip.crop ?? { l: 0, t: 0, r: 0, b: 0 };
  const cw = sw * (1 - cr.l - cr.r), ch = sh * (1 - cr.t - cr.b);
  const fit = Math.min(f.projW / cw, f.projH / ch);
  const st = clip.stabilize ? stabCorrection(clip.stabilize, clipSourceTime(clip, t)) : { x: 0, y: 0, zoom: 1 };
  const rot = (clipValue(clip, "rotation", t) * Math.PI) / 180;
  return {
    sw, sh, cr, cw, ch, fit, stx: st.x * cw * fit, sty: st.y * ch * fit, zoom: st.zoom,
    scale: clipValue(clip, "scale", t), cos: Math.cos(rot), sin: Math.sin(rot), x: clipValue(clip, "x", t), y: clipValue(clip, "y", t),
  };
}

/** Punto del medio (fracciones) → desplazamiento desde el centro del cuadro, en unidades del proyecto. */
export function mediaToProject(clip: VClip, media: MediaItem, f: Frame, t: number, p: { x: number; y: number }) {
  const m = placement(clip, media, f, t);
  const lx = m.stx + m.zoom * ((p.x * m.sw - m.cr.l * m.sw - m.cw / 2) * m.fit);
  const ly = m.sty + m.zoom * ((p.y * m.sh - m.cr.t * m.sh - m.ch / 2) * m.fit);
  return { x: m.x + m.scale * (lx * m.cos - ly * m.sin), y: m.y + m.scale * (lx * m.sin + ly * m.cos) };
}

/** Inversa de `mediaToProject`: lo que se pulsa en la vista previa → fracciones del medio. */
export function projectToMedia(clip: VClip, media: MediaItem, f: Frame, t: number, q: { x: number; y: number }) {
  const m = placement(clip, media, f, t);
  const dx = (q.x - m.x) / m.scale, dy = (q.y - m.y) / m.scale;
  const lx = (dx * m.cos + dy * m.sin - m.stx) / m.zoom, ly = (-dx * m.sin + dy * m.cos - m.sty) / m.zoom;
  return { x: (lx / m.fit + m.cw / 2 + m.cr.l * m.sw) / m.sw, y: (ly / m.fit + m.ch / 2 + m.cr.t * m.sh) / m.sh };
}

/** Posición en el cuadro del punto seguido por `clip` en el instante `t` del proyecto. */
export function trackedPoint(v: VideoProject, clip: VClip, f: Frame, t: number) {
  const media = v.media[clip.mediaId ?? ""];
  if (!clip.tracker || !media) return null;
  return mediaToProject(clip, media, f, t, trackAt(clip.tracker, clipSourceTime(clip, t)));
}

/** Quita los fotogramas que la recta entre sus vecinos ya explica (tolerancia en unidades del proyecto). */
function thin(times: number[], xs: number[], ys: number[], tol: number): number[] {
  const keep = [0];
  for (let i = 2; i < times.length; i++) {
    const a = keep[keep.length - 1];
    for (let j = a + 1; j < i; j++) {
      const u = (times[j] - times[a]) / (times[i] - times[a]);
      if (Math.abs(xs[a] + (xs[i] - xs[a]) * u - xs[j]) > tol || Math.abs(ys[a] + (ys[i] - ys[a]) * u - ys[j]) > tol) { keep.push(i - 1); break; }
    }
  }
  if (times.length > 1) keep.push(times.length - 1);
  return keep;
}

/**
 * Hace que `targetId` siga el punto de `sourceId`: escribe fotogramas clave de X e Y en el tramo en que coinciden,
 * conservando la distancia que hay ahora (en `now`) entre el clip y el punto. Devuelve cuántos fotogramas quedaron.
 */
export function followTracker(v: VideoProject, sourceId: string, targetId: string, f: Frame, now: number): { video: VideoProject; keys: number } {
  const src = findClip(v, sourceId)?.clip, hit = findClip(v, targetId);
  if (!src?.tracker || !hit || hit.track.locked || sourceId === targetId) return { video: v, keys: 0 };
  const target = hit.clip;
  const from = Math.max(src.start, target.start), to = Math.min(clipEnd(src), clipEnd(target));
  if (to - from < 1 / v.fps) return { video: v, keys: 0 };
  const ref = Math.min(Math.max(now, from), to - 1e-3);
  const p0 = trackedPoint(v, src, f, ref);
  if (!p0) return { video: v, keys: 0 };
  const off = { x: clipValue(target, "x", ref) - p0.x, y: clipValue(target, "y", ref) - p0.y };
  const n = Math.max(1, Math.round((to - from) * v.fps));
  const times: number[] = [], xs: number[] = [], ys: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = from + ((to - from) * i) / n, p = trackedPoint(v, src, f, Math.min(t, to - 1e-4))!;
    times.push(Math.round((t - target.start) * 1000) / 1000);
    xs.push(Math.round((p.x + off.x) * 100) / 100); ys.push(Math.round((p.y + off.y) * 100) / 100);
  }
  const keep = thin(times, xs, ys, Math.max(0.5, f.projW / 2000));
  const track = (vals: number[]): Keyframe[] => keep.map((i) => newKeyframe(times[i], vals[i], [0, 0, 1, 1]));
  const video = editClip(v, targetId, (c) => ({ ...c, keys: { ...c.keys, x: track(xs), y: track(ys) } as ClipKeys }));
  return { video, keys: keep.length };
}
