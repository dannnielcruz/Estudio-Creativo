import { saveToLibrary, useLibrary } from "../elementLibrary";
import { useBatch } from "../components/BatchDialog";
import { useMerge } from "../components/MergeDialog";
import { fillFromSurroundings } from "../patchOps";
import { definePattern, fillWithPattern } from "../patterns";
import { toggleQuickMask } from "../quickMask";
import { FILTERS, clearGuides } from "@estudio/document";
import { useApp } from "../store";
import { androidApp } from "../platform";
import { addAdjustLayer, openLevels, addMask, applyLayerMask, deleteMask, invertLayerMask, toggleAlphaLock, toggleClip, toggleMask, toggleReference } from "../maskOps";
import { rasterizeActive, useFilterDialog } from "../filterOps";
import { flipActive, rotateActive90, upscaleImage, usePhotoDialog } from "../photoOps";
import { linkSmartToFile, syncLinks, unlinkSmart } from "../linkOps";
import { convertToSmart, releaseSmart, replaceSmartContent } from "../smartOps";
import { setDocColorMode } from "../colorMode";
import { loadIccFromPicker, useIcc } from "../icc";
import { copySelection, pasteClip } from "../clipboardOps";
import { invertSelection } from "../selectionOps";
import { beginTransform } from "../transformOps";
import { removeBackground, selectSubjectAuto, selectionFromLayer } from "../warpOps";
import { saveSelectionAsChannel, selectColorChannel } from "../channelOps";
import { selectSubjectAi } from "../ai/subjectAi";
import { groupSelectedLayers, ungroupSelectedLayers } from "../groupOps";
import { fillActive, flattenImage, mergeDown, mergeDownBlocker, mergeVisible } from "../layerOps";
import type { MenuDef } from "./types";
import { askColor } from "../color/store";

/** Menús de Foto (Capa, Filtro, Seleccionar, Editar, Imagen). Lee el estado al momento: se recalcula cuando cambia. */
/** El fondo del lienzo ya existe en el documento (`background`); solo faltaba poder cambiarlo después de crear el proyecto. */
function setCanvasBackground(color: string | null) {
  const st = useApp.getState();
  if (!st.doc) return;
  st.commit("Fondo del lienzo", (d) => ({ ...d, background: color }));
}
function pickCanvasBackground() {
  let changed = false;
  askColor({
    label: "Color del fondo del lienzo",
    value: useApp.getState().doc?.background ?? "#ffffff",
    onChange: (c) => { changed = true; useApp.getState().preview((d) => ({ ...d, background: c })); },
    onCommit: () => { if (changed) useApp.getState().endPreview("Fondo del lienzo"); changed = false; },
  });
}

