import { describe, expect, it } from "vitest";
import {
  addMedia, addTrack, applyTransition, clipValue, setClipValue, toggleClipAnimated, toggleClipKey, audibleAt, audioGain, createDocument, createVideoProject, deleteClips, duplicateClip,
  fadeEnvelope, addComposition, getMotion, findClip, findFreeStart, formatTimecode, frameAt, getVideo, moveClip, newMediaClip, newTitleClip, parseDocument,
  placeClip, projectDuration, removeTrack, removeTransition, serializeDocument, snapMove, snapPoints, snapTo, splitClip,
  trimClip, rippleInsert, clipSourceTime, clipRemapped, curveValue, setClipReverse, setClipCurve, sanitizeCurve, freezeFrame, clipSpeed, setClipSpeed, updateClip, updateVideo, type MediaItem, type VideoProject,
} from "./index";

const vid = (id: string, duration = 10): MediaItem => ({ id, kind: "video", name: `${id}.mp4`, mime: "video/mp4", duration, width: 1920, height: 1080, hasAudio: true, size: 1 });
const aud = (id: string, duration = 10): MediaItem => ({ id, kind: "audio", name: `${id}.mp3`, mime: "audio/mpeg", duration, width: 0, height: 0, hasAudio: true, size: 1 });
const img = (id: string): MediaItem => ({ id, kind: "image", name: `${id}.png`, mime: "image/png", duration: 0, width: 100, height: 100, hasAudio: false, size: 1 });

function base(): { v: VideoProject; v1: string; v2: string; a1: string } {
  let v = createVideoProject(30);
  v = addMedia(addMedia(addMedia(addMedia(v, vid("m1")), vid("m2")), aud("au")), img("im"));
  return { v, v1: v.tracks[0].id, v2: v.tracks[1].id, a1: v.tracks[2].id };
}
const clipsOf = (v: VideoProject, trackId: string) => v.tracks.find((t) => t.id === trackId)!.clips.slice().sort((a, b) => a.start - b.start);

describe("video: pistas y colocación", () => {
  it("crea 2 pistas de video y 2 de audio", () => {
    const v = createVideoProject();
    expect(v.tracks.map((t) => t.kind)).toEqual(["video", "video", "audio", "audio"]);
  });

  it("coloca clips y calcula la duración del proyecto", () => {
    const { v, v1, v2 } = base();
    let p = placeClip(v, v1, newMediaClip(v.media.m1, 0));
    p = placeClip(p, v2, newMediaClip(v.media.m2, 5));
    expect(projectDuration(p)).toBe(15);
  });

  it("no deja pisar clips: usa el hueco libre más cercano", () => {
    const { v, v1 } = base();
    let p = placeClip(v, v1, newMediaClip(v.media.m1, 0)); // 0..10
    p = placeClip(p, v1, newMediaClip(v.media.m2, 3)); // pide 3, ocupado → 10
    expect(clipsOf(p, v1).map((c) => c.start)).toEqual([0, 10]);
  });

  it("los clips de audio solo caben en pistas de audio y los de video en pistas de video", () => {
    const { v, v1, a1 } = base();
    expect(placeClip(v, v1, newMediaClip(v.media.au, 0))).toBe(v);
    expect(placeClip(v, a1, newMediaClip(v.media.m1, 0))).toBe(v);
    expect(placeClip(v, a1, newMediaClip(v.media.au, 0))).not.toBe(v);
  });

  it("las imágenes fijas duran 5 s por defecto", () => {
    const { v } = base();
    expect(newMediaClip(v.media.im, 0).duration).toBe(5);
  });

  it("findFreeStart encuentra huecos intermedios", () => {
    const { v, v1 } = base();
    let p = placeClip(v, v1, newMediaClip(v.media.m1, 0, { duration: 2 }));
    p = placeClip(p, v1, newMediaClip(v.media.m2, 6, { duration: 2 }));
    const t = p.tracks[0];
    expect(findFreeStart(t, 3, 2)).toBe(3);
    expect(findFreeStart(t, 3, 5)).toBe(8); // no cabe en 2..6
    expect(findFreeStart(t, 5, 2)).toBe(4);
  });

  it("agrega y elimina pistas (siempre queda una de cada tipo)", () => {
    let { v } = base();
    v = addTrack(v, "video");
    expect(v.tracks.filter((t) => t.kind === "video")).toHaveLength(3);
    expect(v.tracks[2].kind).toBe("video"); // se inserta encima de las de video, antes de las de audio
    v = removeTrack(v, v.tracks[2].id);
    let w = createVideoProject(); w = removeTrack(removeTrack(w, w.tracks[0].id), w.tracks[0].id);
    expect(w.tracks.filter((t) => t.kind === "video")).toHaveLength(1);
  });
});

