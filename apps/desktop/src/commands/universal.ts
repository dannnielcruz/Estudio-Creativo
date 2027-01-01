/**
 * Órdenes universales: las mismas teclas (y botones de tablet) hacen lo mismo en todos los modos donde tienen
 * sentido (ADR 0069). Cada modo solo dice cómo se hace; la tabla de teclas vive en `shortcuts/defs.ts`.
 */
import { create } from "zustand";
import { isRaster, type WorkspaceId } from "../workspaces";
import { useApp } from "../store";
import { useUi } from "../uiStore";
import * as ui from "../uiActions";
import * as vec from "../vectorActions";
import { useVector } from "../vectorStore";
import { removeWidthPoint } from "../widthTool";
import { useVideo } from "../video/videoStore";
import { duplicateSelected } from "../video/videoStore";
import { useMotion } from "../motion/motionStore";
import { motionCopy, motionPaste, motionRemove, hasMotionClip } from "./motionCommands";
import { hasClipBoard, videoCopy, videoCut, videoPaste } from "./videoCommands";
import { getVideo } from "@estudio/document";
import { copySelection, hasClip, pasteClip } from "../clipboardOps";
import { clearSelection } from "../components/OptionsBar";
import { groupSelectedLayers, ungroupSelectedLayers } from "../groupOps";
import * as layers from "./layerCommands";
import { copyLayers, hasLayerClip, pasteLayers } from "./layerClipboard";
import { hasUiClip, uiChosen, uiCopy, uiOpacity, uiPaste, uiSelectAll, uiToggleFlag } from "./uiCommands";

export type Order = 1 | -1 | "top" | "bottom";

export interface Commands {
  selectAll?(): void;
  selectAllLayers?(): void;
  deselect?(): void;
  copy?(): boolean;
  cut?(): void;
  paste?(): void;
  duplicate?(): void;
  remove?(): void;
  group?(): void;
  ungroup?(): void;
  order?(dir: Order): void;
  nudge?(dx: number, dy: number): void;
  lock?(): void;
  hide?(): void;
  opacity?(o: number): void;
}

const app = () => useApp.getState();

/** Para que la barra de la tablet muestre «Pegar» en cuanto hay algo copiado. */
export const useClipTick = create<{ tick: number }>(() => ({ tick: 0 }));

/** La herramienta activa del lienzo de píxeles (Foto o Dibujo). */
const rasterTool = () => app().wsUi[app().workspace].tool;

/** Foto y Dibujo: con píxeles seleccionados (marco, lazo, varita) se copian o borran píxeles; sin ellos, las capas elegidas. */
function photoCopy(): boolean {
  const st = app(); const ids = layers.chosenIds();
  const l = st.doc?.layers.find((x) => x.id === st.activeLayerId);
  if (st.selection && l?.kind === "raster") return copySelection(false);
  return copyLayers(ids);
}

const foto: Commands = {
  selectAll: () => { const d = app().doc; if (d) app().setSelection({ x: 0, y: 0, width: d.width, height: d.height }); },
  selectAllLayers: layers.selectAllLayers,
  deselect: () => app().setSelection(null),
  copy: photoCopy,
  cut: () => {
    const st = app(); const l = st.doc?.layers.find((x) => x.id === st.activeLayerId);
    if (st.selection && l?.kind === "raster") { copySelection(true); return; }
    const ids = layers.chosenIds();
    if (copyLayers(ids)) layers.deleteLayers(ids);
  },
  // En escritorio ⌘V llega como evento "paste" (trae la imagen del sistema); esto lo usa el botón de la tablet.
  paste: () => { if (hasLayerClip()) void pasteLayers(); else if (hasClip()) pasteClip(); },
  duplicate: () => { layers.duplicateLayers(); },
  remove: () => {
    const st = app();
    if (st.selection && st.activeLayerId) clearSelection(st.commit, st.selection, st.activeLayerId);
    else layers.deleteLayers();
  },
  group: groupSelectedLayers,
  ungroup: ungroupSelectedLayers,
  order: layers.reorderLayers,
  nudge: (dx, dy) => { if (rasterTool() === "move") layers.nudgeLayers(dx, dy); },
  lock: () => layers.toggleFlag("locked"),
  hide: () => layers.toggleFlag("visible"),
  opacity: (o) => { if (rasterTool() === "move") layers.setLayersOpacity(o); },
};

