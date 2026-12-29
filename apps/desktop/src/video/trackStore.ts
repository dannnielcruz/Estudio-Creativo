import { clipSourceTime, findClip, followTracker, getVideo, projectToMedia, updateVideo, clipEnd } from "@estudio/document";
import { useApp } from "../store";
import { withTask } from "../busy";
import { patchClip, player, useVideo } from "./videoStore";

const app = () => useApp.getState();
const video = () => getVideo(app().doc!);
let abort: AbortController | null = null;

export const cancelTracking = () => { abort?.abort(); useVideo.getState().set({ trackPick: null }); };

/** Pulsar en la vista previa: empieza a seguir ese punto. `q` va en unidades del proyecto desde el centro. */
export function pickTrackPoint(q: { x: number; y: number }) {
  const id = useVideo.getState().trackPick; if (!id) return;
  const doc = app().doc!; const clip = findClip(video(), id)?.clip; const media = video().media[clip?.mediaId ?? ""];
  if (!clip || !media || media.kind !== "video") return void useVideo.getState().set({ trackPick: null });
  const t = player.time;
  if (t < clip.start - 1e-3 || t >= clipEnd(clip)) return void app().toast("Lleva el cabezal dentro del clip que quieres seguir.", "info");
  const p = projectToMedia(clip, media, { projW: doc.width, projH: doc.height }, t, q);
  if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) return void app().toast("Pulsa sobre la imagen del clip.", "info");
  useVideo.getState().set({ trackPick: null });
  void withTask("un seguimiento de video", async () => {
    abort = new AbortController(); useVideo.getState().set({ tracking: 0 });
    try {
      const { analyzePoint } = await import("./trackAnalyze");
      const track = await analyzePoint(clip, media, clipSourceTime(clip, t), p, (v) => useVideo.getState().set({ tracking: v }), abort.signal);
      patchClip(id, { tracker: track }, false, "Seguir un punto");
      if (track.lost) app().toast(`El punto se perdió en ${track.lost} fotogramas; prueba con una esquina más marcada.`, "info");
    } catch (e) {
      if (!abort.signal.aborted) app().toast((e as Error).message || "No se pudo analizar el clip.", "error");
    } finally { abort = null; useVideo.getState().set({ tracking: null }); }
  });
}

/** El clip `targetId` sigue el punto de `sourceId` (fotogramas clave de posición). */
export function followPoint(sourceId: string, targetId: string) {
  const doc = app().doc!;
  const r = followTracker(video(), sourceId, targetId, { projW: doc.width, projH: doc.height }, player.time);
  if (!r.keys) return void app().toast("Los dos clips tienen que coincidir en el tiempo (y en pistas distintas).", "info");
  app().commit("Seguir el punto", (d) => updateVideo(d, () => r.video));
  setTimeout(() => player.refresh(), 0);
}
