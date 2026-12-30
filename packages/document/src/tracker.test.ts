import { describe, expect, it } from "vitest";
import { createPointTracker, sanitizeTracker, trackAt } from "./tracker";
import { followTracker, mediaToProject, projectToMedia } from "./tracking";
import { addMedia, clipValue, createVideoProject, findClip, newMediaClip, newTitleClip, type MediaItem, type VClip } from "./video";

const W = 160, H = 90;
/** Fondo suave con un cuadrado de dibujo propio en (x, y). */
function frame(x: number, y: number, light = 0, hide = false) {
  const f = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) f[j * W + i] = 80 + ((i * 3 + j * 5) % 17) + light;
  if (!hide) for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) {
    const px = Math.round(x) + i, py = Math.round(y) + j;
    if (px >= 0 && py >= 0 && px < W && py < H) f[py * W + px] = ((i + 6) % 5 < 2 !== (j + 6) % 7 < 3 ? 230 : 20) + light;
  }
  return f;
}

describe("seguimiento de un punto", () => {
  it("sigue el dibujo aunque cambie la luz", () => {
    const t = createPointTracker(frame(30, 40), W, H, 30, 40);
    for (let i = 1; i <= 20; i++) {
      const r = t.next(frame(30 + i * 4, 40 + i, i));
      expect(r.lost).toBe(false);
      expect(Math.abs(r.x - (30 + i * 4))).toBeLessThan(1);
      expect(Math.abs(r.y - (40 + i))).toBeLessThan(1);
    }
  });
  it("si el dibujo desaparece se queda donde estaba", () => {
    const t = createPointTracker(frame(60, 40), W, H, 60, 40);
    const r = t.next(frame(60, 40, 0, true));
    expect(r).toEqual({ x: 60, y: 40, lost: true });
  });
  it("interpola y valida lo leído", () => {
    const tr = sanitizeTracker({ t0: 1, step: 0.5, x: [0, 1], y: [0.5, 0.5], lost: 0 })!;
    expect(trackAt(tr, 1.25).x).toBeCloseTo(0.5);
    expect(sanitizeTracker({ t0: 0, step: 0, x: [0, 1], y: [0, 1] })).toBeUndefined();
    expect(sanitizeTracker({ step: 1, x: [0, NaN], y: [0, 1] })).toBeUndefined();
  });
  it("convierte ida y vuelta con escala, giro y recorte", () => {
    const media = { id: "m", kind: "video", name: "a", width: 1280, height: 720, duration: 4, hasAudio: false } as MediaItem;
    const clip = { ...newMediaClip(media, 0), x: 40, y: -20, scale: 1.5, rotation: 30, crop: { l: 0.1, t: 0, r: 0.2, b: 0 } } as VClip;
    const f = { projW: 1920, projH: 1080 };
    const p = mediaToProject(clip, media, f, 1, { x: 0.3, y: 0.6 });
    const back = projectToMedia(clip, media, f, 1, p);
    expect(back.x).toBeCloseTo(0.3);
    expect(back.y).toBeCloseTo(0.6);
  });
  it("hace que un título siga el punto conservando la distancia", () => {
    const media = { id: "m", kind: "video", name: "a", width: 1920, height: 1080, duration: 2, hasAudio: false } as MediaItem;
    let v = addMedia(createVideoProject(30, {}), media);
    const src = { ...newMediaClip(media, 0), tracker: { t0: 0, step: 1, x: [0.5, 0.75, 0.75], y: [0.5, 0.5, 0.25], lost: 0 } } as VClip;
    const title = { ...newTitleClip(0, 2), x: 10, y: -30 };
    const videos = v.tracks.filter((t) => t.kind === "video");
    v = { ...v, tracks: v.tracks.map((t) => (t.id === videos[0].id ? { ...t, clips: [src] } : t.id === videos[1]?.id ? { ...t, clips: [title] } : t)) };
    if (!videos[1]) v = { ...v, tracks: [...v.tracks, { ...videos[0], id: "arriba", clips: [title] }] };
    const r = followTracker(v, src.id, title.id, { projW: 1920, projH: 1080 }, 0);
    const c = findClip(r.video, title.id)!.clip;
    expect(clipValue(c, "x", 0)).toBeCloseTo(10);
    expect(clipValue(c, "x", 1)).toBeCloseTo(10 + 480);
    expect(clipValue(c, "y", 2 - 1 / 30)).toBeLessThan(-30 - 200);
    expect(r.keys).toBeLessThan(10); // recorrido en dos rectas: pocos fotogramas clave
  });
});
