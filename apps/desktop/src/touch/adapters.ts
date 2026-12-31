import { useApp } from "../store";
import { useUi } from "../uiStore";
import { MAX_ZOOM, MIN_ZOOM, type NavAdapter } from "./touchNav";
import type { GestureOpts } from "./gestures";
import { openCtxAt } from "./ctxMenu";
import { isRaster } from "../workspaces";

const tap = (n: number) => { const s = useApp.getState(); if (n === 2) s.undo(); else if (n === 3) s.redo(); };

/** Foto y Vector (y los demás espacios con vista en `wsUi`). */
export const appViewAdapter: NavAdapter = {
  get: () => { const s = useApp.getState(); const v = s.wsUi[s.workspace].view; const rotates = isRaster(s.workspace) || s.workspace === "vector"; return { zoom: v.zoom, panX: v.panX, panY: v.panY, ...(rotates ? { rot: v.rot ?? 0 } : {}) }; },
  set: (v) => useApp.getState().setView({ ...v, fitted: false }),
  limits: [MIN_ZOOM, MAX_ZOOM],
  onTap: tap,
};

/** UI/Web: la vista vive en su propio almacén, con zoom 0,05–8. */
export const uiViewAdapter: NavAdapter = {
  get: () => { const u = useUi.getState(); return { zoom: u.zoom, panX: u.panX, panY: u.panY }; },
  set: (v) => useUi.getState().setView(v),
  limits: [0.05, 8],
  onTap: tap,
};

/** Gestos de un dedo por espacio: el toque selecciona solo con la herramienta de selección, el doble toque edita y la pulsación larga abre el menú. */
const longMenu = (x: number, y: number) => openCtxAt(x, y);
export const photoGestures: GestureOpts = { through: () => { const s = useApp.getState(); return s.wsUi[s.workspace].tool === "move"; }, onLong: longMenu };
export const vectorGestures: GestureOpts = { through: () => ["move", "direct", "width"].includes(useApp.getState().wsUi.vector.tool), onLong: longMenu };
export const uiGestures: GestureOpts = { through: () => useUi.getState().tool === "move", onLong: longMenu };
/** Revelado: el doble toque ajusta la vista (dblclick del lienzo); sin menú. */
export const revealGestures: GestureOpts = {};
