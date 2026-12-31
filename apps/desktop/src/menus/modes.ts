import { exportUiRive } from "../rive/uiExport";
import { cutOnBeats, setReelFormat, zoomClip } from "../video/reelActions";
import type { WorkspaceId } from "../workspaces";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { useUi } from "../uiStore";
import { useVideo, transport, freezeAtPlayhead, splitAtPlayhead, duplicateSelected, deleteSelected, markRange, clearRange, toggleMarker } from "../video/videoStore";
import { compOf, stepFrames, togglePlay, useMotion } from "../motion/motionStore";
import { deleteKeyframes } from "@estudio/document";
import * as V from "../vectorActions";
import { pickFiles } from "../platform";
import * as U from "../uiActions";
import { usePhotoDialog } from "../photoOps";
import { appActions } from "../search/appActions";
import { photoMenus } from "./photo";
import { viewMenuFor } from "./view";
import { exportProfile, importPosts, moveSelectedPost, openProfile, removeSelectedPost } from "../content/profileActions";
import { exportIcs, exportPackage, openCalendar, unscheduleSelected } from "../content/calendarActions";
import { duplicateCurrentSlide, goToSlide, moveCurrentSlide, openPreview, removeCurrentSlide } from "../content/carouselActions";
import type { MenuDef, MenuItemDef } from "./types";
import { usePsdExport } from "../components/PsdDialog";

const vecSel = () => useVector.getState().sel.length === 0;
const exportMenu = (formats: ("png" | "jpg" | "tiff" | "pdf")[]): MenuDef => ({
  id: "export", label: "Exportar", icon: "download",
  items: [
    ...formats.map((f) => ({ label: { png: "PNG (con transparencia)", jpg: "JPG (más ligero)", tiff: "TIFF CMYK (imprenta)", pdf: "PDF CMYK / PDF/X-4 (imprenta)" }[f], run: () => appActions().exportAs(f) })),
    { label: "Para web: WebP, calidad y escala…", run: () => usePhotoDialog.getState().open("exportWeb") },
    { label: "PSD (Photoshop, con capas)…", run: () => usePsdExport.getState().show(true) },
  ],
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
      it("Unir formas", () => V.booleanOp("union")), it("Restar formas", () => V.booleanOp("subtract")), it("Intersectar formas", () => V.booleanOp("intersect")), it("Excluir (quitar el cruce)", () => V.booleanOp("exclude")), "sep",
      it("Mezclar formas (5 pasos)", () => V.blendSelection(5)),
    ] },
    { id: "path", label: "Trazado", icon: "pen", items: [
      it("Convertir texto en trazado", () => void V.textSelectionToPaths()), "sep",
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
    { id: "file", label: "Archivo", icon: "download", items: [{ label: "Importar SVG…", run: () => void (async () => { const f = await pickFiles(".svg,image/svg+xml"); if (f[0]) await V.importSvgFile(f[0]); })() }, { label: "Exportar SVG…", run: () => void V.exportSvgFile() }, { label: "Exportar PDF vectorial…", run: () => void V.exportPdfFile() }, { label: "Importar EPS…", run: () => void (async () => { const f = await pickFiles(".eps,application/postscript"); if (f[0]) await V.importEpsFile(f[0]); })() }, { label: "Exportar EPS…", run: () => void V.exportEpsFile() }, ...exportMenu(["png", "jpg"]).items] },
  ];
}

