import type { WorkspaceId } from "../workspaces";
import { useApp } from "../store";
import { useChrome } from "../chrome/chromeStore";
import { useVector } from "../vectorStore";
import { useUi } from "../uiStore";
import { useVideo, transport, splitAtPlayhead, duplicateSelected, deleteSelected, toggleMarker } from "../video/videoStore";
import { compOf, stepFrames, togglePlay, useMotion } from "../motion/motionStore";
import { deleteKeyframes } from "@estudio/document";
import * as V from "../vectorActions";
import * as U from "../uiActions";
import { appActions } from "../search/appActions";
import { usePalette } from "../search/paletteStore";
import { useShortcuts } from "../shortcuts/dialogStore";
import { photoMenus } from "./photo";
import type { MenuDef, MenuItemDef } from "./types";

const vecSel = () => useVector.getState().sel.length === 0;
const exportMenu = (formats: ("png" | "jpg" | "tiff" | "pdf")[]): MenuDef => ({
  id: "export", label: "Exportar", icon: "download",
  items: formats.map((f) => ({ label: { png: "PNG (con transparencia)", jpg: "JPG (más ligero)", tiff: "TIFF CMYK (imprenta)", pdf: "PDF CMYK / PDF/X-4 (imprenta)" }[f], run: () => appActions().exportAs(f) })),
});

function vectorMenus(): MenuDef[] {
  const none = vecSel();
  const it = (label: string, run: () => void, keys?: string): MenuItemDef => ({ label, run, keys, disabled: none });
  return [
    { id: "object", label: "Objeto", icon: "group", items: [
      it("Agrupar", V.groupSelection, "mod+g"), it("Desagrupar", V.ungroupSelection, "mod+shift+g"), it("Duplicar", V.duplicateSelection, "mod+j"), "sep",
      it("Traer al frente", () => V.reorderSelection("top"), "mod+shift+]"), it("Subir un nivel", () => V.reorderSelection(1), "mod+]"),
      it("Bajar un nivel", () => V.reorderSelection(-1), "mod+["), it("Enviar al fondo", () => V.reorderSelection("bottom"), "mod+shift+["), "sep",
      it("Girar 90° a la derecha", () => V.rotateSelection(90)), it("Voltear horizontal", () => V.flipSelection("h")), it("Voltear vertical", () => V.flipSelection("v")), "sep",
      it("Unir formas", () => V.booleanOp("union")), it("Restar formas", () => V.booleanOp("subtract")), it("Intersectar formas", () => V.booleanOp("intersect")), it("Excluir (quitar el cruce)", () => V.booleanOp("exclude")),
    ] },
    { id: "path", label: "Trazado", icon: "pen", items: [
      it("Contorno de trazo", V.outlineStrokeSelection), it("Desplazar trazado (+10)", () => V.offsetSelection(10)), it("Simplificar trazado", () => V.simplifySelection(2)), it("Cortar trazado en los nodos", V.cutSelectedNodes),
    ] },
    { id: "align", label: "Alinear", icon: "alignLeft", items: [
      it("Izquierda", () => V.alignSelection("left")), it("Centro horizontal", () => V.alignSelection("centerX")), it("Derecha", () => V.alignSelection("right")),
      it("Arriba", () => V.alignSelection("top")), it("Centro vertical", () => V.alignSelection("centerY")), it("Abajo", () => V.alignSelection("bottom")), "sep",
      it("Distribuir horizontal", () => V.distributeSelection("horizontal")), it("Distribuir vertical", () => V.distributeSelection("vertical")),
    ] },
    { id: "select", label: "Seleccionar", icon: "select", items: [
      { label: "Todo", keys: "mod+a", run: () => { const d = useApp.getState().doc; if (d) V.selectIds(d.layers.filter((l) => l.visible && !l.locked).map((l) => l.id)); } },
      { label: "Deseleccionar", keys: "mod+shift+a", run: () => V.selectIds([]) },
    ] },
    { id: "file", label: "Archivo", icon: "download", items: [{ label: "Exportar SVG…", run: () => void V.exportSvgFile() }, ...exportMenu(["png", "jpg"]).items] },
  ];
}

function videoMenus(): MenuDef[] {
  const v = () => useVideo.getState();
  return [
    { id: "clip", label: "Clip", icon: "scissors", items: [
      { label: "Cortar en el cabezal", keys: "s", run: splitAtPlayhead }, { label: "Duplicar", keys: "mod+d", run: duplicateSelected },
      { label: "Borrar", keys: "del", run: () => deleteSelected(false) }, { label: "Borrar y cerrar el hueco", keys: "shift+del", run: () => deleteSelected(true) }, "sep",
      { label: "Poner o quitar marcador", keys: "m", run: toggleMarker },
    ] },
    { id: "play", label: "Reproducción", icon: "play", items: [
      { label: "Reproducir / pausar", keys: "space", run: transport.toggle }, { label: "Atrás (más rápido al repetir)", keys: "j", run: transport.backward },
      { label: "Pausa", keys: "k", run: transport.pause }, { label: "Adelante (más rápido al repetir)", keys: "l", run: transport.forward }, "sep",
      { label: "Fotograma anterior", keys: "left", run: () => transport.step(-1) }, { label: "Fotograma siguiente", keys: "right", run: () => transport.step(1) },
      { label: "Ir al inicio", keys: "home", run: () => transport.goto(0) }, { label: "Ir al final", keys: "end", run: transport.end },
    ] },
    { id: "tools", label: "Herramientas", icon: "razor", items: [
      { label: "Selección", keys: "v", run: () => v().set({ tool: "select" }) }, { label: "Cuchilla", keys: "c", run: () => v().set({ tool: v().tool === "razor" ? "select" : "razor" }) },
      { label: v().snap ? "Desactivar imán" : "Activar imán", keys: "n", run: () => v().set({ snap: !v().snap }) }, "sep",
      { label: "Acercar la línea de tiempo", keys: "=", run: () => v().set({ pps: Math.min(400, Math.round(v().pps * 1.25)) }) },
      { label: "Alejar la línea de tiempo", keys: "-", run: () => v().set({ pps: Math.max(10, Math.round(v().pps / 1.25)) }) },
    ] },
    { id: "file", label: "Archivo", icon: "download", items: [{ label: "Exportar video…", keys: "mod+e", run: () => v().set({ exportOpen: true }) }] },
  ];
}

