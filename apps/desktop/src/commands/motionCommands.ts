/** Copiar y pegar en Motion (ADR 0069): los fotogramas clave elegidos o, sin ellos, la capa con su animación. */
import { findKeyframe, propsFor, snapTime, upsertKey, withAnim, type KeyRef, type Keyframe, type PropId } from "@estudio/document";
import { useApp } from "../store";
import { compOf, useMotion } from "../motion/motionStore";
import { deleteKeyframes } from "@estudio/document";
import { deleteLayers, chosenIds } from "./layerCommands";
import { clearLayerClip, copyLayers, hasLayerClip, pasteLayers } from "./layerClipboard";

interface Keys { layerId: string; prop: PropId; key: Keyframe; offset: number }
let keys: Keys[] | null = null;
export const hasMotionClip = () => keys !== null || hasLayerClip();

export function motionCopy(): boolean {
  const doc = useApp.getState().doc; if (!doc) return false;
  const found = useMotion.getState().selKeys.map((r: KeyRef) => ({ r, key: findKeyframe(doc, null, r) })).filter((x): x is { r: KeyRef; key: Keyframe } => !!x.key);
  if (found.length) {
    const t0 = Math.min(...found.map((x) => x.key.t));
    keys = found.map((x) => ({ layerId: x.r.layerId, prop: x.r.prop, key: x.key, offset: x.key.t - t0 }));
    clearLayerClip();
    useApp.getState().toast(found.length === 1 ? "Fotograma clave copiado." : `${found.length} fotogramas clave copiados.`);
    return true;
  }
  if (!copyLayers(chosenIds())) return false;
  keys = null;
  return true;
}

/** Los fotogramas se pegan desde el cabezal; si venían de una sola capa, van a la capa elegida (como en After Effects). */
function pasteKeys(list: Keys[]) {
  const st = useApp.getState(); const doc = st.doc; const comp = compOf(doc);
  if (!doc || !comp) return;
  const one = new Set(list.map((k) => k.layerId)).size === 1;
  const at = useMotion.getState().t;
  const made: KeyRef[] = [];
  st.commit("Pegar fotogramas", (d) => list.reduce((acc, k) => {
    const target = acc.layers.find((l) => l.id === (one ? st.activeLayerId ?? k.layerId : k.layerId));
    if (!target || !propsFor(target, comp.anims[target.id]).includes(k.prop)) return acc;
    const time = snapTime(Math.min(comp.duration, at + k.offset), comp.fps);
    return withAnim(acc, null, target.id, (a) => {
      const track = upsertKey(a.tracks[k.prop] ?? [], time, k.key.v, comp.fps, k.key.ease);
      const key = track.find((x) => Math.abs(x.t - time) < 0.5 / comp.fps);
      if (key) made.push({ layerId: target.id, prop: k.prop, id: key.id });
      return { ...a, tracks: { ...a.tracks, [k.prop]: track } };
    });
  }, d));
  if (made.length) useMotion.getState().setSelKeys(made);
  else st.toast("La capa elegida no tiene esas propiedades.", "info");
}

export function motionPaste() {
  if (keys) pasteKeys(keys);
  else void pasteLayers();
}

export function motionRemove() {
  const refs = useMotion.getState().selKeys;
  if (!refs.length) return deleteLayers(chosenIds());
  useMotion.getState().setSelKeys([]);
  useApp.getState().commit("Borrar fotogramas", (d) => deleteKeyframes(d, null, refs));
}