function videoMenus(): MenuDef[] {
  const v = () => useVideo.getState();
  return [
    { id: "clip", label: "Clip", icon: "scissors", items: [
      { label: "Cortar en el cabezal", keys: "s", run: splitAtPlayhead }, { label: "Duplicar", keys: "mod+d", run: duplicateSelected }, { label: "Congelar fotograma (2 s)", keys: "f", run: () => void freezeAtPlayhead() },
      { label: "Borrar", keys: "del", run: () => deleteSelected(false) }, { label: "Borrar y cerrar el hueco", keys: "shift+del", run: () => deleteSelected(true) }, "sep",
      { label: "Poner o quitar marcador", keys: "m", run: toggleMarker },
      { label: "Marcar entrada", keys: "i", run: () => markRange("in") }, { label: "Marcar salida", keys: "o", run: () => markRange("out") }, { label: "Quitar rango", keys: "alt+x", run: clearRange },
    ] },
    { id: "reel", label: "Reel", icon: "phone", items: [
      { label: "Lienzo vertical 9:16", run: setReelFormat }, { label: "Punch-in en el cabezal", keys: "p", run: () => zoomClip("golpe") },
      { label: "Cortar video en los golpes", keys: "b", run: () => cutOnBeats(1) }, { label: "Stickers", run: () => v().set({ panel: "stickers" }) },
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
    { id: "proto", label: "Prototipo", icon: "play", items: [{ label: "Reproducir el prototipo", keys: "mod+enter", run: () => useUi.getState().setPlaying(true) }] },
    { id: "file", label: "Archivo", icon: "download", items: [
      { label: "Exportar marco como PNG", run: () => void U.exportSelectedFrame("png") }, { label: "Exportar marco como JPG", run: () => void U.exportSelectedFrame("jpg") }, { label: "Exportar marco como SVG", run: () => void U.exportSelectedFrame("svg") },
      { label: "Exportar prototipo a Rive", run: () => void exportUiRive() },
    ] },
  ];
}

/** Menús del modo activo (los que cambian al pasar de Foto a Video, etc.). */
const carouselMenu = (): MenuDef => ({ id: "carousel", label: "Carrusel", icon: "post", items: [
  { label: "Vista previa", keys: "p", run: openPreview },
  { label: "Lámina anterior", keys: "left", run: () => goToSlide(-1) }, { label: "Lámina siguiente", keys: "right", run: () => goToSlide(1) }, "sep",
  { label: "Mover lámina antes", keys: "alt+left", run: () => moveCurrentSlide(-1) }, { label: "Mover lámina después", keys: "alt+right", run: () => moveCurrentSlide(1) },
  { label: "Duplicar lámina", keys: "mod+j", run: duplicateCurrentSlide }, { label: "Quitar lámina", run: removeCurrentSlide },
] });

const profileMenu = (): MenuDef => ({ id: "profile", label: "Perfil", icon: "layout", items: [
  { label: "Ver el perfil", run: openProfile },
  { label: "Importar publicaciones…", run: () => void importPosts("foto") }, { label: "Importar portada de reel…", run: () => void importPosts("reel") }, "sep",
  { label: "Mover publicación antes", keys: "alt+left", run: () => moveSelectedPost(-1) }, { label: "Mover publicación después", keys: "alt+right", run: () => moveSelectedPost(1) },
  { label: "Quitar de la cuadrícula", keys: "del", run: removeSelectedPost }, "sep",
  { label: "Exportar cuadrícula (PNG)", run: () => void exportProfile() },
] });

const calendarMenu = (): MenuDef => ({ id: "calendar", label: "Calendario", icon: "calendar", items: [
  { label: "Ver el mes", run: () => openCalendar("mes") }, { label: "Ver la cola", run: () => openCalendar("cola") }, "sep",
  { label: "Exportar paquete para publicar", run: () => void exportPackage() }, { label: "Exportar fechas (.ics)", run: () => void exportIcs() },
  { label: "Quitar la fecha", run: unscheduleSelected },
] });

export function modeMenus(ws: WorkspaceId): MenuDef[] {
  const view = viewMenuFor(ws);
  const own = ((): MenuDef[] => {
    switch (ws) {
      case "foto": case "dibujo": return photoMenus();
      case "vector": return vectorMenus();
      case "video": return videoMenus();
      case "motion": return motionMenus();
      case "ui": return uiMenus();
      case "revelado": return [exportMenu(["png", "jpg", "tiff", "pdf"])];
      case "contenido": return [carouselMenu(), profileMenu(), calendarMenu(), exportMenu(["png", "jpg"])];
      default: return [exportMenu(["png", "jpg"])];
    }
  })();
  // Vista va antes de los menús de exportación/archivo, que cierran la barra.
  const last = own[own.length - 1]; const closing = last && (last.id === "file" || last.id === "export");
  return closing ? [...own.slice(0, -1), view, last] : [...own, view];
}