describe("video: cortar, recortar, borrar", () => {
  it("divide un clip conservando el material", () => {
    const { v, v1 } = base();
    const c = newMediaClip(v.media.m1, 2, { fadeIn: 1, fadeOut: 1 });
    const p = placeClip(v, v1, c);
    const r = splitClip(p, c.id, 6);
    expect(r.newId).not.toBeNull();
    const [a, b] = clipsOf(r.video, v1);
    expect([a.start, a.duration, a.in, a.fadeOut]).toEqual([2, 4, 0, 0]);
    expect([b.start, b.duration, b.in, b.fadeIn, b.fadeOut]).toEqual([6, 6, 4, 0, 1]);
    expect(projectDuration(r.video)).toBe(12);
  });

  it("no divide en los bordes", () => {
    const { v, v1 } = base();
    const c = newMediaClip(v.media.m1, 0); const p = placeClip(v, v1, c);
    expect(splitClip(p, c.id, 0).newId).toBeNull();
    expect(splitClip(p, c.id, 10).newId).toBeNull();
  });

  it("recorta el inicio y el final, limitado por el medio y los vecinos", () => {
    const { v, v1 } = base();
    const c = newMediaClip(v.media.m1, 5, { duration: 4, in: 2 }); // usa 2..6 de un medio de 10 s
    let p = placeClip(v, v1, c);
    p = trimClip(p, c.id, "start", 6); // +1 s
    let x = clipsOf(p, v1)[0]; expect([x.start, x.in, x.duration]).toEqual([6, 3, 3]);
    p = trimClip(p, c.id, "start", 0); // hasta donde hay material: in = 0 → start = 6 - 3
    x = clipsOf(p, v1)[0]; expect([x.start, x.in, x.duration]).toEqual([3, 0, 6]);
    p = trimClip(p, c.id, "end", 99); // hasta fin del medio: 10 s
    x = clipsOf(p, v1)[0]; expect(x.duration).toBe(10);
    p = trimClip(p, c.id, "end", 0); // mínimo
    expect(clipsOf(p, v1)[0].duration).toBeCloseTo(0.1);
  });

  it("no recorta hacia dentro del vecino", () => {
    const { v, v1 } = base();
    const a = newMediaClip(v.media.m1, 0, { duration: 4 }); const b = newMediaClip(v.media.m2, 6, { duration: 3 });
    let p = placeClip(placeClip(v, v1, a), v1, b);
    p = trimClip(p, a.id, "end", 8);
    expect(clipsOf(p, v1)[0].duration).toBe(6);
    p = trimClip(p, b.id, "start", 1);
    expect(clipsOf(p, v1)[1].start).toBe(6); // pegado al final de a
  });

  it("las imágenes se pueden estirar sin límite", () => {
    const { v, v1 } = base();
    const c = newMediaClip(v.media.im, 0); let p = placeClip(v, v1, c);
    p = trimClip(p, c.id, "end", 60);
    expect(clipsOf(p, v1)[0].duration).toBe(60);
  });

  it("borra con y sin ripple", () => {
    const { v, v1 } = base();
    const a = newMediaClip(v.media.m1, 0, { duration: 3 }), b = newMediaClip(v.media.m1, 3, { duration: 2 }), c = newMediaClip(v.media.m1, 5, { duration: 4 });
    const p = [a, b, c].reduce((acc, x) => placeClip(acc, v1, x), v);
    const gap = deleteClips(p, [b.id]);
    expect(clipsOf(gap, v1).map((x) => x.start)).toEqual([0, 5]);
    const rip = deleteClips(p, [b.id], true);
    expect(clipsOf(rip, v1).map((x) => x.start)).toEqual([0, 3]);
    const rip2 = deleteClips(p, [a.id, b.id], true);
    expect(clipsOf(rip2, v1).map((x) => x.start)).toEqual([0]);
  });

  it("ripple no mueve otras pistas ni pistas bloqueadas", () => {
    const { v, v1, v2 } = base();
    const a = newMediaClip(v.media.m1, 0, { duration: 3 }), o = newMediaClip(v.media.m2, 4, { duration: 3 });
    let p = placeClip(placeClip(v, v1, a), v2, o);
    p = deleteClips(p, [a.id], true);
    expect(clipsOf(p, v2)[0].start).toBe(4);
    const locked = { ...p, tracks: p.tracks.map((t) => (t.id === v2 ? { ...t, locked: true } : t)) };
    expect(deleteClips(locked, [o.id]).tracks[1].clips).toHaveLength(1);
  });

  it("duplica un clip a continuación", () => {
    const { v, v1 } = base();
    const a = newMediaClip(v.media.m1, 0, { duration: 3 }); const p = placeClip(v, v1, a);
    const r = duplicateClip(p, a.id);
    expect(clipsOf(r.video, v1).map((x) => x.start)).toEqual([0, 3]);
  });

  it("mueve entre pistas del mismo tipo y respeta ocupados", () => {
    const { v, v1, v2, a1 } = base();
    const a = newMediaClip(v.media.m1, 0, { duration: 3 }), b = newMediaClip(v.media.m2, 1, { duration: 3 });
    let p = placeClip(placeClip(v, v1, a), v2, b);
    p = moveClip(p, a.id, v2, 2); // v2 tiene b en 1..4 → se va a 4
    expect(clipsOf(p, v2).map((x) => x.id)).toEqual([b.id, a.id]);
    expect(clipsOf(p, v2)[1].start).toBe(4);
    expect(moveClip(p, a.id, a1, 0)).toBe(p); // video no cabe en audio
    expect(findClip(p, a.id)!.track.id).toBe(v2);
  });
});

