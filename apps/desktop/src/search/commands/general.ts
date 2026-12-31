import { saveToLibrary, useLibrary } from "../../elementLibrary";
import { useBatch } from "../../components/BatchDialog";
import { useMerge } from "../../components/MergeDialog";
import { openDeepExport } from "../../components/DeepExportDialog";
import { cloudAvailable } from "../../fileio";
import { androidApp } from "../../platform";
import { useApp } from "../../store";
import { useAppearance } from "../../appearanceStore";
import { UI_SCALES, scaleLabel } from "../../uiScale";
import { usePrefs } from "../../prefsStore";
import { WORKSPACES, type WorkspaceId } from "../../workspaces";
import { PRESET_GROUPS } from "@estudio/document";
import { fileActions, useFile } from "../../fileStore";
import { useChrome } from "../../chrome/chromeStore";
import { toggleRightPanel } from "../../chrome/panel";
import { useAi } from "../../ai/aiStore";
import { defineCommands, defineProvider } from "../registry";
import { usePhotoDialog } from "../../photoOps";
import { appActions } from "../appActions";
import { importFonts } from "../../projectFonts";
import { projectToAppInter } from "../../interOps";
import { useProjectSettings } from "../../components/ProjectSettingsDialog";
import type { Command } from "../types";
import { agentsSupported } from "../../agent/access";
import { useAgentsDialog } from "../../components/AgentsDialog";
import { useProposalDialog } from "../../components/ProposalDialog";
import { useNewProject } from "../../components/newProject/store";
import { usePsdExport } from "../../components/PsdDialog";
import { openRecorder } from "../../video/recorder/recordStore";
import { openScreenRecorder } from "../../screenrec/store";
import { addAdjustment, useVideo } from "../../video/videoStore";
import { useVersions } from "../../versions/HistoryDialog";
import { useReview } from "../../review/reviewStore";
import { useProjects, useProjectInfo } from "../../projects/projectsStore";
import { cachedCatalog } from "../../projects/catalog";

const app = () => useApp.getState();

/** Descripciones y palabras que la gente usaría para llegar a cada espacio (incluye nombres de otras apps). */
const SPACE_WORDS: Record<WorkspaceId, string> = {
  foto: "photoshop editar foto retocar imagen capas mascaras pintar pincel filtros photo editor raster",
  dibujo: "procreate clip studio krita sketchbook fresco dibujar pintar ilustrar pinceles lapiz s pen tableta boceto lineart",
  vector: "illustrator ilustrador logo logotipo ilustracion pluma bezier trazado nodos formas svg icono dibujar vectorial",
  revelado: "lightroom revelar raw luz exposicion curvas balance blancos color grading preajustes presets fotografia",
  video: "premiere final cut davinci editar video cortar clips linea de tiempo timeline transiciones subtitulos lut velocidad exportar mp4",
  motion: "after effects animar animacion keyframes fotogramas lottie gif apng motion graphics movimiento titulos",
  ui: "figma sketch diseno de apps web sitio interfaz prototipo componentes auto layout ux ui pantallas css wireframe",
  contenido: "canva publicaciones redes sociales instagram tiktok stories carruseles iconos de app plantillas post",
  marca: "paleta colores marca identidad brand kit tipografias logo guia de estilo swatches branding",
};

export function goSpace(id: WorkspaceId) {
  const s = app();
  if (s.screen === "editor" && s.doc) { s.switchWorkspace(id); return; }
  const w = WORKSPACES.find((x) => x.id === id)!;
  const p = PRESET_GROUPS.find((g) => g.id === w.presetGroup)?.presets.find((x) => x.id === w.presetId);
  s.newProject({ name: "Sin título", width: p?.width ?? 1920, height: p?.height ?? 1080, background: "#ffffff" }, id);
}

