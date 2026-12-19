import { FILTERS, clearGuides } from "@estudio/document";
import { useApp } from "../store";
import { addAdjustLayer, addMask, applyLayerMask, deleteMask, invertLayerMask, toggleClip, toggleMask } from "../maskOps";
import { rasterizeActive, useFilterDialog } from "../filterOps";
import { flipActive, rotateActive90, upscaleImage, usePhotoDialog } from "../photoOps";
import { linkSmartToFile, syncLinks, unlinkSmart } from "../linkOps";
import { convertToSmart, releaseSmart, replaceSmartContent } from "../smartOps";
import { setDocColorMode } from "../colorMode";
import { loadIccFromPicker, useIcc } from "../icc";
import { copySelection, pasteClip } from "../clipboardOps";
import { invertSelection } from "../selectionOps";
import { beginTransform } from "../transformOps";
import type { MenuDef } from "./types";

/** Menús de Foto (Capa, Filtro, Seleccionar, Editar, Imagen). Lee el estado al momento: se recalcula cuando cambia. */
export function photoMenus(): MenuDef[] {
  const s = useApp.getState(); const doc = s.doc; if (!doc) return [];
  const lay = doc.layers.find((x) => x.id === s.activeLayerId);
  const cmykDoc = doc.colorMode === "cmyk"; const grid = s.gridSize > 0; const iccName = useIcc.getState().profile?.name ?? null;
  return [
    { id: "layer", label: "Capa", icon: "list", items: [
      { label: "Convertir en objeto inteligente", run: convertToSmart, testid: "layer-smart", disabled: !lay || lay.kind !== "raster" || !lay.assetId || !!lay.smart },
      { label: "Vincular a archivo… (escritorio)", run: () => void linkSmartToFile(), testid: "layer-smart-link", disabled: !lay || lay.kind !== "raster" || !lay.assetId || !!lay.adjustsBelow },
      { label: "Actualizar vínculos", run: () => void syncLinks(true), testid: "layer-smart-sync", disabled: !doc.layers.some((x) => x.kind === "raster" && x.link) },
      { label: "Desvincular (dejar incrustado)", run: unlinkSmart, testid: "layer-smart-unlink", disabled: !(lay?.kind === "raster" && lay.link) },
      { label: "Reemplazar contenido…", run: () => void replaceSmartContent(), testid: "layer-smart-replace", disabled: !(lay?.kind === "raster" && lay.smart) },
      { label: "Rasterizar objeto inteligente", run: releaseSmart, testid: "layer-smart-release", disabled: !(lay?.kind === "raster" && lay.smart) },
      { label: "Nueva capa de ajuste", run: () => addAdjustLayer(), testid: "layer-new-adjust" },
      { label: "Añadir máscara (mostrar todo)", run: () => addMask("reveal"), testid: "mask-add-reveal", disabled: !lay || !!lay.mask },
      { label: "Añadir máscara (ocultar todo)", run: () => addMask("hide"), testid: "mask-add-hide", disabled: !lay || !!lay.mask },
      { label: "Máscara desde la selección", run: () => addMask("selection"), testid: "mask-add-sel", disabled: !lay || !!lay.mask },
      { label: lay?.mask?.enabled === false ? "Activar máscara" : "Desactivar máscara", run: toggleMask, testid: "mask-toggle", disabled: !lay?.mask },
      { label: "Invertir máscara", run: invertLayerMask, testid: "mask-invert", disabled: !lay?.mask },
      { label: "Aplicar máscara", run: applyLayerMask, testid: "mask-apply", disabled: !lay?.mask },
      { label: "Eliminar máscara", run: deleteMask, testid: "mask-delete", disabled: !lay?.mask },
      { label: lay?.clip ? "Liberar recorte" : "Recortar a la capa inferior", run: toggleClip, testid: "clip-toggle", disabled: !lay, keys: "mod+alt+g" },
      { label: "Vectorizar capa…", run: () => usePhotoDialog.getState().open("vectorize"), testid: "layer-vectorize", disabled: !lay || lay.kind !== "raster" },
      { label: "Rasterizar capa (texto, forma, trazado, giro)", run: rasterizeActive, testid: "layer-rasterize", disabled: !lay || (lay.kind === "raster" && !lay.rotation) },
    ] },
    { id: "filter", label: "Filtro", icon: "sparkle", items: FILTERS.map((f) => ({ label: f.label + (f.params.length ? "…" : ""), run: () => useFilterDialog.getState().open(f.id), testid: "filter-" + f.id })) },
    { id: "select", label: "Seleccionar", icon: "marquee", items: [
      { label: "Todo", run: () => useApp.getState().setSelection({ x: 0, y: 0, width: doc.width, height: doc.height }), testid: "sel-all", keys: "mod+a" },
      { label: "Deseleccionar", run: () => useApp.getState().setSelection(null), testid: "sel-none", keys: "mod+d" },
      { label: "Invertir selección", run: () => invertSelection(), testid: "sel-invert" },
      { label: "Ampliar…", run: () => usePhotoDialog.getState().open("selGrow"), testid: "sel-grow" },
      { label: "Contraer…", run: () => usePhotoDialog.getState().open("selShrink"), testid: "sel-shrink" },
      { label: "Suavizar bordes…", run: () => usePhotoDialog.getState().open("selFeather"), testid: "sel-feather" },
    ] },
    { id: "edit", label: "Editar", icon: "pen", items: [
      { label: "Copiar (Ctrl+C)", run: () => copySelection(false), testid: "edit-copy" },
      { label: "Cortar (Ctrl+X)", run: () => copySelection(true), testid: "edit-cut" },
      { label: "Pegar (Ctrl+V)", run: () => { if (!pasteClip()) useApp.getState().toast("No hay nada que pegar.", "error"); }, testid: "edit-paste" },
      { label: s.showRulers ? "Ocultar reglas y guías" : "Mostrar reglas y guías (con imán)", run: () => useApp.getState().setShowRulers(!useApp.getState().showRulers), testid: "edit-rulers", keys: "mod+r" },
      { label: grid ? "Ocultar cuadrícula" : "Mostrar cuadrícula (50 px, con imán)", run: () => useApp.getState().setGridSize(grid ? 0 : 50), testid: "edit-grid" },
      { label: "Cuadrícula de 10 px", run: () => useApp.getState().setGridSize(10), testid: "edit-grid-10" },
      { label: s.snapEdges ? "Desactivar imán al borde del lienzo" : "Activar imán al borde del lienzo", run: () => useApp.getState().setSnapEdges(!useApp.getState().snapEdges), testid: "edit-snap-edges" },
      { label: "Cuadrícula de 100 px", run: () => useApp.getState().setGridSize(100), testid: "edit-grid-100" },
      { label: cmykDoc ? "Documento en modo RGB" : "Documento en modo CMYK", run: () => setDocColorMode(cmykDoc ? "rgb" : "cmyk"), testid: "edit-colormode" },
      { label: s.proofCmyk ? "Ocultar prueba de color CMYK" : (iccName ? `Prueba de color CMYK (perfil ${iccName})` : "Prueba de color CMYK (vista aproximada)"), run: () => useApp.getState().setProofCmyk(!useApp.getState().proofCmyk), testid: "edit-proof" },
      { label: iccName ? `Perfil CMYK: ${iccName} (cambiar…)` : "Cargar perfil CMYK (.icc)…", run: () => void loadIccFromPicker(), testid: "edit-icc-load" },
      { label: "Quitar perfil CMYK (volver a la aproximación)", run: () => useIcc.getState().clear(), testid: "edit-icc-clear", disabled: !iccName },
      { label: "Borrar todas las guías", run: () => useApp.getState().commit("Borrar guías", (d) => clearGuides(d)), testid: "edit-clear-guides", disabled: !doc.guides?.length },
    ] },
    { id: "image", label: "Imagen", icon: "image", items: [
      { label: "Voltear capa horizontal", run: () => flipActive("h"), testid: "img-flip-h" },
      { label: "Voltear capa vertical", run: () => flipActive("v"), testid: "img-flip-v" },
      { label: "Girar capa 90° a la derecha", run: () => rotateActive90(1), testid: "img-rot-cw" },
      { label: "Girar capa 90° a la izquierda", run: () => rotateActive90(-1), testid: "img-rot-ccw" },
      { label: "Transformación libre", run: () => beginTransform(), testid: "img-free-transform", keys: "mod+t" },
      { label: "Transformar capa (números)…", run: () => usePhotoDialog.getState().open("transform"), testid: "img-transform" },
      { label: "Tamaño de imagen…", run: () => usePhotoDialog.getState().open("imageSize"), testid: "img-size", keys: "mod+alt+i" },
      { label: "Escalar imagen ×2 (con nitidez)", run: () => upscaleImage(2), testid: "img-up2" },
      { label: "Escalar imagen ×4 (con nitidez)", run: () => upscaleImage(4), testid: "img-up4" },
      { label: "Tamaño de lienzo…", run: () => usePhotoDialog.getState().open("canvasSize"), testid: "img-canvas", keys: "mod+alt+c" },
    ] },
  ];
}