function motionMenus(): MenuDef[] {
  const m = () => useMotion.getState();
  return [
    { id: "play", label: "Reproducción", icon: "play", items: [
      { label: "Reproducir / pausar", keys: "space", run: togglePlay }, "sep",
      { label: "Fotograma anterior", keys: "left", run: () => stepFrames(-1) }, { label: "Fotograma siguiente", keys: "right", run: () => stepFrames(1) },
      { label: "Retroceder 10 fotogramas", keys: "shift+left", run: () => stepFrames(-10) }, { label: "Avanzar 10 fotogramas", keys: "shift+right", run: () => stepFrames(10) },
      { label: "Ir al inicio", keys: "home", run: () => { m().setPlaying(false); m().setT(0); } },
      { label: "Ir al final", keys: "end", run: () => { const c = compOf(useApp.getState().doc); if (c) { m().setPlaying(false); m().setT(c.duration); } } },
    ] },
    { id: "anim", label: "Animación", icon: "curve", items: [
      { label: "Borrar fotogramas clave seleccionados", keys: "del", disabled: m().selKeys.length === 0, run: () => { const refs = m().selKeys; m().setSelKeys([]); useApp.getState().commit("Borrar fotogramas", (d) => deleteKeyframes(d, null, refs)); } },
    ] },
  ];
}

function uiMenus(): MenuDef[] {
  const none = useUi.getState().sel.length === 0;
  const it = (label: string, run: () => void, keys?: string): MenuItemDef => ({ label, run, keys, disabled: none });
  return [
    { id: "object", label: "Objeto", icon: "group", items: [
      it("Agrupar", U.groupSelection, "mod+g"), it("Desagrupar", U.ungroupSelection, "mod+shift+g"), it("Duplicar", U.duplicateSelection, "mod+d"), it("Borrar", U.deleteSelection, "del"), "sep",
      it("Auto layout", U.toggleAutoLayout, "shift+a"), it("Crear componente", U.createComponentFromSelection, "mod+alt+k"), "sep",
      it("Traer al frente", () => U.reorder("front"), "mod+shift+]"), it("Subir un nivel", () => U.reorder("forward"), "mod+]"),
      it("Bajar un nivel", () => U.reorder("backward"), "mod+["), it("Enviar al fondo", () => U.reorder("back"), "mod+shift+["),
    ] },
    { id: "view", label: "Vista", icon: "fit", items: [
      { label: "Ajustar a la pantalla", keys: "mod+0", run: () => useUi.getState().fit() }, { label: "Reproducir el prototipo", keys: "mod+enter", run: () => useUi.getState().setPlaying(true) },
    ] },
    { id: "file", label: "Archivo", icon: "download", items: [
      { label: "Exportar marco como PNG", run: () => void U.exportSelectedFrame("png") }, { label: "Exportar marco como JPG", run: () => void U.exportSelectedFrame("jpg") }, { label: "Exportar marco como SVG", run: () => void U.exportSelectedFrame("svg") },
    ] },
  ];
}

/** Menús del modo activo (los que cambian al pasar de Foto a Video, etc.). */
export function modeMenus(ws: WorkspaceId): MenuDef[] {
  switch (ws) {
    case "foto": return photoMenus();
    case "vector": return vectorMenus();
    case "video": return videoMenus();
    case "motion": return motionMenus();
    case "ui": return uiMenus();
    case "revelado": return [exportMenu(["png", "jpg", "tiff", "pdf"])];
    default: return [exportMenu(["png", "jpg"])];
  }
}

/** Menú Ver, común a todos los modos (solo en el menú nativo; en la app son los botones de la barra superior). */
export function viewMenu(): MenuDef {
  const c = useChrome.getState();
  return { id: "view-common", label: "Ver", icon: "fit", items: [
    { label: c.panelCollapsed ? "Mostrar panel derecho" : "Ocultar panel derecho", keys: "mod+.", run: () => useChrome.getState().togglePanel() },
    { label: "Modo enfoque", keys: "mod+\\", run: () => useChrome.getState().setFocus(true) }, "sep",
    { label: "Buscar una función…", keys: "mod+f", run: () => usePalette.getState().show() },
    { label: "Atajos de teclado", keys: "mod+/", run: () => useShortcuts.getState().show() },
  ] };
}
