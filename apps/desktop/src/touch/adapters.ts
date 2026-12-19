import { useApp } from "../store";
import { useUi } from "../uiStore";
import type { NavAdapter } from "./touchNav";

const tap = (n: number) => { const s = useApp.getState(); if (n === 2) s.undo(); else if (n === 3) s.redo(); };

/** Foto y Vector (y los demás espacios con vista en `wsUi`). */
export const appViewAdapter: NavAdapter = {
  get: () => { const s = useApp.getState(); const v = s.wsUi[s.workspace].view; return { zoom: v.zoom, panX: v.panX, panY: v.panY }; },
  set: (v) => useApp.getState().setView({ ...v, fitted: false }),
  onTap: tap,
};

/** UI/Web: la vista vive en su propio almacén, con zoom 0,05–8. */
export const uiViewAdapter: NavAdapter = {
  get: () => { const u = useUi.getState(); return { zoom: u.zoom, panX: u.panX, panY: u.panY }; },
  set: (v) => useUi.getState().setView({ ...v, zoom: Math.min(8, Math.max(0.05, v.zoom)) }),
  onTap: tap,
};