describe("video: transiciones", () => {
  function two() {
    const { v, v1 } = base();
    const a = newMediaClip(v.media.m1, 0, { duration: 5 }), b = newMediaClip(v.media.m2, 5, { duration: 5 }), c = newMediaClip(v.media.m1, 10, { duration: 5 });
    return { p: [a, b, c].reduce((acc, x) => placeClip(acc, v1, x), v), a, b, c, v1 };
  }

  it("la disolvencia solapa el clip con el anterior y recorre los siguientes", () => {
    const { p, b, c, v1 } = two();
    const r = applyTransition(p, b.id, "dissolve", 1)!;
    const cl = clipsOf(r, v1);
    expect(cl[1].start).toBe(4);
    expect(cl[1].transition).toEqual({ type: "dissolve", duration: 1 });
    expect(cl[2].start).toBe(9);
    expect(projectDuration(r)).toBe(14);
    expect(findClip(r, c.id)!.clip.start).toBe(9);
  });

  it("cambiar la duración reajusta el solape; quitarla restablece los cortes", () => {
    const { p, b, v1 } = two();
    let r = applyTransition(p, b.id, "dissolve", 1)!;
    r = applyTransition(r, b.id, "wipe", 2)!;
    expect(clipsOf(r, v1)[1].start).toBe(3);
    expect(clipsOf(r, v1)[1].transition).toEqual({ type: "wipe", duration: 2 });
    r = removeTransition(r, b.id);
    expect(clipsOf(r, v1).map((x) => x.start)).toEqual([0, 5, 10]);
    expect(clipsOf(r, v1)[1].transition).toBeUndefined();
  });

  it("necesita un clip anterior pegado", () => {
    const { v, v1 } = base();
    const a = newMediaClip(v.media.m1, 0, { duration: 2 }), b = newMediaClip(v.media.m2, 6, { duration: 2 });
    const p = placeClip(placeClip(v, v1, a), v1, b);
    expect(applyTransition(p, a.id, "dissolve")).toBeNull(); // primero de la pista
    expect(applyTransition(p, b.id, "dissolve")).toBeNull(); // con hueco
  });

  it("la transición se limita al 90 % del clip más corto", () => {
    const { v, v1 } = base();
    const a = newMediaClip(v.media.m1, 0, { duration: 1 }), b = newMediaClip(v.media.m2, 1, { duration: 4 });
    const p = applyTransition(placeClip(placeClip(v, v1, a), v1, b), b.id, "dissolve", 3)!;
    expect(clipsOf(p, v1)[1].transition!.duration).toBeCloseTo(0.9);
  });

  it("al mover o recortar el clip, la transición se descarta si ya no hay solape", () => {
    const { p, b, v1 } = two();
    let r = applyTransition(p, b.id, "dissolve", 1)!;
    r = trimClip(r, b.id, "start", 5);
    expect(clipsOf(r, v1)[1].transition).toBeUndefined();
  });

  it("la disolvencia mezcla opacidades y el audio cruza con potencia constante", () => {
    const { p, a, b, v1 } = two();
    const r = applyTransition(p, b.id, "dissolve", 2)!; // b empieza en 3, solape 3..5
    const f = frameAt(r, 4);
    expect(f.map((x) => x.clip.id)).toEqual([a.id, b.id]);
    expect(f[0].alpha).toBe(1);
    expect(f[1].alpha).toBeCloseTo(0.5);
    const track = r.tracks.find((t) => t.id === v1)!;
    const ga = audioGain(track, findClip(r, a.id)!.clip, 4), gb = audioGain(track, findClip(r, b.id)!.clip, 4);
    expect(ga ** 2 + gb ** 2).toBeCloseTo(1);
    expect(frameAt(r, 6).map((x) => x.clip.id)).toEqual([b.id]);
  });
});

describe("video: evaluación", () => {
  it("fundidos de entrada y salida", () => {
    const { v } = base();
    const c = newMediaClip(v.media.m1, 10, { duration: 4, fadeIn: 2, fadeOut: 1 });
    expect(fadeEnvelope(c, 10)).toBe(0);
    expect(fadeEnvelope(c, 11)).toBeCloseTo(0.5);
    expect(fadeEnvelope(c, 12)).toBe(1);
    expect(fadeEnvelope(c, 13.5)).toBeCloseTo(0.5);
  });

  it("frameAt respeta orden de pistas, ocultas y límites [inicio, fin)", () => {
    const { v, v1, v2 } = base();
    const a = newMediaClip(v.media.m1, 0, { duration: 4 }), t = newTitleClip(2, 3, { text: "Hola" }, { fadeIn: 0, fadeOut: 0 });
    let p = placeClip(placeClip(v, v1, a), v2, t);
    expect(frameAt(p, 1).map((x) => x.clip.id)).toEqual([a.id]);
    expect(frameAt(p, 3).map((x) => x.clip.id)).toEqual([a.id, t.id]);
    expect(frameAt(p, 4).map((x) => x.clip.id)).toEqual([t.id]);
    expect(frameAt(p, 5)).toEqual([]);
    expect(frameAt(p, 3)[0].sourceTime).toBe(3);
    p = { ...p, tracks: p.tracks.map((x) => (x.id === v2 ? { ...x, hidden: true } : x)) };
    expect(frameAt(p, 3).map((x) => x.clip.id)).toEqual([a.id]);
  });

  it("audibleAt incluye audio de video y clips de audio, y respeta mute y volumen", () => {
    const { v, v1, a1 } = base();
    const a = newMediaClip(v.media.m1, 0, { duration: 4, volume: 0.5 }), m = newMediaClip(v.media.au, 0, { duration: 4 });
    let p = placeClip(placeClip(v, v1, a), a1, m);
    const r = audibleAt(p, 1);
    expect(r.map((x) => x.gain).sort()).toEqual([0.5, 1]);
    p = { ...p, tracks: p.tracks.map((x) => (x.id === a1 ? { ...x, muted: true } : x)) };
    expect(audibleAt(p, 1)).toHaveLength(1);
    const still = placeClip(p, v1, newMediaClip(p.media.im, 10));
    expect(audibleAt(still, 11)).toHaveLength(0); // las imágenes no suenan
  });

  it("updateClip acota valores", () => {
    const { v, v1 } = base();
    const c = newMediaClip(v.media.m1, 0, { duration: 2 }); let p = placeClip(v, v1, c);
    p = updateClip(p, c.id, { opacity: 3, volume: 9, fadeIn: 50 });
    const x = findClip(p, c.id)!.clip;
    expect([x.opacity, x.volume, x.fadeIn]).toEqual([1, 2, 2]);
  });
});

