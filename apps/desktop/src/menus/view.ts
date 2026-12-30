import { usePrefs } from "../prefsStore";
import { clearGuides } from "@estudio/document";
import type { WorkspaceId } from "../workspaces";
import { useApp } from "../store";
import { useUi } from "../uiStore";
import { useVideo } from "../video/videoStore";
import { useChrome } from "../chrome/chromeStore";
import { toggleGuidesHidden, toggleGuidesLocked, useGuides } from "../guideStore";
import { isRightPanelOpen, toggleRightPanel } from "../chrome/panel";
import { viewCommand } from "../viewBus";
import type { MenuDef, MenuItemDef } from "./types";
import { isRaster } from "../workspaces";

const zoomItems = (): MenuItemDef[] => [
  { label: "Acercar", keys: "mod+=", run: () => viewCommand("in") },
  { label: "Alejar", keys: "mod+-", run: () => viewCommand("out") },
  { label: "Ajustar a la pantalla", keys: "mod+0", run: () => viewCommand("fit") },
  { label: "Tamaño real (100 %)", keys: "mod+1", run: () => viewCommand("actual") },
];

const screenItems = (): MenuItemDef[] => {
  return [
    { label: isRightPanelOpen() ? "Ocultar panel derecho" : "Mostrar panel derecho", keys: "mod+.", run: toggleRightPanel },
    { label: "Modo enfoque (pantalla limpia)", keys: "mod+\\", run: () => useChrome.getState().setFocus(true) },
  ];
};

/** Menú Vista de cada modo: zoom, reglas, guías, cuadrícula y modos de pantalla. */
export function viewMenuFor(ws: WorkspaceId): MenuDef {
  const s = useApp.getState(); const doc = s.doc;
  const items: MenuItemDef[] = [];
  const g = useGuides.getState();
  const snapItem = (): MenuItemDef => ({ label: useApp.getState().snapEdges ? "Desactivar guías automáticas (imán)" : "Activar guías automáticas (imán)", run: () => useApp.getState().setSnapEdges(!useApp.getState().snapEdges), testid: "edit-snap-edges", keys: "mod+shift+;" });
  const guideItems = (): MenuItemDef[] => [
    { label: s.showRulers ? "Ocultar reglas y guías" : "Mostrar reglas y guías (con imán)", run: () => useApp.getState().setShowRulers(!useApp.getState().showRulers), testid: "view-rulers", keys: "mod+r" },
    { label: g.hidden ? "Mostrar guías" : "Ocultar guías", run: toggleGuidesHidden, testid: "view-guides-hide", keys: "mod+;" },
    { label: g.locked ? "Desbloquear guías" : "Bloquear guías", run: toggleGuidesLocked, testid: "view-guides-lock", keys: "mod+alt+;" },
    { label: "Borrar todas las guías", run: () => useApp.getState().commit("Borrar guías", (d) => clearGuides(d)), testid: "view-guides-clear", disabled: !doc?.guides?.length },
  ];
  if (isRaster(ws)) {
    const grid = s.gridSize > 0;
    items.push(...zoomItems(), "sep",
      { label: s.showRulers ? "Ocultar reglas y guías" : "Mostrar reglas y guías (con imán)", run: () => useApp.getState().setShowRulers(!useApp.getState().showRulers), testid: "edit-rulers", keys: "mod+r" },
      { label: grid ? "Ocultar cuadrícula" : `Mostrar cuadrícula (${usePrefs.getState().gridStep} px, con imán)`, run: () => useApp.getState().setGridSize(grid ? 0 : usePrefs.getState().gridStep), testid: "edit-grid", keys: "mod+'" },
      { label: "Cuadrícula de 10 px", run: () => useApp.getState().setGridSize(10), testid: "edit-grid-10" },
      { label: "Cuadrícula de 100 px", run: () => useApp.getState().setGridSize(100), testid: "edit-grid-100" },
      snapItem(),
      { label: "Borrar todas las guías", run: () => useApp.getState().commit("Borrar guías", (d) => clearGuides(d)), testid: "edit-clear-guides", disabled: !doc?.guides?.length },
      { label: g.hidden ? "Mostrar guías" : "Ocultar guías", run: toggleGuidesHidden, testid: "view-guides-hide", keys: "mod+;" },
      { label: g.locked ? "Desbloquear guías" : "Bloquear guías", run: toggleGuidesLocked, testid: "view-guides-lock", keys: "mod+alt+;" }, "sep");
  } else if (ws === "vector" || ws === "revelado") {
    items.push(...zoomItems(), "sep", ...(ws === "vector" ? [...guideItems(), snapItem(), "sep" as const] : []));
  } else if (ws === "ui") {
    const grids = useUi.getState().showGrids;
    items.push(...zoomItems(), "sep", ...guideItems(), snapItem(), "sep", { label: grids ? "Ocultar cuadrículas de layout" : "Mostrar cuadrículas de layout", run: () => useUi.getState().setShowGrids(!useUi.getState().showGrids) }, "sep");
  } else if (ws === "motion" || ws === "contenido") {
    items.push(snapItem(), "sep");
  } else if (ws === "video") {
    const v = () => useVideo.getState();
    items.push(
      { label: "Acercar la línea de tiempo", keys: "=", run: () => v().set({ pps: Math.min(400, Math.round(v().pps * 1.25)) }) },
      { label: "Alejar la línea de tiempo", keys: "-", run: () => v().set({ pps: Math.max(10, Math.round(v().pps / 1.25)) }) }, "sep");
  }
  items.push(...screenItems());
  return { id: "view", label: "Vista", icon: "fit", items };
}
