import { fillFromSurroundings } from "../../patchOps";
import { usePrefs } from "../../prefsStore";
import { FILTERS } from "@estudio/document";
import { toggleQuickMask } from "../../quickMask";
import { useApp } from "../../store";
import { useAi } from "../../ai/aiStore";
import { addAdjustLayer, addMask, applyLayerMask, deleteMask, invertLayerMask, toggleAlphaLock, toggleClip, toggleMask, toggleReference } from "../../maskOps";
import { rasterizeActive, useFilterDialog } from "../../filterOps";
import { flipActive, rotateActive90, upscaleImage, usePhotoDialog } from "../../photoOps";
import { convertToSmart, releaseSmart, replaceSmartContent } from "../../smartOps";
import { addInk, setDocColorMode } from "../../colorMode";
import { PURE_BLACK } from "@estudio/document";
import { loadIccFromPicker } from "../../icc";
import { beginTransform } from "../../transformOps";
import { copySelection, pasteClip } from "../../clipboardOps";
import { invertSelection } from "../../selectionOps";
import { removeBackground, selectSubjectAuto, selectionFromLayer } from "../../warpOps";
import { saveSelectionAsChannel, selectColorChannel } from "../../channelOps";
import { selectSubjectAi } from "../../ai/subjectAi";
import { defineCommands } from "../registry";
import type { Command } from "../types";

const base = { space: "foto" as const, needsDoc: true };
const pd = (k: NonNullable<ReturnType<typeof usePhotoDialog.getState>["kind"]>) => () => usePhotoDialog.getState().open(k);

/** Palabras clave por filtro (Photoshop: Filtro ▸ …). */
const FILTER_WORDS: Record<string, string> = {
  blur: "difuminar desenfocar suavizar gaussian blur borroso censurar ocultar cara fondo bokeh",
  motionBlur: "movimiento velocidad estela motion blur efecto de velocidad",
  sharpen: "enfocar nitidez nitido sharpen unsharp mask mas definicion detalle foto borrosa arreglar",
  noise: "ruido grano grain noise textura pelicula analogica",
  pixelate: "pixelar mosaico censurar pixel 8 bit retro",
  invert: "invertir negativo invert colores opuestos",
  grayscale: "blanco y negro grises monocromo desaturar bn bw escala de grises",
  posterize: "posterizar cartel pocos colores poster",
  emboss: "relieve emboss bajorrelieve grabado 3d textura metal",
  edges: "detectar bordes contornos find edges lineas boceto dibujo a lapiz sketch",
  swirl: "remolino espiral twirl torcer girar distorsion distorsionar",
  wave: "ondulacion ondas wave ripple agua distorsion zigzag",
  vignette: "vineta vignette oscurecer bordes esquinas foco centro efecto retrato",
  radialBlur: "desenfoque radial zoom blur giratorio velocidad centro explosion",
  minmax: "minimo maximo erosionar dilatar erode dilate min max ensanchar lineas adelgazar expandir claros oscuros contraer",
  median: "mediana median quitar ruido reducir ruido limpiar manchas despeckle suavizar sal y pimienta",
  threshold: "umbral blanco negro puro alto contraste lineas silueta",
};

const filters: Command[] = FILTERS.map((f) => ({
  id: `filtro.${f.id}`, title: f.label, hint: "Filtro sobre la capa activa", group: "Filtro", ...base, keywords: `filtro filter efecto ${FILTER_WORDS[f.id] ?? ""}`,
  run: () => useFilterDialog.getState().open(f.id),
}));