describe("video: imán y utilidades", () => {
  it("snapPoints reúne bordes de clips y cabezal; snapTo respeta el umbral", () => {
    const { v, v1 } = base();
    const a = newMediaClip(v.media.m1, 2, { duration: 3 }), b = newMediaClip(v.media.m2, 8, { duration: 2 });
    const p = placeClip(placeClip(v, v1, a), v1, b);
    expect(snapPoints(p, 6.5, [b.id])).toEqual([0, 2, 5, 6.5]);
    const pts = snapPoints(p, 6.5);
    expect(snapTo(5.1, pts, 0.2)).toBe(5);
    expect(snapTo(5.5, pts, 0.2)).toBeNull();
    expect(snapMove(4.9, 3, pts, 0.2)).toEqual({ start: 5, snapped: 5 }); // el inicio se pega al final del clip a
    expect(snapMove(4.9, 3.05, [8], 0.2).start).toBeCloseTo(4.95); // el final (7.95) se pega a 8
    expect(snapMove(20, 3, pts, 0.2).snapped).toBeNull();
  });

  it("formatTimecode", () => {
    expect(formatTimecode(0, 30)).toBe("00:00:00");
    expect(formatTimecode(61.5, 30)).toBe("01:01:15");
    expect(formatTimecode(3600 + 2, 24)).toBe("01:00:02:00");
  });
});

describe("video: guardado", () => {
  it("se guarda y se lee dentro del documento", () => {
    let d = createDocument({ width: 1920, height: 1080 });
    const v0 = createVideoProject(24);
    const m = vid("m1");
    d = updateVideo(d, () => placeClip(addMedia(v0, m), v0.tracks[0].id, newMediaClip(m, 1, { duration: 3 })));
    const back = parseDocument(serializeDocument(d));
    expect(back.timeline.fps).toBe(24);
    expect(back.timeline.tracks[0].clips[0].start).toBe(1);
    expect(back.timeline.media.m1.name).toBe("m1.mp4");
  });

  it("los documentos sin clips siguen abriendo con pistas por defecto", () => {
    const back = parseDocument(serializeDocument(createDocument()));
    expect(back.timeline.tracks.map((t) => t.kind)).toEqual(["video", "video", "audio", "audio"]);
  });

  it("repara clips con campos faltantes", () => {
    const d = createDocument();
    const raw = JSON.parse(serializeDocument(d));
    raw.document.timeline.tracks = ( [{ kind: "video", clips: [{ start: 2, duration: 3 }] }]);
    const back = parseDocument(JSON.stringify(raw));
    const c = back.timeline.tracks[0].clips[0];
    expect([c.volume, c.opacity, c.scale, c.fadeIn]).toEqual([1, 1, 1, 0]);
  });
});