defineCommands([
  ...UI_SCALES.map<Command>((v) => ({
    id: `interfaz.tamano-${Math.round(v * 100)}`, title: `Tamaño de la interfaz: ${scaleLabel(v)}`, hint: "Toda la app más chica o más grande; también en Apariencia", group: "Vista", icon: "palette",
    keywords: "tamano interfaz escala agrandar achicar letra grande chica botones pequenos ui scale scaling zoom de la interfaz accesibilidad vista", run: () => useAppearance.getState().set({ uiScale: v }),
  })),
  { id: "interfaz.alto-contraste", title: "Alto contraste", hint: "Activa o desactiva fondos lisos, letra marcada y bordes visibles", group: "Vista", icon: "palette", keywords: "high contrast accesibilidad baja vision ver mejor bordes texto legible contraste alto apariencia", run: () => useAppearance.getState().set({ highContrast: !useAppearance.getState().highContrast }) },
  ...WORKSPACES.map<Command>((w) => ({
    id: `espacio.${w.id}`, title: `Ir a ${w.label}`, hint: w.tagline, group: "Espacio", icon: w.icon, space: undefined,
    keywords: `${w.label} espacio workspace modo ${SPACE_WORDS[w.id]}`,
    // Igual que la barra de modos: sin proyecto abierto pide la configuración del lienzo; con proyecto cambia al instante.
    run: () => { if (app().doc) app().switchWorkspace(w.id); else useNewProject.getState().open(w.id); },
  })),
  { id: "app.inicio", title: "Ir al inicio", hint: "Pantalla principal con proyectos recientes", group: "Archivo", icon: "home", keywords: "home principal portada nuevo proyecto recientes hub", run: () => app().goHome() },
  { id: "archivo.abrir", title: "Abrir archivo…", hint: "Un proyecto .estudio, un PSD o una imagen", group: "Archivo", shortcut: "Ctrl/⌘ O", keywords: "open importar cargar traer imagen foto proyecto psd photoshop", run: () => appActions().open() },
  { id: "archivo.guardar", title: "Guardar", hint: "Guarda el proyecto", group: "Archivo", shortcut: "Ctrl/⌘ S", needsDoc: true, keywords: "save grabar conservar", run: () => appActions().save() },
  { id: "archivo.guardar-como", title: "Guardar como…", hint: "Guarda una copia con otro nombre o lugar", group: "Archivo", needsDoc: true, keywords: "save as copia duplicar archivo", run: () => void fileActions.saveAs() },
  { id: "archivo.importar-fuente", title: "Importar fuente…", hint: "Añade un archivo .ttf, .otf o .ttc", group: "Archivo", keywords: "tipografia tipo de letra font instalar ttf otf cargar", run: () => void importFonts() },
  { id: "archivo.inter-de-la-app", title: "Pasar el proyecto a la Inter de la app", hint: "Para que el texto se vea igual en todos los equipos", group: "Archivo", keywords: "tipografia tipo de letra font inter unificar", run: () => projectToAppInter() },
  { id: "video.grabar-pantalla", title: "Grabar pantalla", hint: "Para tutoriales y demos, con micrófono", group: "Espacio", icon: "play", needsDoc: true, keywords: "grabar pantalla screencast screen recording tutorial demo capturar video de la pantalla record", run: () => void openScreenRecorder() },
  { id: "video.mezclador", title: "Mezclador de audio", hint: "Volumen, balance, silenciar, solo y medidores por pista", group: "Espacio", icon: "sliders", space: "video", keywords: "mezclador mixer audio volumen de pista balance solo silenciar medidor vumetro master general decibelios", run: () => { goSpace("video"); useVideo.setState({ mixerOpen: true }); } },
  { id: "video.capa-ajuste", title: "Capa de ajuste en Video", hint: "Un mismo color para varios clips a la vez", group: "Espacio", icon: "palette", space: "video", keywords: "capa de ajuste adjustment layer color varios clips a la vez correccion lut grupo", run: () => { goSpace("video"); addAdjustment(); } },
  { id: "video.grabar-voz", title: "Grabar voz", hint: "Con el micrófono, sobre el video", group: "Espacio", icon: "mic", space: "video", keywords: "grabar narracion voz en off voice over microfono audio locucion record", run: () => { goSpace("video"); openRecorder(); } },
  { id: "archivo.versiones", title: "Historial de versiones…", hint: "Volver a como estaba el proyecto antes", group: "Archivo", needsDoc: true, icon: "history", keywords: "versiones anteriores restaurar recuperar ayer copia de seguridad respaldo volver atras historial", run: () => useVersions.getState().show(true) },
  { id: "comentarios.ver", title: "Comentarios y visto bueno", hint: "Comentar, responder, resolver y aprobar dentro del proyecto", group: "Archivo", needsDoc: true, icon: "comment", keywords: "comentario comment nota anotar revisar revision feedback aprobar aprobacion approval visto bueno cliente frame.io figma", run: () => useReview.getState().show(true) },
  { id: "proyectos.ver", title: "Proyectos y clientes…", hint: "Buscar por cliente, carpeta o etiqueta", group: "Archivo", icon: "folders", keywords: "carpetas organizar etiquetas tags clientes biblioteca de proyectos buscar proyecto finder", run: () => useProjects.getState().show(true) },
  { id: "proyectos.organizar", title: "Cliente, carpeta y etiquetas…", hint: "Organizar este proyecto", group: "Archivo", needsDoc: true, icon: "folders", keywords: "organizar clasificar etiquetar tag cliente carpeta", run: () => useProjectInfo.getState().show(app().doc?.id ?? null) },
  { id: "archivo.ajustes", title: "Ajustes del proyecto…", hint: "Lienzo, ppp, fondo, color, fps y audio", group: "Archivo", needsDoc: true, keywords: "configuracion documento propiedades ppp dpi unidades sangrado fondo del proyecto", run: () => useProjectSettings.getState().set(true) },
  { id: "archivo.nube-abrir", when: cloudAvailable, title: "Abrir desde la nube…", hint: androidApp() ? "Google Drive" : "Drive, OneDrive, Dropbox, iCloud", group: "Archivo", keywords: "cloud google drive onedrive dropbox icloud remoto cuenta", run: () => useFile.getState().setDialog("open") },
  { id: "archivo.nube-guardar", when: cloudAvailable, title: "Guardar en la nube…", group: "Archivo", needsDoc: true, keywords: "cloud google drive onedrive dropbox icloud subir sincronizar", run: () => useFile.getState().setDialog("save") },
  { id: "archivo.nube-importar", when: cloudAvailable, title: "Importar desde la nube…", group: "Archivo", needsDoc: true, keywords: "cloud google drive onedrive dropbox icloud traer imagen", run: () => useFile.getState().setDialog("import") },
  { id: "archivo.elementos", title: "Elementos listos para usar", hint: "Insignias, flechas, etiquetas, marcos y maquetas con tu marca", group: "Archivo", keywords: "elementos stickers formas flechas insignias sellos botones globos marcos adornos maquetas mockup clipart recursos canva", run: () => useLibrary.getState().show(true, "listos") },
  { id: "archivo.biblioteca", title: "Biblioteca de elementos…", hint: "Logos y adornos guardados para cualquier proyecto", group: "Archivo", keywords: "library biblioteca compartida entre proyectos recursos logos stickers elementos reutilizar guardados", run: () => useLibrary.getState().show(true) },
  { id: "capa.guardar-biblioteca", title: "Guardar capas en la biblioteca", hint: "Para usarlas en otros proyectos", group: "Capa", needsDoc: true, keywords: "library biblioteca guardar elemento reutilizar otro proyecto logo recurso", run: () => void saveToLibrary() },
  { id: "foto.hdr", title: "Unir en HDR…", hint: "Funde varias exposiciones de la misma escena", group: "Archivo", keywords: "hdr alto rango dinamico exposiciones bracketing horquillado fusionar contraluz merge", run: () => useMerge.getState().show("hdr") },
  { id: "foto.panorama", title: "Crear panorama…", hint: "Une varias fotos en una panorámica", group: "Archivo", keywords: "panorama panoramica unir coser fotos 360 gran angular stitch photomerge", run: () => useMerge.getState().show("pano") },
  { id: "foto.exportar-16", title: "Exportar en 16 bits (TIFF o PNG)…", hint: "Foto RAW, HDR o panorama a máxima calidad y tamaño completo", group: "Archivo", keywords: "16 bits tiff png maxima calidad raw imprenta exportar tamaño completo", run: openDeepExport },
  { id: "exportar.lote", title: "Exportar fotos por lotes…", hint: "Marca de agua, datos de cámara, tamaño, formato y nombre", group: "Archivo", keywords: "batch lote varias fotos a la vez convertir redimensionar reducir peso jpg png webp carpeta masivo marca de agua watermark exif metadatos camara ubicacion gps renombrar", run: () => useBatch.getState().show(true) },
  { id: "exportar.png", title: "Exportar como PNG", hint: "Con transparencia", group: "Archivo", needsDoc: true, keywords: "export descargar imagen transparente sacar imagen final", run: () => appActions().exportAs("png") },
  { id: "exportar.jpg", title: "Exportar como JPG", hint: "Más ligero", group: "Archivo", needsDoc: true, keywords: "export jpeg descargar foto comprimir peso ligero web", run: () => appActions().exportAs("jpg") },
  { id: "exportar.web", title: "Exportar para web (WebP, AVIF, calidad y escala)", hint: "WebP, AVIF, JPG o PNG", group: "Archivo", needsDoc: true, keywords: "export webp avif web calidad escala tamano comprimir optimizar peso", run: () => usePhotoDialog.getState().open("exportWeb") },
  { id: "exportar.psd", title: "Exportar a Photoshop (PSD)…", hint: "Con capas, máscaras y grupos", group: "Archivo", needsDoc: true, keywords: "export psd photoshop adobe capas compartir enviar", run: () => usePsdExport.getState().show(true) },
  { id: "exportar.tiff", title: "Exportar como TIFF CMYK", group: "Archivo", needsDoc: true, keywords: "export imprenta impresion cmyk cuatricromia", run: () => appActions().exportAs("tiff") },
  { id: "exportar.pdf", title: "Exportar PDF de imprenta", hint: "Con sangrado y marcas de corte", group: "Archivo", needsDoc: true, keywords: "export print imprimir imprenta sangrado bleed marcas de corte", run: () => appActions().exportAs("pdf") },
  { id: "edicion.deshacer", title: "Deshacer", group: "Edición", shortcut: "Ctrl/⌘ Z", needsDoc: true, keywords: "undo revertir atras ultimo cambio", run: () => app().undo() },
  { id: "edicion.rehacer", title: "Rehacer", group: "Edición", shortcut: "Ctrl/⌘ Shift Z", needsDoc: true, keywords: "redo volver a aplicar", run: () => app().redo() },
  { id: "ia.crear", title: "Crear imagen con IA", hint: "Genera una imagen a partir de una descripción", group: "IA", shortcut: "Ctrl/⌘ Shift I", needsDoc: true, icon: "sparkle", keywords: "generar imagen prompt dalle stability ai generativo text to image dibujar con ia", run: () => useAi.getState().openDialog() },
  { id: "ajustes.preferencias", title: "Preferencias…", hint: "Tema, interfaz, lienzo, deshacer y memoria", group: "Ajustes", shortcut: "Ctrl/⌘ ,", icon: "sliders", keywords: "preferences settings configuracion opciones ajustes de la app tema oscuro claro cuadricula memoria historial rendimiento", run: () => usePrefs.getState().show() },
  { id: "ajustes.agentes", when: agentsSupported, title: "Agentes de IA…", hint: "Dar o quitar permiso de lectura a un agente", group: "Ajustes", keywords: "mcp conectar asistente inteligencia artificial claude permisos acceso revocar", run: () => useAgentsDialog.getState().set(true) },
  { id: "archivo.propuesta", title: "Propuestas de agentes…", hint: "Revisar y aplicar lo que preparó un agente", group: "Archivo", needsDoc: true, keywords: "propuesta agente ia cambios revisar aplicar mcp firma", run: () => useProposalDialog.getState().set(true) },
  { id: "vista.tema-oscuro", title: "Modo oscuro", group: "Ajustes", keywords: "dark noche tema apariencia oscuro negro", when: () => app().theme !== "dark", run: () => app().setTheme("dark") },
  { id: "vista.tema-claro", title: "Modo claro", group: "Ajustes", keywords: "light dia tema apariencia claro blanco", when: () => app().theme !== "light", run: () => app().setTheme("light") },
  { id: "vista.enfoque", title: "Modo enfoque", hint: "Oculta barras y paneles para concentrarte", group: "Vista", shortcut: "Ctrl/⌘ \\", needsDoc: true, keywords: "focus zen pantalla completa sin distracciones ocultar interfaz minimal", run: () => useChrome.setState((c) => ({ focus: !c.focus })) },
  { id: "vista.panel", title: "Mostrar u ocultar el panel derecho", group: "Vista", shortcut: "Ctrl/⌘ .", needsDoc: true, keywords: "panel lateral sidebar capas propiedades colapsar", run: toggleRightPanel },
]);