const vector: Commands = {
  selectAll: layers.selectAllLayers,
  selectAllLayers: layers.selectAllLayers,
  deselect: () => { useVector.getState().setNodes([]); vec.selectIds([]); },
  copy: () => copyLayers(layers.chosenIds()),
  cut: () => { if (copyLayers(layers.chosenIds())) vec.deleteSelection(); },
  paste: () => { void pasteLayers(); },
  duplicate: () => vec.duplicateSelection(),
  remove: () => { if (!removeWidthPoint()) vec.deleteSelection(); },
  group: () => vec.groupSelection(),
  ungroup: () => vec.ungroupSelection(),
  order: (dir) => vec.reorderSelection(dir),
  nudge: (dx, dy) => vec.nudge(dx, dy),
  lock: () => layers.toggleFlag("locked"),
  hide: () => layers.toggleFlag("visible"),
  opacity: layers.setLayersOpacity,
};

const ORDER: Record<string, "front" | "back" | "forward" | "backward"> = { "1": "forward", "-1": "backward", top: "front", bottom: "back" };
const uiCommands: Commands = {
  selectAll: uiSelectAll,
  selectAllLayers: uiSelectAll,
  deselect: () => useUi.getState().setSel([]),
  copy: uiCopy,
  cut: () => { if (uiCopy()) ui.deleteSelection(); },
  paste: () => { uiPaste(); },
  duplicate: () => ui.duplicateSelection(),
  remove: () => ui.deleteSelection(),
  group: () => ui.groupSelection(),
  ungroup: () => ui.ungroupSelection(),
  order: (dir) => ui.reorder(ORDER[String(dir)]),
  nudge: (dx, dy) => {
    const u = useUi.getState(); if (u.mode !== "design" || !uiChosen().length) return;
    ui.commitUi("Mover", (d) => u.sel.reduce((a, id) => { const n = a.nodes[id]; if (!n || (n.parentId && a.nodes[n.parentId]?.layout)) return a; return { ...a, nodes: { ...a.nodes, [id]: { ...n, x: n.x + dx, y: n.y + dy } } }; }, d));
  },
  lock: () => uiToggleFlag("locked"),
  hide: () => uiToggleFlag("visible"),
  opacity: uiOpacity,
};

const video: Commands = {
  selectAll: () => { const d = app().doc; if (d) useVideo.setState({ selected: getVideo(d).tracks.flatMap((t) => t.clips.map((c) => c.id)) }); },
  deselect: () => useVideo.setState({ selected: [] }),
  duplicate: duplicateSelected,
  copy: videoCopy,
  cut: videoCut,
  paste: () => { videoPaste(); },
};

const motion: Commands = {
  deselect: () => useMotion.getState().setSelKeys([]),
  copy: motionCopy,
  cut: () => { if (motionCopy()) motionRemove(); },
  paste: motionPaste,
  duplicate: () => { layers.duplicateLayers(); },
  remove: motionRemove,
};

const revelado: Commands = { duplicate: () => app().duplicateActive() };

export const COMMANDS: Partial<Record<WorkspaceId, Commands>> = { foto, dibujo: foto, vector, ui: uiCommands, video, motion, revelado };

export const hasPaste = (ws: WorkspaceId): boolean => {
  if (ws === "ui") return hasUiClip();
  if (ws === "video") return hasClipBoard();
  if (ws === "motion") return hasMotionClip();
  if (ws === "vector") return hasLayerClip();
  return isRaster(ws) && (hasLayerClip() || hasClip());
};

/** Ejecuta una orden en el modo que esté abierto. */
export function run<K extends keyof Commands>(name: K, ...args: Parameters<NonNullable<Commands[K]>>) {
  const st = app();
  // Con el reproductor de prototipo abierto o escribiendo sobre el lienzo, el teclado no es para los objetos.
  if (st.workspace === "ui" && (useUi.getState().playing || useUi.getState().editing)) return;
  const fn = COMMANDS[st.workspace]?.[name] as ((...a: unknown[]) => unknown) | undefined;
  fn?.(...args);
  if (name === "copy" || name === "cut") useClipTick.setState((c) => ({ tick: c.tick + 1 }));
}