describe("modelo común: migración de formato", () => {
  const file = (version: number, doc: any) => JSON.stringify({ format: "estudio", version, savedAt: 1, document: { id: "d", name: "Viejo", width: 100, height: 100, layers: [], artboards: [], assets: {}, ...doc } });
  const motionRaw = { version: 1, activeId: "c2", comps: [{ id: "c1", name: "A", fps: 30, duration: 2, anims: {} }, { id: "c2", name: "B", fps: 24, duration: 3, anims: {} }] };
  const clipRaw = { id: "k1", kind: "title", name: "T", start: 1, duration: 2, title: { text: "Hola" }, keys: { opacity: [{ id: "a", t: 0, v: 0, ease: "hold" }] } };

  it("v1: fps y medios salen de video y se descarta el timeline de relleno", () => {
    const m = vid("m1");
    const back = parseDocument(file(1, { timeline: { fps: 30, duration: 10, tracks: [] }, video: { fps: 24, media: { m1: m }, tracks: [{ id: "t1", kind: "video", clips: [clipRaw] }] }, motion: motionRaw }));
    expect(back.timeline.fps).toBe(24); expect(back.timeline.media).toEqual({ m1: m });
    expect(back.timeline.tracks).toHaveLength(1); expect(back.timeline.tracks[0].clips[0].keys!.opacity).toHaveLength(1);
    expect(back.timeline.comps.map((c) => c.id)).toEqual(["c1", "c2"]); expect(back.timeline.activeComp).toBe("c2");
    expect((back as any).video).toBeUndefined(); expect((back as any).motion).toBeUndefined();
  });

  it("v1 sin video ni motion: pistas y composición por defecto, fps del timeline viejo", () => {
    const back = parseDocument(file(1, { timeline: { fps: 60, duration: 10, tracks: [] } }));
    expect(back.timeline.fps).toBe(60);
    expect(back.timeline.tracks.map((t) => t.kind)).toEqual(["video", "video", "audio", "audio"]);
    expect(back.timeline.comps).toHaveLength(1); expect(back.timeline.activeComp).toBe(back.timeline.comps[0].id);
  });

  it("v2: timeline {fps, media} + video.tracks + motion pasan a timeline", () => {
    const m = vid("m1");
    const back = parseDocument(file(2, { timeline: { fps: 25, media: { m1: m } }, video: { tracks: [{ id: "t1", kind: "audio", clips: [] }] }, motion: motionRaw }));
    expect(back.timeline).toMatchObject({ fps: 25, media: { m1: m }, activeComp: "c2" });
    expect(back.timeline.tracks[0].kind).toBe("audio"); expect(back.timeline.comps).toHaveLength(2);
  });

  it("v3: ida y vuelta conserva todo y guarda versión 3", () => {
    let d = createDocument();
    const m = vid("m1"); const v0 = getVideo(d);
    d = updateVideo(d, () => addMedia(v0, m));
    d = addComposition(d, { name: "Otra" }).doc;
    const text = serializeDocument(d);
    const raw = JSON.parse(text);
    expect(raw.version).toBe(3); expect(raw.document.video).toBeUndefined(); expect(raw.document.motion).toBeUndefined();
    const back = parseDocument(text);
    expect(back.timeline.media.m1.name).toBe("m1.mp4"); expect(back.timeline.comps).toHaveLength(2);
    expect(back.timeline.activeComp).toBe(d.timeline.activeComp);
  });

  it("v3 con composiciones vacías se repara; pistas basura se rechazan con error claro", () => {
    const raw = JSON.parse(serializeDocument(createDocument()));
    raw.document.timeline.comps = [];
    const back = parseDocument(JSON.stringify(raw));
    expect(back.timeline.comps).toHaveLength(1);
    raw.document.timeline.tracks = [{ kind: "audio", clips: "no" }];
    expect(() => parseDocument(JSON.stringify(raw))).toThrow(/timeline\.tracks\[0\]\.clips/);
  });

  it("rechaza archivos de una versión más nueva sin tocarlos", () => {
    expect(() => parseDocument(JSON.stringify({ format: "estudio", version: 4, document: {} }))).toThrow(/más nueva/);
  });

  it("getVideo y getMotion son estables por referencia hasta que algo cambia", () => {
    let d = createDocument();
    expect(getVideo(d)).toBe(getVideo(d)); expect(getMotion(d)).toBe(getMotion(d));
    d = updateVideo(d, (v) => addMedia(v, vid("m1")));
    expect(getVideo({ ...d, name: "otro" })).toBe(getVideo(d));
  });

  it("Video y Motion comparten un solo reloj: cambiar fps de un lado se ve del otro", () => {
    let d = createDocument();
    d = updateVideo(d, (v) => ({ ...v, fps: 24 }));
    expect(d.timeline.fps).toBe(24); expect(getVideo(d).fps).toBe(24);
  });
});

describe("fotogramas clave de clips (motor compartido con Motion)", () => {
  const mk = () => newTitleClip(2, 4); // 2s..6s
  it("interpola opacidad en tiempo de proyecto y respeta el valor fijo sin animar", () => {
    let c = mk();
    expect(clipValue(c, "opacity", 3)).toBe(1);
    c = toggleClipAnimated(c, "opacity", 2, 30);            // fotograma en 0 con valor 1
    c = setClipValue(c, "opacity", 0, 6, 30);               // fotograma en el final
    c = { ...c, keys: { opacity: c.keys!.opacity!.map((k) => ({ ...k, ease: [0, 0, 1, 1] as [number, number, number, number] })) } };
    expect(clipValue(c, "opacity", 2)).toBeCloseTo(1);
    expect(clipValue(c, "opacity", 4)).toBeCloseTo(0.5, 2);
    expect(clipValue(c, "opacity", 6)).toBeCloseTo(0);
  });
  it("frameAt aplica la animación a alpha y xform", () => {
    let v = createVideoProject(30);
    const c = setClipValue(toggleClipAnimated(mk(), "x", 2, 30), "x", 100, 6, 30);
    v = placeClip(v, v.tracks[0].id, c);
    const it = frameAt(v, 4)[0];
    expect(it.xform.x).toBeGreaterThan(0); expect(it.xform.x).toBeLessThan(100);
    expect(it.alpha).toBeCloseTo(1);
  });
  it("quitar la animación conserva el valor actual", () => {
    let c = setClipValue(toggleClipAnimated(mk(), "scale", 2, 30), "scale", 2, 6, 30);
    c = toggleClipAnimated(c, "scale", 6, 30);
    expect(c.keys).toBeUndefined(); expect(c.scale).toBeCloseTo(2);
  });
  it("toggleClipKey agrega y quita un fotograma", () => {
    let c = toggleClipAnimated(mk(), "rotation", 2, 30);
    c = toggleClipKey(c, "rotation", 4, 30); expect(c.keys!.rotation).toHaveLength(2);
    c = toggleClipKey(c, "rotation", 4, 30); expect(c.keys!.rotation).toHaveLength(1);
  });
  it("cortar divide la animación sin saltos de valor", () => {
    let v = createVideoProject(30);
    let c = toggleClipAnimated(mk(), "x", 2, 30); c = setClipValue(c, "x", 100, 6, 30);
    c = { ...c, keys: { x: c.keys!.x!.map((k) => ({ ...k, ease: [0, 0, 1, 1] as [number, number, number, number] })) } };
    v = placeClip(v, v.tracks[0].id, c);
    const before = clipValue(c, "x", 4);
    const r = splitClip(v, c.id, 4);
    const [a, b] = clipsOf(r.video, v.tracks[0].id);
    expect(clipValue(a, "x", 3)).toBeCloseTo(clipValue(c, "x", 3), 1);
    expect(clipValue(b, "x", 4)).toBeCloseTo(before, 1);
    expect(clipValue(b, "x", 5)).toBeCloseTo(clipValue(c, "x", 5), 1);
  });
  it("recortar el inicio mantiene la animación en su sitio", () => {
    let v = createVideoProject(30);
    let c = toggleClipAnimated(mk(), "x", 2, 30); c = setClipValue(c, "x", 100, 6, 30);
    c = { ...c, keys: { x: c.keys!.x!.map((k) => ({ ...k, ease: [0, 0, 1, 1] as [number, number, number, number] })) } };
    v = { ...v, media: {} }; v = placeClip(v, v.tracks[0].id, c);
    const t = trimClip(v, c.id, "start", 3);
    const n = clipsOf(t, v.tracks[0].id)[0];
    expect(n.start).toBe(3);
    expect(clipValue(n, "x", 4)).toBeCloseTo(clipValue(c, "x", 4), 1);
  });
  it("ida y vuelta guarda los fotogramas y un archivo dañado se repara", () => {
    let d = createDocument();
    const c = setClipValue(toggleClipAnimated(mk(), "opacity", 2, 30), "opacity", 0.2, 5, 30);
    d = updateVideo(d, (v) => placeClip(v, v.tracks[0].id, c));
    const back = parseDocument(serializeDocument(d));
    expect(back.timeline.tracks[0].clips[0].keys!.opacity).toHaveLength(2);
    const raw = JSON.parse(serializeDocument(d));
    raw.document.timeline.tracks[0].clips[0].keys = { opacity: [{ t: "x", v: 1 }, { t: 1, v: 9 }], bogus: [] };
    const fixed = parseDocument(JSON.stringify(raw)).timeline.tracks[0].clips[0].keys!;
    expect(fixed.opacity).toHaveLength(1); expect(fixed.opacity![0].v).toBe(1);
  });
});