export function photoMenus(): MenuDef[] {
  const s = useApp.getState(); const doc = s.doc; if (!doc) return [];
  const lay = doc.layers.find((x) => x.id === s.activeLayerId);
  const cmykDoc = doc.colorMode === "cmyk"; const iccName = useIcc.getState().profile?.name ?? null;
  return [
    { id: "layer", label: "Capa", icon: "list", items: [
      { label: "Convertir en objeto inteligente", run: convertToSmart, testid: "layer-smart", disabled: !lay || lay.kind !== "raster" || !lay.assetId || !!lay.smart },
      { label: "Vincular a archivo… (escritorio)", run: () => void linkSmartToFile(), testid: "layer-smart-link", disabled: androidApp() || !lay || lay.kind !== "raster" || !lay.assetId || !!lay.adjustsBelow },
      { label: "Actualizar vínculos", run: () => void syncLinks(true), testid: "layer-smart-sync", disabled: !doc.layers.some((x) => x.kind === "raster" && x.link) },
      { label: "Desvincular (dejar incrustado)", run: unlinkSmart, testid: "layer-smart-unlink", disabled: !(lay?.kind === "raster" && lay.link) },
      { label: "Reemplazar contenido…", run: () => void replaceSmartContent(), testid: "layer-smart-replace", disabled: !(lay?.kind === "raster" && lay.smart) },
      { label: "Rasterizar objeto inteligente", run: releaseSmart, testid: "layer-smart-release", disabled: !(lay?.kind === "raster" && lay.smart) },
      { label: "Agrupar capas", run: groupSelectedLayers, testid: "layer-group", keys: "mod+g", disabled: !lay },
      { label: "Desagrupar", run: ungroupSelectedLayers, testid: "layer-ungroup", keys: "mod+shift+g", disabled: !lay?.groupId },
      { label: "Combinar con la capa de abajo", run: () => void mergeDown(), testid: "layer-merge-down", disabled: !!mergeDownBlocker(doc, s.activeLayerId) },
      { label: "Combinar capas visibles", run: () => void mergeVisible(), testid: "layer-merge-visible", disabled: doc.layers.filter((x) => x.visible).length < 2 },
      { label: "Aplanar imagen", run: () => void flattenImage(), testid: "layer-flatten", disabled: !doc.layers.length },
      { label: "Rellenar capa con el color principal", run: fillActive, testid: "layer-fill", disabled: lay?.kind !== "raster" },
      { label: "Definir patrón desde la selección", run: definePattern, testid: "pattern-define-menu" },
      { label: "Rellenar con patrón", run: fillWithPattern, testid: "pattern-fill-menu", disabled: lay?.kind !== "raster" },
      { label: "Nueva capa de ajuste", run: () => addAdjustLayer(), testid: "layer-new-adjust" },
      { label: "Niveles y mapa de degradado", run: () => openLevels(), testid: "layer-levels", keys: "mod+l" },
      { label: "Color selectivo", run: () => openLevels("selective"), testid: "layer-selective" },
      { label: "Reemplazar color", run: () => openLevels("replace"), testid: "layer-replace-color" },
      { label: "Quitar fondo", run: () => { removeBackground(); }, testid: "layer-remove-bg", disabled: lay?.kind !== "raster" || !!lay?.mask },
      { label: "Añadir máscara (mostrar todo)", run: () => addMask("reveal"), testid: "mask-add-reveal", disabled: !lay || !!lay.mask },
      { label: "Añadir máscara (ocultar todo)", run: () => addMask("hide"), testid: "mask-add-hide", disabled: !lay || !!lay.mask },
      { label: "Máscara desde la selección", run: () => addMask("selection"), testid: "mask-add-sel", disabled: !lay || !!lay.mask },
      { label: lay?.mask?.enabled === false ? "Activar máscara" : "Desactivar máscara", run: toggleMask, testid: "mask-toggle", disabled: !lay?.mask },
      { label: "Invertir máscara", run: invertLayerMask, testid: "mask-invert", disabled: !lay?.mask },
      { label: "Aplicar máscara", run: applyLayerMask, testid: "mask-apply", disabled: !lay?.mask },
      { label: "Eliminar máscara", run: deleteMask, testid: "mask-delete", disabled: !lay?.mask },
      { label: lay?.clip ? "Liberar recorte" : "Recortar a la capa inferior", run: toggleClip, testid: "clip-toggle", disabled: !lay, keys: "mod+alt+g" },
      { label: lay?.alphaLock ? "Desbloquear transparencia" : "Bloquear píxeles transparentes", run: toggleAlphaLock, testid: "alpha-lock", disabled: lay?.kind !== "raster" },
      { label: lay?.reference ? "Quitar como referencia" : "Usar como referencia del bote", run: toggleReference, testid: "reference-toggle", disabled: lay?.kind !== "raster" },
      { label: "Vectorizar capa…", run: () => usePhotoDialog.getState().open("vectorize"), testid: "layer-vectorize", disabled: !lay || lay.kind !== "raster" },
      { label: "Rasterizar capa (texto, forma, trazado, giro)", run: rasterizeActive, testid: "layer-rasterize", disabled: !lay || (lay.kind === "raster" && !lay.rotation) },
    ] },
    { id: "filter", label: "Filtro", icon: "sparkle", items: FILTERS.map((f) => ({ label: f.label + (f.params.length ? "…" : ""), run: () => useFilterDialog.getState().open(f.id), testid: "filter-" + f.id })) },
    { id: "select", label: "Seleccionar", icon: "marquee", items: [
      { label: "Todo", run: () => useApp.getState().setSelection({ x: 0, y: 0, width: doc.width, height: doc.height }), testid: "sel-all", keys: "mod+a" },
      { label: "Deseleccionar", run: () => useApp.getState().setSelection(null), testid: "sel-none", keys: "mod+d" },
      { label: "Invertir selección", run: () => invertSelection(), testid: "sel-invert" },
      { label: "Máscara rápida", run: () => toggleQuickMask(), testid: "sel-quickmask", keys: "shift+q" },
      { label: "Ampliar…", run: () => usePhotoDialog.getState().open("selGrow"), testid: "sel-grow" },
      { label: "Contraer…", run: () => usePhotoDialog.getState().open("selShrink"), testid: "sel-shrink" },
      { label: "Suavizar bordes…", run: () => usePhotoDialog.getState().open("selFeather"), testid: "sel-feather" },
      { label: "Guardar selección…", run: () => { saveSelectionAsChannel(); }, testid: "sel-save" },
      { label: "Canal de luz como selección", run: () => selectColorChannel("lum"), testid: "sel-lum" },
      { label: "Selección desde la capa (trazado, texto o forma)", run: () => { selectionFromLayer(); }, testid: "sel-from-layer", disabled: !lay },
      { label: "Seleccionar sujeto", run: () => { selectSubjectAuto(); }, testid: "sel-subject" },
      { label: "Seleccionar sujeto con IA", run: () => { void selectSubjectAi(); }, testid: "sel-subject-ai" },
      { label: "Rellenar según el entorno", run: () => fillFromSurroundings(), testid: "sel-content-fill" },
      { label: "Refinar borde…", run: () => usePhotoDialog.getState().open("refineEdge"), testid: "sel-refine" },
    ] },
    { id: "edit", label: "Editar", icon: "pen", items: [
      { label: "Copiar (Ctrl+C)", run: () => copySelection(false), testid: "edit-copy" },
      { label: "Cortar (Ctrl+X)", run: () => copySelection(true), testid: "edit-cut" },
      { label: "Pegar (Ctrl+V)", run: () => { if (!pasteClip()) useApp.getState().toast("No hay nada que pegar.", "error"); }, testid: "edit-paste" },
      { label: "Guardar capas en la biblioteca", run: () => void saveToLibrary(), testid: "edit-library-save" },
      { label: "Biblioteca de elementos…", run: () => useLibrary.getState().show(true), testid: "edit-library" },
      { label: cmykDoc ? "Documento en modo RGB" : "Documento en modo CMYK", run: () => setDocColorMode(cmykDoc ? "rgb" : "cmyk"), testid: "edit-colormode" },
      { label: s.proofCmyk ? "Ocultar prueba CMYK" : (iccName ? `Prueba CMYK · ${iccName}` : "Prueba de color CMYK"), run: () => useApp.getState().setProofCmyk(!useApp.getState().proofCmyk), testid: "edit-proof" },
      { label: iccName ? `Cambiar perfil CMYK…` : "Cargar perfil CMYK (.icc)…", run: () => void loadIccFromPicker(), testid: "edit-icc-load" },
      { label: "Quitar perfil CMYK", run: () => useIcc.getState().clear(), testid: "edit-icc-clear", disabled: !iccName },
    ] },
    { id: "image", label: "Imagen", icon: "image", items: [
      { label: "Voltear capa horizontal", run: () => flipActive("h"), testid: "img-flip-h" },
      { label: "Voltear capa vertical", run: () => flipActive("v"), testid: "img-flip-v" },
      { label: "Girar capa 90° a la derecha", run: () => rotateActive90(1), testid: "img-rot-cw" },
      { label: "Girar capa 90° a la izquierda", run: () => rotateActive90(-1), testid: "img-rot-ccw" },
      { label: "Transformación libre", run: () => beginTransform(), testid: "img-free-transform", keys: "mod+t" },
      { label: "Transformar capa (números)…", run: () => usePhotoDialog.getState().open("transform"), testid: "img-transform" },
      { label: "Sesgar y perspectiva…", run: () => usePhotoDialog.getState().open("skew"), testid: "img-skew" },
      { label: "Recortar en perspectiva…", run: () => usePhotoDialog.getState().open("perspCrop"), testid: "img-persp-crop" },
      { label: "Deformar con malla…", run: () => usePhotoDialog.getState().open("meshWarp"), testid: "img-mesh-warp" },
      { label: "Deformar con marioneta…", run: () => usePhotoDialog.getState().open("puppet"), testid: "img-puppet" },
      { label: "Licuar…", run: () => usePhotoDialog.getState().open("liquify"), testid: "img-liquify" },
      { label: "Exportar fotos por lotes…", run: () => useBatch.getState().show(true), testid: "img-batch" },
      { label: "Unir en HDR…", run: () => useMerge.getState().show("hdr"), testid: "img-hdr" },
      { label: "Crear panorama…", run: () => useMerge.getState().show("pano"), testid: "img-pano" },
      { label: "Tamaño de imagen…", run: () => usePhotoDialog.getState().open("imageSize"), testid: "img-size", keys: "mod+alt+i" },
      { label: "Fondo del lienzo: blanco", run: () => setCanvasBackground("#ffffff"), testid: "img-bg-white" },
      { label: "Fondo del lienzo: transparente", run: () => setCanvasBackground(null), testid: "img-bg-clear" },
      { label: "Fondo del lienzo: color…", run: () => pickCanvasBackground(), testid: "img-bg-color" },
      { label: "Escalar imagen ×2 (con nitidez)", run: () => upscaleImage(2), testid: "img-up2" },
      { label: "Escalar imagen ×4 (con nitidez)", run: () => upscaleImage(4), testid: "img-up4" },
      { label: "Tamaño de lienzo…", run: () => usePhotoDialog.getState().open("canvasSize"), testid: "img-canvas", keys: "mod+alt+c" },
    ] },
  ];
}
