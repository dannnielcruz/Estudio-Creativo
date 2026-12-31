import { create } from "zustand";
import {
  activeComp, getMotion, setPropValue, type Composition, type KeyRef, type PropId, type StudioDocument,
} from "@estudio/document";
import { useApp } from "../store";

export interface OnionOptions { on: boolean; before: number; after: number; stepFrames: number; solo: boolean }
export type ExportKind = "mp4" | "webm" | "gif" | "apng" | "lottie" | "riv" | "png";

interface MotionUi {
  t: number;
  playing: boolean;
  loop: boolean;
  selKeys: KeyRef[];
  expanded: Record<string, boolean>;
  pps: number;
  view: "timeline" | "graph";
  graphProp: { layerId: string; prop: PropId } | null;
  zoom: "fit" | number;
  onion: OnionOptions;
  exportKind: ExportKind;
  exportScale: number;
  exporting: number | null;
  /** Lo que la última exportación no pudo traducir. */
  exportWarnings: string[];
  presetDur: number | null;
  /** Huesos: apagado, dibujando el esqueleto o posándolo. */
  rigMode: "off" | "draw" | "pose";
  /** Hueso u objetivo seleccionado. */
  rigSel: string | null;
  setRig(p: Partial<Pick<MotionUi, "rigMode" | "rigSel">>): void;

  setT(t: number): void;
  setPlaying(p: boolean): void;
  setLoop(l: boolean): void;
  setSelKeys(k: KeyRef[]): void;
  toggleExpanded(id: string, v?: boolean): void;
  setPps(n: number): void;
  setView(v: "timeline" | "graph"): void;
  setGraphProp(g: MotionUi["graphProp"]): void;
  setZoom(z: "fit" | number): void;
  setOnion(o: Partial<OnionOptions>): void;
  setExport(p: Partial<Pick<MotionUi, "exportKind" | "exportScale" | "exporting" | "exportWarnings">>): void;
}

export const useMotion = create<MotionUi>((set, get) => ({
  t: 0, playing: false, loop: true, selKeys: [], expanded: {}, pps: 120, view: "timeline", graphProp: null,
  zoom: "fit", onion: { on: false, before: 2, after: 2, stepFrames: 4, solo: true },
  exportKind: "mp4", exportScale: 1, exporting: null, exportWarnings: [], presetDur: null,
  rigMode: "off", rigSel: null,
  setRig: (p) => set(p),
  setT: (t) => set({ t: Math.max(0, t) }),
  setPlaying: (playing) => set({ playing }),
  setLoop: (loop) => set({ loop }),
  setSelKeys: (selKeys) => set({ selKeys }),
  toggleExpanded: (id, v) => set({ expanded: { ...get().expanded, [id]: v ?? !get().expanded[id] } }),
  setPps: (pps) => set({ pps: Math.min(1200, Math.max(20, pps)) }),
  setView: (view) => set({ view }),
  setGraphProp: (graphProp) => set({ graphProp }),
  setZoom: (zoom) => set({ zoom }),
  setOnion: (o) => set({ onion: { ...get().onion, ...o } }),
  setExport: (p) => set(p as any),
}));

export const compOf = (doc: StudioDocument | null): Composition | null => (doc ? activeComp(getMotion(doc)) : null);

/** Cambia propiedades de una capa en el instante actual (con fotograma automático si la propiedad está animada). */
export function setProps(layerId: string, entries: [PropId, number | string][], label: string, live = false) {
  const app = useApp.getState(); const t = useMotion.getState().t;
  const fn = (d: StudioDocument) => entries.reduce((acc, [p, v]) => setPropValue(acc, null, layerId, p, v, t), d);
  if (live) app.preview(fn); else app.commit(label, fn);
}

export function togglePlay() {
  const m = useMotion.getState(); const doc = useApp.getState().doc; const c = compOf(doc);
  if (!c) return;
  if (!m.playing && m.t >= c.duration - 0.5 / c.fps) m.setT(0);
  m.setPlaying(!m.playing);
}

export function stepFrames(n: number) {
  const m = useMotion.getState(); const c = compOf(useApp.getState().doc); if (!c) return;
  m.setPlaying(false);
  m.setT(Math.min(c.duration, Math.max(0, Math.round(m.t * c.fps) / c.fps + n / c.fps)));
}