describe("video: velocidad de clip", () => {
  const put = () => {
    const { v, v1 } = base();
    const p = placeClip(v, v1, newMediaClip(v.media.m1, 0)); // 10 s de medio, in 0
    return { p, id: clipsOf(p, v1)[0].id, v1 };
  };

  it("más rápido dura menos, más lento dura más, y 1× quita el campo", () => {
    const { p, id } = put();
    const fast = setClipSpeed(p, id, 2);
    expect(findClip(fast, id)!.clip.duration).toBe(5);
    expect(clipSpeed(findClip(fast, id)!.clip)).toBe(2);
    const back = setClipSpeed(fast, id, 1);
    expect(findClip(back, id)!.clip.duration).toBe(10);
    expect(findClip(back, id)!.clip.speed).toBeUndefined();
  });

  it("lento se recorta al final del medio y se acota a 0.25–4", () => {
    const { p, id } = put();
    expect(clipSpeed(findClip(setClipSpeed(p, id, 99), id)!.clip)).toBe(4);
    expect(clipSpeed(findClip(setClipSpeed(p, id, 0.01), id)!.clip)).toBe(0.25);
    // a 0.5× el medio de 10 s dura 20 s: cabe porque usa los 10 s completos
    expect(findClip(setClipSpeed(p, id, 0.5), id)!.clip.duration).toBe(20);
  });

  it("el tiempo de origen avanza al ritmo de la velocidad", () => {
    const { p, id } = put();
    const fast = setClipSpeed(p, id, 2);
    expect(frameAt(fast, 1)[0].sourceTime).toBe(2);
    expect(audibleAt(fast, 2)[0].sourceTime).toBe(4);
  });

  it("cortar y recortar respetan la velocidad", () => {
    const { p, id, v1 } = put();
    const fast = setClipSpeed(p, id, 2); // dura 5 s
    const { video, newId } = splitClip(fast, id, 2);
    expect(findClip(video, newId!)!.clip.in).toBe(4);
    expect(findClip(video, newId!)!.clip.speed).toBe(2);
    const trimmed = trimClip(fast, id, "start", 1);
    expect(clipsOf(trimmed, v1)[0].in).toBe(2);
  });

  it("la velocidad no se aplica a títulos", () => {
    expect(clipSpeed({ ...newTitleClip(0, 2, {}), speed: 3 })).toBe(1);
  });
});