// Proyectos recientes y capas del proyecto abierto: cambian en cada búsqueda.
defineProvider(() => app().recents.slice(0, 12).map<Command>((r) => ({
  id: `reciente.${r.id}`, title: `Abrir «${r.name}»`, hint: `${r.width}×${r.height} px`, group: "Proyecto", keywords: "reciente proyecto abrir continuar", run: () => void app().openRecent(r.id),
})));
// Proyectos organizados: se buscan por cliente, carpeta o etiqueta.
defineProvider(() => cachedCatalog().filter((e) => e.info?.client || e.info?.folder || e.info?.tags?.length).map<Command>((e) => ({
  id: `proyecto.${e.id}`, title: `Abrir «${e.name}»`, hint: [e.info?.client, e.info?.folder].filter(Boolean).join(" · "), group: "Proyecto",
  keywords: ["proyecto cliente", e.info?.client, e.info?.folder, ...(e.info?.tags ?? [])].filter(Boolean).join(" "), run: () => void app().openRecent(e.id),
})));
defineProvider(() => {
  const s = app(); if (s.screen !== "editor" || !s.doc) return [];
  return s.doc.layers.slice(0, 200).map<Command>((l) => ({
    id: `capa.${l.id}`, title: `Capa: ${l.name}`, hint: l.kind, group: "Capas del proyecto", keywords: `${l.kind} layer capa`, space: "foto",
    run: () => { if (s.workspace !== "foto" && s.workspace !== "vector") app().switchWorkspace("foto"); app().setActive(l.id); },
  }));
});