defineCommands(<Command[]>[
  ...filters,
  { id: "capa.objeto-inteligente", title: "Convertir en objeto inteligente", group: "Capa", ...base, keywords: "smart object edicion no destructiva escalar sin perder calidad", run: convertToSmart },
  { id: "capa.reemplazar-contenido", title: "Reemplazar contenido del objeto inteligente…", group: "Capa", ...base, keywords: "cambiar imagen smart object sustituir", run: () => void replaceSmartContent() },
  { id: "capa.rasterizar-objeto", title: "Rasterizar objeto inteligente", group: "Capa", ...base, keywords: "convertir en pixeles aplanar smart", run: releaseSmart },
  { id: "capa.ajuste", title: "Nueva capa de ajuste", hint: "Corrige luz y color sin tocar los píxeles", group: "Capa", ...base, keywords: "foto oscura clara quemada adjustment layer brillo contraste niveles curvas tono saturacion no destructivo corregir color", run: () => addAdjustLayer() },
  { id: "capa.mascara-mostrar", title: "Añadir máscara (mostrar todo)", group: "Capa", ...base, keywords: "layer mask ocultar partes sin borrar pintar negro blanco esconder recorte no destructivo", run: () => addMask("reveal") },
  { id: "capa.mascara-ocultar", title: "Añadir máscara (ocultar todo)", group: "Capa", ...base, keywords: "layer mask empezar oculto revelar pintando", run: () => addMask("hide") },
  { id: "capa.mascara-seleccion", title: "Máscara desde la selección", hint: "Oculta todo lo que no está seleccionado", group: "Capa", ...base, keywords: "layer mask quitar fondo recortar persona aislar sujeto hacer transparente fondo recorte", run: () => addMask("selection") },
  { id: "capa.mascara-alternar", title: "Activar o desactivar máscara", group: "Capa", ...base, keywords: "toggle mask mostrar ocultar mascara", run: toggleMask },
  { id: "capa.mascara-invertir", title: "Invertir máscara", group: "Capa", ...base, keywords: "invert mask voltear mascara", run: invertLayerMask },
  { id: "capa.mascara-aplicar", title: "Aplicar máscara", hint: "Borra de verdad lo oculto", group: "Capa", ...base, keywords: "apply mask hornear fusionar", run: applyLayerMask },
  { id: "capa.mascara-eliminar", title: "Eliminar máscara", group: "Capa", ...base, keywords: "delete mask quitar mascara", run: deleteMask },
  { id: "capa.recorte", title: "Recortar a la capa inferior", hint: "Máscara de recorte", group: "Capa", ...base, keywords: "clipping mask recortar capa contenido dentro de forma", run: toggleClip },
  { id: "capa.alfa", title: "Bloquear píxeles transparentes", hint: "Pintar solo sobre lo ya pintado", group: "Capa", ...base, keywords: "alpha lock alfa bloqueado transparencia sombrear", run: toggleAlphaLock },
  { id: "capa.referencia", title: "Usar como referencia del bote", hint: "Rellenar según la línea", group: "Capa", ...base, keywords: "reference layer relleno linea colorear bote", run: toggleReference },
  { id: "capa.vectorizar", title: "Vectorizar capa…", hint: "Convierte una imagen en trazados", group: "Capa", ...base, keywords: "trace image trace vectorizar logo calcar bitmap a vector autotrace convertir imagen a svg", run: pd("vectorize") },
  { id: "capa.rasterizar", title: "Rasterizar capa", hint: "Texto, forma o giro a píxeles", group: "Capa", ...base, keywords: "rasterize aplanar convertir texto en pixeles", run: rasterizeActive },
  { id: "capa.duplicar", title: "Duplicar capa", group: "Capa", needsDoc: true, shortcut: "Ctrl/⌘ J", keywords: "duplicate copiar capa clonar", run: () => useApp.getState().duplicateActive() },
  { id: "capa.eliminar", title: "Eliminar capa", group: "Capa", needsDoc: true, keywords: "delete layer borrar quitar", run: () => useApp.getState().deleteActive() },
  { id: "capa.nueva", title: "Nueva capa de pintura", group: "Capa", ...base, keywords: "new layer capa vacia en blanco", run: () => { useApp.getState().addPaintLayer(); } },
  { id: "seleccion.todo", title: "Seleccionar todo", group: "Selección", ...base, shortcut: "Ctrl/⌘ A", keywords: "select all", run: () => { const d = useApp.getState().doc!; useApp.getState().setSelection({ x: 0, y: 0, width: d.width, height: d.height }); } },
  { id: "seleccion.ninguna", title: "Deseleccionar", group: "Selección", ...base, shortcut: "Ctrl/⌘ D", keywords: "deselect quitar seleccion", run: () => useApp.getState().setSelection(null) },
  { id: "seleccion.mascara-rapida", title: "Máscara rápida", hint: "Pinta la selección con el pincel", group: "Selección", ...base, shortcut: "⇧Q", keywords: "quick mask mascara rapida pintar seleccion velo rojo", run: () => toggleQuickMask() },
  { id: "seleccion.invertir", title: "Invertir selección", group: "Selección", ...base, keywords: "inverse select seleccionar lo contrario fondo", run: () => invertSelection() },
  { id: "seleccion.ampliar", title: "Ampliar selección…", group: "Selección", ...base, keywords: "grow expand agrandar", run: pd("selGrow") },
  { id: "seleccion.contraer", title: "Contraer selección…", group: "Selección", ...base, keywords: "shrink contract achicar reducir", run: pd("selShrink") },
  { id: "seleccion.guardar", title: "Guardar selección como canal", hint: "La reutilizas después desde Canales", group: "Selección", ...base, keywords: "save selection alpha channel guardar seleccion canal alfa reutilizar mascara guardada", run: () => { saveSelectionAsChannel(); } },
  { id: "seleccion.canal-luz", title: "Seleccionar según la luz de la imagen", hint: "Lo claro se selecciona", group: "Selección", ...base, keywords: "luminosity mask luminosidad mascara de luminosidad canal luz brillo luces seleccionar claros", run: () => selectColorChannel("lum") },
  { id: "seleccion.canal-rojo", title: "Seleccionar según el canal rojo", group: "Selección", ...base, keywords: "red channel canal rojo seleccionar color rgb", run: () => selectColorChannel("r") },
  { id: "seleccion.canal-verde", title: "Seleccionar según el canal verde", group: "Selección", ...base, keywords: "green channel canal verde seleccionar color rgb", run: () => selectColorChannel("g") },
  { id: "seleccion.canal-azul", title: "Seleccionar según el canal azul", group: "Selección", ...base, keywords: "blue channel canal azul seleccionar color rgb", run: () => selectColorChannel("b") },
  { id: "imagen.recortar-proporcion", title: "Recortar con proporción y enderezar", hint: "3:2, 4:3, 5:4, 16:9, original o libre", group: "Capa", ...base, keywords: "crop aspect ratio recorte relacion de aspecto proporcion 3:2 4:3 16:9 enderezar horizonte revelado", run: () => { useApp.getState().switchWorkspace("foto"); useApp.getState().setTool("crop"); } },
  { id: "capa.quitar-fondo", title: "Quitar fondo", hint: "Deja solo el sujeto, con máscara (sin IA)", group: "Capa", ...base, keywords: "remove background quitar borrar fondo transparente png recortar sujeto producto foto de perfil sin fondo", run: () => { removeBackground(); } },
  { id: "seleccion.desde-capa", title: "Selección desde la capa o trazado", hint: "Convierte un trazado, texto o forma en selección", group: "Selección", ...base, keywords: "load selection from layer path to selection trazado a seleccion pluma texto forma transparencia cargar", run: () => { selectionFromLayer(); } },
  { id: "seleccion.sujeto", title: "Seleccionar sujeto", hint: "Detecta lo que no es fondo (sin IA)", group: "Selección", ...base, keywords: "select subject sujeto persona principal fondo automatico seleccion rapida quick selection aislar recortar", run: () => { selectSubjectAuto(); } },
  { id: "seleccion.sujeto-ia", title: "Seleccionar sujeto con IA", hint: "Usa tu IA conectada; sin ella, la selección local", group: "Selección", ...base, icon: "sparkle", keywords: "select subject ai ia inteligencia artificial sujeto persona objeto pelo recorte preciso", run: () => { void selectSubjectAi(); } },
  { id: "seleccion.rellenar-entorno", title: "Rellenar según el entorno", hint: "Quita lo seleccionado sin IA", group: "Selección", ...base, keywords: "content aware fill relleno segun contenido tapar cable mancha sin ia local", run: () => fillFromSurroundings() },
  { id: "seleccion.mover-contenido", title: "Mover según contenido", hint: "Arrastra la selección a otro sitio y se rellena el hueco", group: "Selección", ...base, keywords: "content aware move mover objeto recolocar cambiar de sitio desplazar persona", run: () => { const s = useApp.getState(); s.setOptions({ patchMode: "move" }); s.setTool("patch"); } },
  { id: "seleccion.refinar", title: "Refinar borde de la selección…", hint: "Suavizar, pluma, contraste y desplazar", group: "Selección", ...base, keywords: "refine edge select and mask refinar borde pelo suavizar contraste desplazar mejorar seleccion", run: pd("refineEdge") },
  { id: "seleccion.suavizar", title: "Suavizar bordes de la selección…", group: "Selección", ...base, keywords: "feather difuminar borde pluma bordes suaves", run: pd("selFeather") },
  { id: "edicion.copiar", title: "Copiar", group: "Edición", ...base, shortcut: "Ctrl/⌘ C", keywords: "copy", run: () => copySelection(false) },
  { id: "edicion.cortar", title: "Cortar", group: "Edición", ...base, shortcut: "Ctrl/⌘ X", keywords: "cut", run: () => copySelection(true) },
  { id: "edicion.pegar", title: "Pegar", group: "Edición", ...base, shortcut: "Ctrl/⌘ V", keywords: "paste", run: () => { if (!pasteClip()) useApp.getState().toast("No hay nada que pegar.", "error"); } },
  { id: "vista.reglas", title: "Mostrar u ocultar reglas y guías", group: "Vista", ...base, keywords: "rulers guides reglas guias imán alinear medir", run: () => useApp.getState().setShowRulers(!useApp.getState().showRulers) },
  { id: "vista.iman-borde", title: "Activar o desactivar las guías automáticas (imán)", group: "Vista", ...base, shortcut: "Ctrl/⌘ ⇧ ;", keywords: "snap magnet iman borde lienzo pegar alinear guias automaticas inteligentes smart guides espaciado centrar", run: () => { const s = useApp.getState(); s.setSnapEdges(!s.snapEdges); } },
  { id: "vista.cuadricula", title: "Mostrar u ocultar cuadrícula", group: "Vista", ...base, keywords: "grid rejilla cuadricula alinear imán snap", run: () => { const s = useApp.getState(); s.setGridSize(s.gridSize > 0 ? 0 : usePrefs.getState().gridStep); } },
  { id: "color.negro-puro", title: "Usar negro puro (K 100) como color principal", hint: "Documento en modo CMYK", group: "Color", ...base, keywords: "rich black solo negro k100 tinta plana pantone spot color cmyk imprenta texto negro", run: () => { const s = useApp.getState(); if (s.doc?.colorMode !== "cmyk") setDocColorMode("cmyk"); s.setColors({ fg: addInk(PURE_BLACK) }); } },
  { id: "color.cmyk", title: "Cambiar modo de color del documento (RGB / CMYK)", group: "Color", ...base, keywords: "color mode imprenta impresion cmyk rgb cuatricromia", run: () => setDocColorMode(useApp.getState().doc?.colorMode === "cmyk" ? "rgb" : "cmyk") },
  { id: "color.prueba-cmyk", title: "Prueba de color CMYK", hint: "Vista de cómo se imprimirá", group: "Color", ...base, keywords: "soft proof proof impresion simular colores apagados", run: () => useApp.getState().setProofCmyk(!useApp.getState().proofCmyk) },
  { id: "color.perfil-icc", title: "Cargar perfil CMYK (.icc)…", group: "Color", ...base, keywords: "icc profile perfil de color coated fogra swop imprenta", run: () => void loadIccFromPicker() },
  { id: "imagen.voltear-h", title: "Voltear capa horizontal", group: "Imagen", ...base, keywords: "flip mirror espejo reflejar izquierda derecha", run: () => flipActive("h") },
  { id: "imagen.voltear-v", title: "Voltear capa vertical", group: "Imagen", ...base, keywords: "flip mirror espejo arriba abajo de cabeza", run: () => flipActive("v") },
  { id: "imagen.girar-der", title: "Girar capa 90° a la derecha", group: "Imagen", ...base, keywords: "rotate rotar horario", run: () => rotateActive90(1) },
  { id: "imagen.girar-izq", title: "Girar capa 90° a la izquierda", group: "Imagen", ...base, keywords: "rotate rotar antihorario", run: () => rotateActive90(-1) },
  { id: "imagen.transformacion-libre", title: "Transformación libre", hint: "Estira, escala y gira con el ratón", group: "Imagen", ...base, shortcut: "Ctrl/⌘ T", keywords: "free transform estirar imagen cambiar tamano capa agrandar achicar escalar deformar ancho alto proporcion girar rotar tiradores distorsionar redimensionar cambiar el tamano de la foto", run: beginTransform },
  { id: "imagen.transformar", title: "Transformar capa…", hint: "Escala y ángulo", group: "Imagen", ...base, keywords: "transform free transform escalar girar inclinar enderezar horizonte", run: pd("transform") },
  { id: "imagen.sesgar", title: "Sesgar y perspectiva…", hint: "Inclina o corrige la perspectiva de la capa", group: "Imagen", ...base, keywords: "skew perspective perspectiva sesgar inclinar distorsionar keystone trapecio corregir fachada edificio documento", run: pd("skew") },
  { id: "imagen.recortar-perspectiva", title: "Recortar en perspectiva…", hint: "Endereza un documento, cuadro o fachada", group: "Imagen", ...base, keywords: "perspective crop recorte perspectiva enderezar documento escaneado escanear papel hoja cuadro pizarra fachada cuatro esquinas", run: pd("perspCrop") },
  { id: "imagen.deformar", title: "Deformar con malla…", hint: "Arrastra los puntos o elige arco, bandera, pez…", group: "Imagen", ...base, keywords: "warp mesh deformar malla rejilla curvar doblar envolver arco bandera onda abombar mockup etiqueta", run: pd("meshWarp") },
  { id: "imagen.marioneta", title: "Deformar con marioneta…", hint: "Clava chinchetas y arrastra una parte", group: "Imagen", ...base, keywords: "puppet warp marioneta chinchetas pin posar brazo pierna mover cuerpo animar postura deformar", run: pd("puppet") },
  { id: "imagen.licuar", title: "Licuar…", hint: "Empuja, hincha, pellizca y gira los píxeles", group: "Imagen", ...base, keywords: "liquify licuar deformar empujar hinchar pellizcar remolino retocar cara cuerpo warp", run: pd("liquify") },
  { id: "imagen.tamano", title: "Tamaño de imagen…", hint: "Cambia los píxeles de todo el documento", group: "Imagen", ...base, keywords: "image size resize redimensionar ancho alto reducir peso resolucion", run: pd("imageSize") },
  { id: "imagen.lienzo", title: "Tamaño de lienzo…", hint: "Agranda o recorta el área de trabajo", group: "Imagen", ...base, keywords: "canvas size ampliar lienzo espacio extra recortar lienzo", run: pd("canvasSize") },
  { id: "imagen.escalar2", title: "Escalar imagen ×2 con nitidez", group: "Imagen", ...base, keywords: "upscale aumentar resolucion agrandar foto mas pixeles super resolution", run: () => upscaleImage(2) },
  { id: "imagen.escalar4", title: "Escalar imagen ×4 con nitidez", group: "Imagen", ...base, keywords: "upscale aumentar resolucion agrandar foto mas pixeles super resolution", run: () => upscaleImage(4) },
  { id: "ia.quitar-fondo", title: "Quitar el fondo con IA", hint: "Deja el sujeto sobre fondo transparente", group: "IA", needsDoc: true, icon: "sparkle", keywords: "remove background quitar fondo borrar fondo hacer transparente recortar persona aislar sujeto sin fondo recorte automatico", run: () => useAi.getState().openDialog("background") },
  { id: "ia.rellenar", title: "Rellenar o borrar con IA", hint: "Cambia o quita algo dentro de la selección", group: "IA", needsDoc: true, icon: "sparkle", keywords: "generative fill content aware relleno segun contenido quitar objeto borrar objeto inpaint reemplazar", run: () => useAi.getState().openDialog("fill") },
  { id: "ia.expandir", title: "Expandir imagen con IA", hint: "Inventa lo que hay fuera del encuadre", group: "IA", needsDoc: true, icon: "sparkle", keywords: "outpaint generative expand ampliar fondo extender lienzo mas alla", run: () => useAi.getState().openDialog("expand") },
  { id: "ia.variaciones", title: "Variaciones con IA", group: "IA", needsDoc: true, icon: "sparkle", keywords: "variations alternativas parecidas otras versiones", run: () => useAi.getState().openDialog("variations") },
]);