describe("subtítulos SRT", () => {
  it("lee, escribe y vuelve a leer", async () => {
    const { parseSrt, formatSrt } = await import("./index");
    const cues = parseSrt("\uFEFF1\r\n00:00:01,500 --> 00:00:03,000\r\nHola <b>x</b>\r\n\r\n2\r\n01:00:00.250 --> 01:00:02.000\r\nAdiós\r\n\r\nruido\r\n\r\n3\r\n00:00:05,000 --> 00:00:04,000\r\nfecha al revés");
    expect(cues).toEqual([{ start: 1.5, end: 3, text: "Hola x" }, { start: 3600.25, end: 3602, text: "Adiós" }]);
    expect(parseSrt(formatSrt(cues))).toEqual(cues);
    expect(formatSrt(cues).split("\n")[1]).toBe("00:00:01,500 --> 00:00:03,000");
  });
  it("importa a una pista marcada, recorta solapes y conserva la marca al normalizar", async () => {
    const { importSubtitles, subtitleCues, createVideoProject, normalizeTracks } = await import("./index");
    const v = importSubtitles(createVideoProject(), [{ start: 0, end: 3, text: "a" }, { start: 2, end: 4, text: "b" }], 720);
    const t = v.tracks.find((x) => x.subtitles)!;
    expect(t.clips.map((c) => [c.start, c.duration])).toEqual([[0, 2], [2, 2]]);
    expect(v.tracks.indexOf(t)).toBe(2); // tras las pistas de video, antes de las de audio
    expect(subtitleCues(v).map((c) => c.text)).toEqual(["a", "b"]);
    expect(normalizeTracks({ tracks: v.tracks }).filter((x) => x.subtitles)).toHaveLength(1);
  });
});

describe("LUT .cube", () => {
  const cube = (f: (r: number, g: number, b: number) => number[], n = 2) => {
    const rows = [`TITLE "T"`, `LUT_3D_SIZE ${n}`];
    for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) rows.push(f(r / (n - 1), g / (n - 1), b / (n - 1)).join(" "));
    return rows.join("\n");
  };
  it("lee, aplica trilinealmente y mezcla con la intensidad", async () => {
    const { parseCube, applyLut } = await import("./index");
    const inv = parseCube(cube((r, g, b) => [1 - r, 1 - g, 1 - b]));
    expect(inv).toMatchObject({ name: "T", size: 2 });
    const px = new Uint8ClampedArray([255, 0, 0, 255, 128, 128, 128, 255]);
    applyLut(px, inv, 1);
    expect(Array.from(px.slice(0, 4))).toEqual([0, 255, 255, 255]);
    expect(Math.abs(px[4] - 127)).toBeLessThanOrEqual(1);
    const half = new Uint8ClampedArray([255, 0, 0, 255]);
    applyLut(half, inv, 0.5);
    expect(Math.abs(half[0] - 127.5)).toBeLessThanOrEqual(1);
  });
  it("reduce LUT grandes a 33 y rechaza archivos malos", async () => {
    const { parseCube } = await import("./index");
    expect(parseCube(cube((r, g, b) => [r, g, b], 40)).size).toBe(33);
    expect(() => parseCube("hola")).toThrow(/LUT_3D_SIZE/);
    expect(() => parseCube("LUT_1D_SIZE 4\n0 0 0")).toThrow(/1D/);
    expect(() => parseCube("LUT_3D_SIZE 2\n0 0 0")).toThrow(/incompleta/);
  });
  it("va al proyecto, se normaliza y se quita del clip", async () => {
    const { parseCube, addLut, setClipLut, createVideoProject, newTitleClip, placeClip, normalizeTracks, sanitizeLut } = await import("./index");
    let v = createVideoProject();
    const c = newTitleClip(0);
    v = placeClip(v, v.tracks[0].id, c);
    const r = addLut(v, parseCube(cube((x, y, z) => [x, y, z])));
    const w = setClipLut(r.video, c.id, { id: r.id, amount: 2 });
    expect(w.tracks[0].clips[0].lut).toEqual({ id: r.id, amount: 1 });
    expect(normalizeTracks({ tracks: w.tracks })[0].clips[0].lut).toEqual({ id: r.id, amount: 1 });
    expect(setClipLut(w, c.id, null).tracks[0].clips[0].lut).toBeUndefined();
    expect(sanitizeLut({ name: "x", size: 2, data: "AAAA" })).toBeNull();
  });
});

describe("video: insertar con ondulación y congelar fotograma", () => {
  it("rippleInsert parte lo que cruza el punto y corre todo lo posterior en todas las pistas", () => {
    const { v, v1, a1 } = base();
    let w = placeClip(v, v1, newMediaClip(vid("m1"), 0));        // 0..10
    w = placeClip(w, v1, newMediaClip(vid("m2"), 12));           // 12..22
    w = placeClip(w, a1, newMediaClip(aud("au"), 15));           // 15..25 (audio)
    w = rippleInsert(w, v1, newMediaClip(img("im"), 4, { duration: 3 }));
    const c = clipsOf(w, v1);
    expect(c.map((x) => [x.start, x.duration])).toEqual([[0, 4], [4, 3], [7, 6], [15, 10]]);
    expect(c[2].in).toBe(4); // la mitad derecha conserva su punto de entrada
    expect(clipsOf(w, a1)[0].start).toBe(18);
  });
  it("no hace nada en una pista bloqueada", () => {
    const { v, v1 } = base();
    let w = placeClip(v, v1, newMediaClip(vid("m1"), 0));
    w = { ...w, tracks: w.tracks.map((t) => (t.id === v1 ? { ...t, locked: true } : t)) };
    expect(rippleInsert(w, v1, newMediaClip(img("im"), 4, { duration: 3 }))).toBe(w);
  });
  it("freezeFrame deja una imagen fija entre las dos mitades", () => {
    const { v, v1 } = base();
    const w0 = placeClip(v, v1, newMediaClip(vid("m1"), 0));
    const id = w0.tracks[0].clips[0].id;
    const still = img("fz");
    const w = freezeFrame(w0, id, 6, still, 2);
    const c = clipsOf(w, v1);
    expect(c.map((x) => [x.start, x.duration, x.mediaId])).toEqual([[0, 6, "m1"], [6, 2, "fz"], [8, 4, "m1"]]);
    expect(w.media.fz).toBeTruthy();
    expect(projectDuration(w)).toBe(12);
  });
});

describe("video: invertir, remapeo de tiempo y envolvente de volumen", () => {
  const put = () => {
    const { v, v1 } = base();
    const p = placeClip(v, v1, newMediaClip(v.media.m1, 2, { duration: 8 })); // 2..10 s, in 0
    return { p, id: clipsOf(p, v1)[0].id, v1 };
  };

  it("invertir recorre el medio al revés sin cambiar la duración", () => {
    const { p, id } = put();
    const r = setClipReverse(p, id, true); const c = findClip(r, id)!.clip;
    expect(clipRemapped(c)).toBe(true);
    expect(clipSourceTime(c, 2)).toBeCloseTo(8); expect(clipSourceTime(c, 6)).toBeCloseTo(4); expect(clipSourceTime(c, 10)).toBeCloseTo(0);
    expect(frameAt(r, 2.0)[0].sourceTime).toBeCloseTo(8);
    expect(findClip(setClipReverse(r, id, false), id)!.clip.reverse).toBeUndefined();
  });

  it("la curva es monótona, pasa por los extremos y respeta el sentido", () => {
    const pts: [number, number][] = [[0.5, 0.2]];
    expect(curveValue(pts, 0)).toBe(0); expect(curveValue(pts, 1)).toBe(1); expect(curveValue(pts, 0.5)).toBeCloseTo(0.2, 2);
    let prev = 0; for (let i = 0; i <= 100; i++) { const y = curveValue(pts, i / 100); expect(y).toBeGreaterThanOrEqual(prev - 1e-9); prev = y; }
    expect(sanitizeCurve([[0.7, 0.9], [0.3, 0.95], [2, 1], ["a", 0]])).toEqual([[0.3, 0.95], [0.7, 0.95]]);
  });

  it("partir un clip con curva o invertido conserva el mismo cuadro en cada instante", () => {
    const { p, id } = put();
    for (const mk of [(v: VideoProject) => setClipReverse(v, id, true), (v: VideoProject) => setClipCurve(v, id, [[0.5, 0.2]]), (v: VideoProject) => setClipReverse(setClipCurve(v, id, [[0.3, 0.1], [0.7, 0.6]]), id, true)]) {
      const q = mk(p); const orig = findClip(q, id)!.clip;
      const { video, newId } = splitClip(q, id, 5);
      const l = findClip(video, id)!.clip, r = findClip(video, newId!)!.clip;
      for (const t of [2.1, 3, 4.5, 4.9]) expect(clipSourceTime(l, t)).toBeCloseTo(clipSourceTime(orig, t), 1);
      for (const t of [5.1, 7, 9.5]) expect(clipSourceTime(r, t)).toBeCloseTo(clipSourceTime(orig, t), 1);
    }
  });

  it("recortar un clip remapeado conserva los cuadros que quedan y no deja alargar", () => {
    const { p, id } = put();
    const q = setClipCurve(setClipReverse(p, id, true), id, [[0.5, 0.3]]); const orig = findClip(q, id)!.clip;
    const a = findClip(trimClip(q, id, "start", 4), id)!.clip; // quita 2 s al inicio
    expect(a.start).toBe(4); for (const t of [4.5, 7, 9.9]) expect(clipSourceTime(a, t)).toBeCloseTo(clipSourceTime(orig, t), 1);
    const b = findClip(trimClip(q, id, "end", 8), id)!.clip;
    for (const t of [2.2, 5, 7.9]) expect(clipSourceTime(b, t)).toBeCloseTo(clipSourceTime(orig, t), 1);
    expect(findClip(trimClip(q, id, "end", 20), id)!.clip.duration).toBe(8);
  });

  it("el volumen se anima con fotogramas clave y audioGain / audibleAt lo siguen", () => {
    const { p, id, v1 } = put();
    let c = findClip(p, id)!.clip; const fps = 30;
    c = toggleClipAnimated(c, "volume", 2, fps); c = setClipValue(c, "volume", 0, 2, fps); c = setClipValue(c, "volume", 2, 10, fps);
    const q = { ...p, tracks: p.tracks.map((t) => t.id === v1 ? { ...t, clips: [c] } : t) };
    const tr = q.tracks.find((t) => t.id === v1)!;
    expect(audioGain(tr, c, 2)).toBeCloseTo(0, 1); expect(audioGain(tr, c, 10 - 1e-3)).toBeGreaterThan(1.9);
    expect(audioGain(tr, c, 6)).toBeGreaterThan(0.5); expect(audioGain(tr, c, 6)).toBeLessThan(1.5);
    expect(audibleAt(q, 6)[0].gain).toBeCloseTo(audioGain(tr, c, 6));
    expect(clipValue(c, "volume", 2)).toBeCloseTo(0, 1);
  });

  it("sobrevive al guardado y descarta valores inválidos", () => {
    const { p, id, v1 } = put();
    const q = setClipCurve(setClipReverse(p, id, true), id, [[0.5, 0.3]]);
    const doc = createDocument({ name: "t", width: 100, height: 100 });
    const back = getVideo(parseDocument(serializeDocument(updateVideo(doc, () => q))));
    const c = clipsOf(back, v1)[0]; expect(c.reverse).toBe(true); expect(c.curve).toEqual([[0.5, 0.3]]);
  });
});
